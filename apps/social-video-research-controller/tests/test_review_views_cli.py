from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from social_video_research_controller.cli import build_parser, main
from social_video_research_controller.config import load_config
from social_video_research_controller.detection import AppleScriptUrlDetector
from social_video_research_controller.models import (
    Account,
    JobState,
    Platform,
    ReviewJob,
)
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.review import (
    ApplicationBusyError,
    ApplicationLock,
    ClipboardError,
    TkClipboard,
    UrlCandidate,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.views import CliReviewView, TkReviewView


class ReviewCliParserTests(unittest.TestCase):
    def test_run_requires_at_least_one_platform_url(self) -> None:
        parser = build_parser()
        with self.assertRaises(SystemExit):
            parser.parse_args(["run", "--cli"])

        options = parser.parse_args(
            ["run", "--youtube", "https://youtu.be/abc_123", "--cli"]
        )
        self.assertEqual(options.command, "run")
        self.assertTrue(options.cli)

    def test_resume_and_status_accept_last_or_explicit_id(self) -> None:
        parser = build_parser()
        self.assertTrue(parser.parse_args(["resume", "--last"]).last)
        self.assertEqual(
            parser.parse_args(["status", "run-123"]).run_id,
            "run-123",
        )

    def test_busy_application_lock_prevents_new_run_creation(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.json").write_text(
                json.dumps({"selection": {"minimum": 0, "maximum": 0}}),
                encoding="utf-8",
            )
            with patch(
                "social_video_research_controller.cli.ApplicationLock.acquire",
                side_effect=ApplicationBusyError("busy"),
            ):
                with self.assertRaises(ApplicationBusyError):
                    main(
                        [
                            "run",
                            "--youtube",
                            "https://youtu.be/abc_123",
                            "--cli",
                            "--data-directory",
                            str(root),
                        ]
                    )
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            count = database.connection.execute(
                "SELECT COUNT(*) FROM runs"
            ).fetchone()[0]
            self.assertEqual(count, 0)

    def test_main_injects_detector_and_configured_save_cap(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.json").write_text(
                json.dumps(
                    {
                        "selection": {"minimum": 0, "maximum": 0},
                        "short_form": {"maximum_per_account": 5},
                    }
                ),
                encoding="utf-8",
            )
            captured: list[object] = []

            def capture(view: CliReviewView, _run_id: str) -> None:
                captured.append(view.controller)

            with patch.object(CliReviewView, "run", autospec=True, side_effect=capture):
                main(
                    [
                        "run",
                        "--instagram",
                        "https://www.instagram.com/reel/ABC123/",
                        "--cli",
                        "--data-directory",
                        str(root),
                    ],
                    output_fn=Mock(),
                )

            self.assertEqual(len(captured), 1)
            self.assertIsInstance(captured[0].url_detector, AppleScriptUrlDetector)
            self.assertEqual(captured[0].maximum_per_account, 5)


class CliReviewViewTests(unittest.TestCase):
    def test_url_capture_actions_require_explicit_confirm_before_save(self) -> None:
        controller = Mock()
        job = _job(JobState.IN_REVIEW)
        controller.current_job = job
        controller.current_candidate = UrlCandidate(
            job.source_url, job.canonical_url, "seed"
        )
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected"
        )
        controller.database.get_job.return_value = job
        controller.detect_candidate.return_value = SimpleNamespace(
            source="applescript",
            canonical_url="https://www.youtube.com/watch?v=detected",
            confirmed=False,
        )
        controller.edit_candidate.return_value = SimpleNamespace(
            source="manual",
            canonical_url="https://www.youtube.com/watch?v=manual",
            confirmed=False,
        )
        controller.confirm_candidate.return_value = SimpleNamespace(
            source="manual",
            canonical_url="https://www.youtube.com/watch?v=manual",
            confirmed=True,
        )

        def pause_action() -> bool:
            controller.current_job = None
            return True

        controller.pause.side_effect = pause_action
        answers = iter(
            [
                "detect",
                "edit",
                "https://youtu.be/manual",
                "confirm",
                "save",
                "note",
                "pause",
            ]
        )
        output: list[str] = []

        CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=output.append,
        ).run("run-1")

        controller.detect_candidate.assert_called_once_with()
        controller.edit_candidate.assert_called_once_with(
            "https://youtu.be/manual"
        )
        controller.confirm_candidate.assert_called_once_with(
            job_id=job.id, account_id=job.account_id
        )
        controller.save_confirmed_candidate.assert_called_once_with("note")
        self.assertTrue(any("Seed URL:" in line for line in output))
        self.assertTrue(any("Candidate/current URL:" in line for line in output))

    def test_save_comment_and_skip_route_through_controller(self) -> None:
        controller = Mock()
        controller.current_job = _job(JobState.OPENING)
        controller.confirm_identity.return_value = JobState.IN_REVIEW
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected"
        )
        controller.database.get_job.side_effect = [
            _job(JobState.OPENING),
            _job(JobState.IN_REVIEW),
            _job(JobState.IN_REVIEW),
            _job(JobState.IN_REVIEW),
            _job(JobState.IN_REVIEW),
            _job(JobState.IN_REVIEW),
        ]
        controller.skip.side_effect = lambda _reason: setattr(
            controller, "current_job", None
        ) or True
        answers = iter(
            [
                "@expected",
                "confirm",
                "save",
                "note",
                "comment",
                "approved text",
                "skip",
                "reason",
            ]
        )
        view = CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=Mock(),
        )

        view.run("run-1")

        controller.confirm_candidate.assert_called_once_with(
            job_id="job-1", account_id="account-1"
        )
        controller.save_confirmed_candidate.assert_called_once_with("note")
        controller.copy_comment.assert_called_once_with("approved text")
        controller.skip.assert_called_once_with("reason")

    def test_next_then_pause_stay_in_one_cli_session(self) -> None:
        controller = Mock()
        first = _job(JobState.IN_REVIEW)
        second = ReviewJob(
            **{
                **first.__dict__,
                "id": "job-2",
                "account_id": "account-2",
                "position": 1,
            }
        )
        controller.current_job = first
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected"
        )
        controller.database.get_job.side_effect = [first, second]

        def next_action() -> bool:
            controller.current_job = second
            return True

        def pause_action() -> bool:
            controller.current_job = None
            return True

        controller.next.side_effect = next_action
        controller.pause.side_effect = pause_action
        answers = iter(["next", "pause"])

        CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=Mock(),
        ).run("run-1")

        controller.next.assert_called_once_with()
        controller.pause.assert_called_once_with()

    def test_pause_refusal_and_clipboard_error_remain_in_cli(self) -> None:
        controller = Mock()
        in_review = _job(JobState.IN_REVIEW)
        paused = _job(JobState.PAUSED)
        controller.current_job = in_review
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected"
        )
        controller.database.get_job.side_effect = [
            in_review,
            in_review,
            paused,
            paused,
        ]
        controller.copy_comment.side_effect = ClipboardError(
            "clipboard unavailable"
        )
        pause_calls = 0

        def pause_action() -> bool:
            nonlocal pause_calls
            pause_calls += 1
            if pause_calls == 2:
                controller.current_job = None
                return True
            return False

        controller.pause.side_effect = pause_action
        output: list[str] = []
        answers = iter(["comment", "draft", "pause", "pause"])

        CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=output.append,
        ).run("run-1")

        self.assertEqual(controller.pause.call_count, 2)
        self.assertTrue(
            any("clipboard unavailable" in message for message in output)
        )

    def test_blocked_pause_and_retry_close_failures_print_closure_status(
        self,
    ) -> None:
        controller = Mock()
        blocked = _job(JobState.WRONG_ACCOUNT)
        controller.current_job = blocked
        controller.current_session = object()
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected"
        )
        controller.database.get_job.return_value = blocked
        calls = 0

        def retry_close() -> bool:
            nonlocal calls
            calls += 1
            if calls == 2:
                controller.current_job = None
            return False

        controller.retry_close.side_effect = retry_close
        output: list[str] = []
        answers = iter(["pause", "retry-close"])

        CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=output.append,
        ).run("run-1")

        self.assertEqual(controller.retry_close.call_count, 2)
        self.assertEqual(
            sum("closure" in message.lower() for message in output),
            2,
        )

    def test_cli_pause_refusal_retains_application_lock_until_retry(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.json").write_text(
                json.dumps(
                    {
                        "selection": {"minimum": 1, "maximum": 1},
                        "accounts": [
                            {
                                "id": "creator",
                                "platform": "youtube",
                                "profile_ref": "chrome-profiles/youtube/creator",
                                "visible_identity": "@creator",
                                "onboarded": True,
                                "auth_state": "ready",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            lock_path = root / ".review-controller.lock"
            closure_attempts = 0

            def input_fn(prompt: str) -> str:
                nonlocal closure_attempts
                if prompt.startswith("Visible identity"):
                    return "@creator"
                if prompt.startswith("Action [detect"):
                    return "pause"
                if prompt.startswith("Pause is checkpointed"):
                    with self.assertRaises(ApplicationBusyError):
                        ApplicationLock.acquire(lock_path)
                    return "pause"
                if prompt.startswith("Confirm the dedicated"):
                    closure_attempts += 1
                    return "no" if closure_attempts == 1 else "yes"
                raise AssertionError(prompt)

            session = _Session("creator")
            with patch(
                "social_video_research_controller.cli.BrowserLauncher.launch",
                return_value=session,
            ):
                result = main(
                    [
                        "run",
                        "--youtube",
                        "https://youtu.be/abc_123",
                        "--cli",
                        "--data-directory",
                        str(root),
                    ],
                    input_fn=input_fn,
                    output_fn=Mock(),
                )

            self.assertEqual(result, 0)
            self.assertTrue(session.closed)
            released = ApplicationLock.acquire(lock_path)
            released.release()


class TkReviewViewTests(unittest.TestCase):
    def test_topmost_and_focus_local_shortcuts_are_configured_without_global_hooks(
        self,
    ) -> None:
        root = Mock()
        root.tk = Mock()
        toolkit = _FakeTk(root)
        controller = Mock()
        controller.current_job = _job(JobState.IN_REVIEW)
        controller.database.get_job.return_value = _job(JobState.IN_REVIEW)
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected",
            auth_state=SimpleNamespace(value="ready"),
        )
        controller.database.list_jobs.return_value = (_job(JobState.IN_REVIEW),)

        view = TkReviewView(
            controller,
            "run-1",
            topmost=True,
            tk_module=toolkit,
        )
        view.build()

        root.attributes.assert_called_once_with("-topmost", True)
        bound = {call.args[0] for call in root.bind.call_args_list}
        self.assertEqual(bound, {"<Control-s>", "<Right>", "<Escape>"})
        self.assertIsInstance(controller.clipboard, TkClipboard)
        self.assertFalse(hasattr(view, "global_hotkey"))
        root.protocol.assert_called_once()
        self.assertEqual(root.protocol.call_args.args[0], "WM_DELETE_WINDOW")

    def test_window_manager_close_routes_through_pause_and_retries(self) -> None:
        root = Mock()
        toolkit = _FakeTk(root)
        controller = Mock()
        controller.current_job = _job(JobState.IN_REVIEW)
        controller.pause.side_effect = [False, True]
        controller.database.get_job.return_value = _job(JobState.PAUSED)
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected",
            auth_state=SimpleNamespace(value="ready"),
        )
        controller.database.list_jobs.return_value = (_job(JobState.PAUSED),)
        view = TkReviewView(controller, "run-1", tk_module=toolkit)
        view.root = root
        view.status = _StringVar()

        view._window_close()
        root.destroy.assert_not_called()
        self.assertIn("closure", view.status.get().lower())

        view._window_close()
        root.destroy.assert_called_once_with()

    def test_tk_url_controls_route_through_controller(self) -> None:
        root = Mock()
        toolkit = _FakeTk(root)
        controller = Mock()
        job = _job(JobState.IN_REVIEW)
        controller.current_job = job
        controller.current_candidate = UrlCandidate(
            job.source_url, job.canonical_url, "seed"
        )
        detected = UrlCandidate(
            "https://youtu.be/detected",
            "https://www.youtube.com/watch?v=detected",
            "applescript",
        )
        manual = UrlCandidate(
            "https://youtu.be/manual",
            "https://www.youtube.com/watch?v=manual",
            "manual",
        )

        def detect_candidate() -> UrlCandidate:
            controller.current_candidate = detected
            return detected

        def edit_candidate(_value: str) -> UrlCandidate:
            controller.current_candidate = manual
            return manual

        controller.detect_candidate.side_effect = detect_candidate
        controller.edit_candidate.side_effect = edit_candidate
        controller.database.get_job.return_value = job
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected",
            auth_state=SimpleNamespace(value="ready"),
        )
        controller.database.list_jobs.return_value = (job,)
        view = TkReviewView(controller, "run-1", tk_module=toolkit)
        view.root = root
        view.status = _StringVar()
        view.candidate = _ValueWidget("https://youtu.be/manual")
        view.note = _ValueWidget("note")

        view._detect()
        self.assertEqual(
            view.candidate.get(),
            "https://www.youtube.com/watch?v=detected",
        )
        view.candidate.value = "https://youtu.be/manual"
        view._edit_candidate()
        view._confirm_candidate()
        view._save()

        controller.detect_candidate.assert_called_once_with()
        controller.edit_candidate.assert_called_once_with(
            "https://youtu.be/manual"
        )
        controller.confirm_candidate.assert_called_once_with(
            job_id=job.id, account_id=job.account_id
        )
        controller.save_confirmed_candidate.assert_called_once_with("note")

    def test_skip_has_own_reason_and_clipboard_error_sets_status(self) -> None:
        root = Mock()
        toolkit = _FakeTk(root)
        controller = Mock()
        controller.current_job = _job(JobState.IN_REVIEW)
        controller.database.get_job.return_value = _job(JobState.IN_REVIEW)
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected",
            auth_state=SimpleNamespace(value="ready"),
        )
        controller.database.list_jobs.return_value = (_job(JobState.IN_REVIEW),)
        controller.copy_comment.side_effect = ClipboardError("copy failed")
        view = TkReviewView(
            controller, "run-1", tk_module=toolkit
        )
        view.root = root
        view.status = _StringVar()
        view.note = _ValueWidget("video note")
        view.skip_reason = _ValueWidget("skip reason")
        view.comment = _ValueWidget("approved draft")

        view._skip()
        view._copy()

        controller.skip.assert_called_once_with("skip reason")
        self.assertIn("copy failed", view.status.get())

    def test_pause_only_closes_tk_after_confirmation(self) -> None:
        root = Mock()
        toolkit = _FakeTk(root)
        controller = Mock()
        controller.current_job = _job(JobState.PAUSED)
        controller.pause.side_effect = [False, True]
        controller.database.get_job.return_value = _job(JobState.PAUSED)
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected",
            auth_state=SimpleNamespace(value="ready"),
        )
        controller.database.list_jobs.return_value = (_job(JobState.PAUSED),)
        view = TkReviewView(controller, "run-1", tk_module=toolkit)
        view.root = root
        view.status = _StringVar()

        view._pause()
        root.quit.assert_not_called()
        root.destroy.assert_not_called()
        self.assertIn("closure", view.status.get().lower())

        view._pause()
        root.quit.assert_called_once_with()
        root.destroy.assert_called_once_with()


