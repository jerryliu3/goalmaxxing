from __future__ import annotations

import argparse
import builtins
import json
import socket
import ssl
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from social_video_research_controller.accounts import AccountRegistry
from social_video_research_controller.cli import build_parser, main
from social_video_research_controller.models import Account, Platform
from social_video_research_controller.storage import Database
from social_video_research_controller.youtube import (
    AmbiguousWriteTransportError,
    CredentialBundle,
)
from social_video_research_controller.youtube_google import (
    GoogleYoutubeGateway,
    OptionalYoutubeDependencies,
)


VIDEO_URL = "https://www.youtube.com/watch?v=abc_123"


class FakeTransportError(Exception):
    pass


class FakeHttpError(Exception):
    def __init__(self, status: int) -> None:
        super().__init__(f"HTTP {status}")
        self.resp = Mock(status=status)


class GoogleGatewayErrorMappingTests(unittest.TestCase):
    def setUp(self) -> None:
        dependencies = OptionalYoutubeDependencies(
            installed_app_flow=Mock(),
            credentials=Mock(return_value=object()),
            build=Mock(return_value=object()),
            refresh_error=type("FakeRefreshError", (Exception,), {}),
            transport_error=FakeTransportError,
            http_error=FakeHttpError,
            keyring=Mock(),
        )
        self.gateway = GoogleYoutubeGateway(dependencies)
        self.credentials = CredentialBundle(
            "refresh", "token-uri", "client", ("scope",)
        )

    def test_ambiguous_write_transports_have_dedicated_error(self) -> None:
        errors = (
            TimeoutError("timeout"),
            socket.timeout("socket timeout"),
            socket.gaierror("socket lookup failed"),
            ssl.SSLError("TLS uncertain"),
            FakeTransportError("google transport uncertain"),
        )
        for error in errors:
            with self.subTest(error=error):
                with self.assertRaises(AmbiguousWriteTransportError):
                    self.gateway._execute(
                        self.credentials,
                        Mock(side_effect=error),
                        is_write=True,
                    )

    def test_uncertain_http_outcomes_are_ambiguous_but_4xx_is_definitive(
        self,
    ) -> None:
        for status in (408, 429, 500, 503):
            with self.subTest(status=status):
                with self.assertRaises(AmbiguousWriteTransportError):
                    self.gateway._execute(
                        self.credentials,
                        Mock(side_effect=FakeHttpError(status)),
                        is_write=True,
                    )

    def test_parent_lookup_walks_to_authoritative_top_level_video(self) -> None:
        youtube = Mock()
        execute = youtube.comments.return_value.list.return_value.execute
        execute.side_effect = [
            {
                "items": [
                    {
                        "id": "reply",
                        "snippet": {"parentId": "top-level"},
                    }
                ]
            },
            {
                "items": [
                    {
                        "id": "top-level",
                        "snippet": {"videoId": "abc_123"},
                    }
                ]
            },
        ]
        self.gateway.dependencies.build.return_value = youtube

        video_id = self.gateway.get_parent_video_id(
            self.credentials, "reply"
        )

        self.assertEqual(video_id, "abc_123")
        self.assertEqual(
            [
                call.kwargs["id"]
                for call in youtube.comments.return_value.list.call_args_list
            ],
            ["reply", "top-level"],
        )

    def test_parent_lookup_refuses_cycles_and_missing_links(self) -> None:
        for responses in (
            [
                {
                    "items": [
                        {"id": "one", "snippet": {"parentId": "two"}}
                    ]
                },
                {
                    "items": [
                        {"id": "two", "snippet": {"parentId": "one"}}
                    ]
                },
            ],
            [{"items": [{"id": "one", "snippet": {}}]}],
            [{"items": []}],
        ):
            with self.subTest(responses=responses):
                youtube = Mock()
                youtube.comments.return_value.list.return_value.execute.side_effect = (
                    responses
                )
                self.gateway.dependencies.build.return_value = youtube

                self.assertIsNone(
                    self.gateway.get_parent_video_id(
                        self.credentials, "one"
                    )
                )

    def test_parent_lookup_is_bounded(self) -> None:
        youtube = Mock()
        execute = youtube.comments.return_value.list.return_value.execute
        execute.side_effect = [
            {
                "items": [
                    {
                        "id": f"comment-{index}",
                        "snippet": {"parentId": f"comment-{index + 1}"},
                    }
                ]
            }
            for index in range(10)
        ]
        self.gateway.dependencies.build.return_value = youtube

        self.assertIsNone(
            self.gateway.get_parent_video_id(
                self.credentials, "comment-0"
            )
        )
        self.assertEqual(execute.call_count, 10)
        for status in (400, 401, 403, 404):
            with self.subTest(status=status):
                with self.assertRaises(FakeHttpError):
                    self.gateway._execute(
                        self.credentials,
                        Mock(side_effect=FakeHttpError(status)),
                        is_write=True,
                    )