class TkFallbackTests(unittest.TestCase):
    def test_review_error_is_not_mislabeled_as_tk_startup_failure(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.json").write_text(
                json.dumps({"selection": {"minimum": 0, "maximum": 0}}),
                encoding="utf-8",
            )
            output: list[str] = []
            with (
                patch.object(TkReviewView, "build", return_value=Mock()),
                patch.object(
                    TkReviewView,
                    "run",
                    side_effect=RuntimeError("browser launch failed"),
                ),
            ):
                with self.assertRaisesRegex(
                    RuntimeError, "browser launch failed"
                ):
                    main(
                        [
                            "run",
                            "--youtube",
                            "https://youtu.be/abc_123",
                            "--data-directory",
                            str(root),
                        ],
                        output_fn=output.append,
                    )

            self.assertFalse(
                any("Tkinter controller could not start" in line for line in output)
            )

    def test_resume_without_reconciliation_prints_no_warning(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "config.json").write_text(
                json.dumps({"selection": {"minimum": 0, "maximum": 0}}),
                encoding="utf-8",
            )
            main(
                [
                    "run",
                    "--youtube",
                    "https://youtu.be/abc_123",
                    "--cli",
                    "--data-directory",
                    str(root),
                ],
                output_fn=Mock(),
            )
            output: list[str] = []

            main(
                [
                    "resume",
                    "--last",
                    "--cli",
                    "--data-directory",
                    str(root),
                ],
                output_fn=output.append,
            )

            self.assertFalse(
                any("manual platform actions" in line for line in output)
            )

    def test_resume_warns_when_interrupted_job_is_reconciled(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw_config = {
                "selection": {"minimum": 1, "maximum": 1},
                "accounts": [
                    {
                        "id": "creator",
                        "platform": "youtube",
                        "profile_ref": "chrome-profiles/youtube/creator",
                        "visible_identity": "@creator",
                    }
                ],
            }
            (root / "config.json").write_text(
                json.dumps(raw_config), encoding="utf-8"
            )
            database = Database(root / "state.sqlite3")
            account = Account(
                "creator",
                Platform.YOUTUBE,
                "chrome-profiles/youtube/creator",
                visible_identity="@creator",
            )
            database.synchronize_accounts((account,))
            plan = RunPlanner(
                database,
                load_config(raw_config, root),
                random_source=_OneRandom(),
            ).create_run({Platform.YOUTUBE: "https://youtu.be/abc_123"})
            database.transition_job(
                plan.jobs[0].id,
                (JobState.PENDING,),
                JobState.OPENING,
            )
            database.close()
            output: list[str] = []

            with patch.object(CliReviewView, "run", return_value=None):
                main(
                    [
                        "resume",
                        "--last",
                        "--cli",
                        "--data-directory",
                        str(root),
                    ],
                    output_fn=output.append,
                )

            self.assertTrue(
                any("manual platform actions" in line for line in output)
            )


def _job(state: JobState) -> ReviewJob:
    return ReviewJob(
        id="job-1",
        run_id="run-1",
        account_id="account-1",
        platform=Platform.YOUTUBE,
        source_url="https://youtu.be/abc_123",
        canonical_url="https://www.youtube.com/watch?v=abc_123",
        position=0,
        state=state,
        created_at="2026-09-20T20:00:00Z",
    )


class _Widget:
    def __init__(self, *_args: object, **_kwargs: object) -> None:
        self.value = ""

    def grid(self, *_args: object, **_kwargs: object) -> None:
        pass

    def configure(self, *_args: object, **_kwargs: object) -> None:
        pass

    def get(self) -> str:
        return self.value

    def delete(self, _start: int, _end: object) -> None:
        self.value = ""

    def insert(self, _index: int, value: str) -> None:
        self.value = value


class _ValueWidget(_Widget):
    def __init__(self, value: str) -> None:
        self.value = value

    def get(self, *_args: object) -> str:
        return self.value


class _StringVar:
    def __init__(self, value: str = "") -> None:
        self.value = value

    def set(self, value: str) -> None:
        self.value = value

    def get(self) -> str:
        return self.value


class _FakeTk:
    END = "end"
    NORMAL = "normal"
    DISABLED = "disabled"

    def __init__(self, root: Mock) -> None:
        self._root = root
        self.Label = _Widget
        self.Button = _Widget
        self.Entry = _Widget
        self.Text = _Widget
        self.StringVar = _StringVar

    def Tk(self) -> Mock:
        return self._root


class _OneRandom:
    def randint(self, minimum: int, maximum: int) -> int:
        return 1

    def sample(self, population: list[str], count: int) -> list[str]:
        return population[:count]


class _Session:
    def __init__(self, account_id: str) -> None:
        self.account_id = account_id
        self.closed = False

    def close(self, *, manual_closure_confirmed: bool = False) -> bool:
        self.closed = manual_closure_confirmed
        return self.closed


if __name__ == "__main__":
    unittest.main()