class FakeYoutubeService:
    def __init__(self) -> None:
        self.calls: list[tuple[object, ...]] = []
        self.comment_error: Exception | None = None
        self.rating_result: object | None = Mock(
            baseline="none",
            after="like",
            restored=False,
            observation_notes="Observed one highlighted like",
        )

    def authorize(
        self, account: str, client_json: Path, *, capability: str
    ) -> object:
        self.calls.append(("authorize", account, client_json, capability))
        return Mock(channel_id="channel-1", status="ready", scopes=("scope",))

    def comment(
        self, account: str, video: str, text: str, *, request_id: str
    ) -> object:
        self.calls.append(("comment", account, video, text, request_id))
        if self.comment_error is not None:
            raise self.comment_error
        return Mock(status="succeeded", remote_id="thread-1")

    def reply(
        self,
        account: str,
        video: str,
        parent: str,
        text: str,
        *,
        request_id: str,
    ) -> object:
        self.calls.append(("reply", account, video, parent, text, request_id))
        return Mock(status="succeeded", remote_id="reply-1")

    def get_rating(self, account: str, video: str) -> str:
        self.calls.append(("get_rating", account, video))
        return "like"

    def test_rating(
        self,
        account: str,
        video: str,
        rating: str,
        *,
        request_id: str,
        observe_in_browser: bool,
        offer_restore: bool,
    ) -> object:
        self.calls.append(
            (
                "test_rating",
                account,
                video,
                rating,
                request_id,
                observe_in_browser,
                offer_restore,
            )
        )
        return self.rating_result


class YoutubeCliTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.config = self.root / "config.json"
        database = Database(self.root / "state.sqlite3")
        registry = AccountRegistry(self.config, self.root, database)
        registry.reserve("creator", Platform.YOUTUBE)
        registry.complete_onboarding("creator", "@creator")
        database.close()
        self.service = FakeYoutubeService()

    def run_cli(self, arguments: list[str]) -> tuple[int, list[str]]:
        output: list[str] = []
        result = main(
            [
                *arguments,
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config),
            ],
            input_fn=Mock(return_value="yes"),
            output_fn=output.append,
            youtube_service_factory=lambda *_args, **_kwargs: self.service,
        )
        return result, output

    def test_cli_exposes_all_optional_youtube_commands(self) -> None:
        help_text = build_parser().format_help()
        self.assertIn("youtube", help_text)
        parser = build_parser()
        commands = (
            ["youtube", "oauth", "--account", "creator", "--client-json", "c.json"],
            [
                "youtube",
                "reauthorize",
                "--account",
                "creator",
                "--client-json",
                "c.json",
            ],
            ["youtube", "status", "--account", "creator"],
            [
                "youtube",
                "comment",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--text",
                "text",
                "--request-id",
                "one",
            ],
            [
                "youtube",
                "reply",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--parent",
                "Ugkx_parent",
                "--text",
                "text",
                "--request-id",
                "two",
            ],
            [
                "youtube",
                "get-rating",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
            ],
            [
                "youtube",
                "test-rating",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--rating",
                "like",
                "--request-id",
                "three",
            ],
        )
        for command in commands:
            with self.subTest(command=command):
                self.assertIsInstance(parser.parse_args(command), argparse.Namespace)

    def test_commands_dispatch_one_exact_account_and_video(self) -> None:
        self.run_cli(
            [
                "youtube",
                "comment",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--text",
                "Exact text",
                "--request-id",
                "comment-1",
            ]
        )
        self.run_cli(
            [
                "youtube",
                "reply",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--parent",
                "Ugkx_parent",
                "--text",
                "Exact reply",
                "--request-id",
                "reply-1",
            ]
        )
        _, rating_output = self.run_cli(
            [
                "youtube",
                "get-rating",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
            ]
        )
        _, diagnostic_output = self.run_cli(
            [
                "youtube",
                "test-rating",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--rating",
                "like",
                "--request-id",
                "rate-1",
                "--observe-browser",
                "--offer-restore",
            ]
        )

        self.assertEqual(
            self.service.calls,
            [
                (
                    "comment",
                    "creator",
                    VIDEO_URL,
                    "Exact text",
                    "comment-1",
                ),
                (
                    "reply",
                    "creator",
                    VIDEO_URL,
                    "Ugkx_parent",
                    "Exact reply",
                    "reply-1",
                ),
                ("get_rating", "creator", VIDEO_URL),
                (
                    "test_rating",
                    "creator",
                    VIDEO_URL,
                    "like",
                    "rate-1",
                    True,
                    True,
                ),
            ],
        )
        self.assertEqual(rating_output, ["creator rating for abc_123: like"])
        self.assertIn(
            "notes=Observed one highlighted like",
            diagnostic_output[0],
        )

    def test_rating_decline_prints_decline_and_exits_nonzero(self) -> None:
        self.service.rating_result = None

        result, output = self.run_cli(
            [
                "youtube",
                "test-rating",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--rating",
                "like",
                "--request-id",
                "declined-rating",
            ]
        )

        self.assertNotEqual(result, 0)
        self.assertEqual(output, ["Declined; no intent or write was created."])

    def test_cli_handles_missing_extra_and_duplicate_without_traceback(self) -> None:
        from social_video_research_controller.youtube import DuplicateRequestError
        from social_video_research_controller.youtube_google import (
            OptionalYoutubeDependencyError,
        )

        output: list[str] = []
        missing_result = main(
            [
                "youtube",
                "get-rating",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config),
            ],
            output_fn=output.append,
            youtube_service_factory=Mock(
                side_effect=OptionalYoutubeDependencyError(
                    "Install with pip install -e '.[youtube]'"
                )
            ),
        )
        self.service.comment_error = DuplicateRequestError(
            "request already exists; inspect the prior result"
        )
        duplicate_result, duplicate_output = self.run_cli(
            [
                "youtube",
                "comment",
                "--account",
                "creator",
                "--video",
                VIDEO_URL,
                "--text",
                "Exact text",
                "--request-id",
                "duplicate",
            ]
        )

        self.assertNotEqual(missing_result, 0)
        self.assertEqual(
            output, ["Install with pip install -e '.[youtube]'"]
        )
        self.assertNotEqual(duplicate_result, 0)
        self.assertIn("will not be replayed", duplicate_output[0])

    def test_rating_diagnostic_rejects_batch_arguments(self) -> None:
        with self.assertRaises(SystemExit):
            build_parser().parse_args(
                [
                    "youtube",
                    "test-rating",
                    "--account",
                    "creator",
                    "other",
                    "--video",
                    VIDEO_URL,
                    "--rating",
                    "like",
                    "--request-id",
                    "one",
                ]
            )

    def test_browser_only_help_runs_without_importing_optional_packages(self) -> None:
        app_root = Path(__file__).parent.parent
        script = (
            "import builtins,runpy,sys\n"
            "real=builtins.__import__\n"
            "def guarded(name,*a,**k):\n"
            "  if name.startswith(('google','keyring')): raise AssertionError(name)\n"
            "  return real(name,*a,**k)\n"
            "builtins.__import__=guarded\n"
            "sys.argv=['main.py','--help']\n"
            "runpy.run_path('main.py',run_name='__main__')\n"
        )

        result = subprocess.run(
            [sys.executable, "-c", script],
            cwd=app_root,
            capture_output=True,
            text=True,
            check=False,
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("run", result.stdout)

    def test_browser_only_status_runs_without_importing_optional_packages(
        self,
    ) -> None:
        app_root = Path(__file__).parent.parent
        script = (
            "import builtins,json,runpy,sys,tempfile\n"
            "from pathlib import Path\n"
            "real=builtins.__import__\n"
            "def guarded(name,*a,**k):\n"
            "  if name.startswith(('google','keyring')): raise AssertionError(name)\n"
            "  return real(name,*a,**k)\n"
            "builtins.__import__=guarded\n"
            "from social_video_research_controller.config import load_config\n"
            "from social_video_research_controller.models import Account,Platform\n"
            "from social_video_research_controller.planner import RunPlanner\n"
            "from social_video_research_controller.storage import Database\n"
            "root=Path(tempfile.mkdtemp())\n"
            "config=root/'config.json'\n"
            "config.write_text(json.dumps({'accounts':[{'id':'creator','platform':'youtube','profile_ref':'chrome-profiles/youtube/creator'}]}))\n"
            "db=Database(root/'state.sqlite3')\n"
            "db.add_account(Account('creator',Platform.YOUTUBE,'chrome-profiles/youtube/creator'))\n"
            "plan=RunPlanner(db,load_config({},root)).create_run({Platform.YOUTUBE:'https://youtu.be/abc_123'})\n"
            "db.close()\n"
            "sys.argv=['main.py','status',plan.id,'--config',str(config),'--data-directory',str(root)]\n"
            "runpy.run_path('main.py',run_name='__main__')\n"
        )

        result = subprocess.run(
            [sys.executable, "-c", script],
            cwd=app_root,
            capture_output=True,
            text=True,
            check=False,
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("selected=1", result.stdout)

    def test_missing_optional_packages_has_actionable_message(self) -> None:
        from social_video_research_controller.youtube_google import (
            OptionalYoutubeDependencyError,
            load_optional_dependencies,
        )

        real_import = builtins.__import__

        def missing(name: str, *args: object, **kwargs: object) -> object:
            if name.startswith(("google", "keyring")):
                raise ModuleNotFoundError(name)
            return real_import(name, *args, **kwargs)

        with patch("builtins.__import__", side_effect=missing):
            with self.assertRaises(OptionalYoutubeDependencyError) as raised:
                load_optional_dependencies()

        self.assertIn("pip install -e '.[youtube]'", str(raised.exception))

    def test_config_and_sqlite_never_contain_client_json_or_tokens(self) -> None:
        client_json = self.root / "desktop-client.json"
        client_json.write_text(
            json.dumps({"installed": {"client_secret": "super-secret"}}),
            encoding="utf-8",
        )
        self.run_cli(
            [
                "youtube",
                "oauth",
                "--account",
                "creator",
                "--client-json",
                str(client_json),
                "--capability",
                "read",
            ]
        )

        self.assertNotIn(
            "super-secret", self.config.read_text(encoding="utf-8")
        )
        self.assertNotIn(b"super-secret", (self.root / "state.sqlite3").read_bytes())


if __name__ == "__main__":
    unittest.main()
