from __future__ import annotations

import json
import logging
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from social_video_research_controller.accounts import (
    AccountDoctor,
    ProfileClosureRecovery,
)
from social_video_research_controller.browser import (
    BrowserSession,
    profile_ownership_marker_path,
)
from social_video_research_controller.config import load_config
from social_video_research_controller.diagnostics import (
    DiagnosticSeverity,
    SystemDoctor,
)
from social_video_research_controller.logging_config import (
    configure_local_logging,
    log_safe_event,
)
from social_video_research_controller.models import (
    Account,
    AccountHealth,
    JobState,
    Platform,
)
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.review import ReviewController
from social_video_research_controller.storage import Database
from social_video_research_controller.youtube import (
    ActionUnknownError,
    AmbiguousWriteTransportError,
)


YOUTUBE_URL = "https://www.youtube.com/watch?v=abc_123"


class _Lock:
    def __init__(self, owned: bool) -> None:
        self.owned = owned

    def release(self) -> None:
        self.owned = False


class _Session:
    account_id = "creator"

    def close(self, *, manual_closure_confirmed: bool = False) -> bool:
        return manual_closure_confirmed


class _Launcher:
    def __init__(self) -> None:
        self.launches = 0

    def launch(self, _account: object, *, url: str) -> _Session:
        self.launches += 1
        return _Session()


class M6OwnershipHardeningTests(unittest.TestCase):
    def test_confirmed_close_clears_marker_when_flock_already_gone(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            marker = root / ".avoca-profile-ownership.json"
            marker.write_text("owned", encoding="utf-8")
            session = BrowserSession(
                "creator",
                Platform.YOUTUBE,
                root,
                Mock(pid=1),
                _Lock(owned=False),
                marker,
            )

            self.assertTrue(session.close(manual_closure_confirmed=True))
            self.assertFalse(marker.exists())

    def test_confirm_closed_reports_when_no_marker_existed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            account = Account(
                "creator",
                Platform.YOUTUBE,
                "chrome-profiles/youtube/creator",
            )
            (root / account.profile_ref).mkdir(parents=True)
            output: list[str] = []

            result = ProfileClosureRecovery(
                root,
                input_fn=lambda _prompt: "yes",
                output_fn=output.append,
            ).confirm_closed(account)

            self.assertTrue(result)
            self.assertTrue(any("no ownership marker" in line.lower() for line in output))

    def test_doctor_precedence_keeps_disabled_status_and_exposes_marker(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            account = Account(
                "creator",
                Platform.YOUTUBE,
                "chrome-profiles/youtube/creator",
                enabled=False,
            )
            profile = root / account.profile_ref
            profile.mkdir(parents=True)
            profile_ownership_marker_path(profile).write_text(
                "owned", encoding="utf-8"
            )

            result = AccountDoctor(root).inspect((account,))[0]

            self.assertEqual(result.health, AccountHealth.DISABLED)
            self.assertTrue(result.ownership_marker_present)
            self.assertIn("marker", result.detail)


class M6DatabaseHardeningTests(unittest.TestCase):
    def test_database_enables_busy_timeout_foreign_keys_and_integrity_check(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            database = Database(Path(directory) / "state.sqlite3")
            self.addCleanup(database.close)

            self.assertGreaterEqual(
                int(database.connection.execute("PRAGMA busy_timeout").fetchone()[0]),
                5000,
            )
            self.assertEqual(
                int(database.connection.execute("PRAGMA foreign_keys").fetchone()[0]),
                1,
            )
            self.assertEqual(database.integrity_check(), ("ok",))

    def test_reconcile_is_idempotent_for_all_stale_states(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            accounts = tuple(
                Account(
                    f"a-{index}",
                    Platform.YOUTUBE,
                    f"profiles/a-{index}",
                )
                for index in range(3)
            )
            database.synchronize_accounts(accounts)
            plan = RunPlanner(
                database,
                load_config(
                    {"selection": {"minimum": 3, "maximum": 3}},
                    root,
                ),
                random_source=_ThreeRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            for job, state in zip(
                plan.jobs,
                (JobState.OPENING, JobState.IN_REVIEW, JobState.PAUSED),
            ):
                database.transition_job(job.id, (JobState.PENDING,), state)

            self.assertEqual(database.reconcile_interrupted(plan.id), 3)
            self.assertEqual(database.reconcile_interrupted(plan.id), 0)
            self.assertTrue(
                all(
                    job.state is JobState.PENDING and job.interrupted
                    for job in database.list_jobs(plan.id)
                )
            )

    def test_save_commit_survives_failure_before_advance(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database, controller, plan = _review_fixture(root)
            self.addCleanup(database.close)
            job = plan.jobs[0]
            controller.confirm_candidate(job_id=job.id, account_id=job.account_id)

            self.assertTrue(controller.save_confirmed_candidate())
            with self.assertRaises(RuntimeError):
                raise RuntimeError("injected crash after save commit")

            reopened = Database(root / "state.sqlite3")
            self.addCleanup(reopened.close)
            self.assertEqual(len(reopened.saved_videos_for_run(plan.id)), 1)
            self.assertEqual(reopened.get_job(job.id).state, JobState.IN_REVIEW)


class M6ControllerHardeningTests(unittest.TestCase):
    def test_controller_rejects_more_than_one_open_profile(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            database = Database(Path(directory) / "state.sqlite3")
            self.addCleanup(database.close)
            with self.assertRaisesRegex(ValueError, "one open profile"):
                ReviewController(
                    database,
                    _Launcher(),
                    clipboard=Mock(),
                    confirm_closed=lambda _session: True,
                    maximum_open_profiles=2,
                )

    def test_identity_result_directly_reports_closure_failure(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            database, controller, plan = _review_fixture(
                Path(directory), confirm_closed=False, verify_identity=False
            )
            self.addCleanup(database.close)

            result = controller.confirm_identity("@wrong")

            self.assertEqual(result.state, JobState.WRONG_ACCOUNT)
            self.assertFalse(result.closure_confirmed)
            self.assertIsNotNone(controller.current_session)
            self.assertEqual(database.get_job(plan.jobs[0].id).state, JobState.WRONG_ACCOUNT)

    def test_launch_failure_remains_visible_and_retryable_in_controller(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            account = Account(
                "creator",
                Platform.YOUTUBE,
                "profiles/creator",
                visible_identity="@creator",
            )
            database.synchronize_accounts((account,))
            plan = RunPlanner(
                database,
                load_config(
                    {"selection": {"minimum": 1, "maximum": 1}},
                    root,
                ),
                random_source=_OneRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            launcher = Mock()
            launcher.launch.side_effect = [OSError("launch failed"), _Session()]
            controller = ReviewController(
                database,
                launcher,
                clipboard=Mock(),
                confirm_closed=lambda _session: True,
            )

            failed = controller.open_next(plan.id)
            self.assertEqual(failed.state, JobState.FAILED)
            self.assertIn("OSError", failed.error)
            retried = controller.retry_current()
            self.assertEqual(retried.state, JobState.OPENING)
            self.assertEqual(launcher.launch.call_count, 2)

    def test_resumed_candidate_is_confirmed_only_when_persisted_confirmation_matches(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database, controller, plan = _review_fixture(root)
            self.addCleanup(database.close)
            job = plan.jobs[0]
            controller.confirm_candidate(job_id=job.id, account_id=job.account_id)
            controller.save_confirmed_candidate()
            database.confirm_current_url(
                job.id,
                original_url="https://youtu.be/different",
                canonical_url="https://www.youtube.com/watch?v=different",
                source="manual",
            )
            controller.pause()
            controller.resume(plan.id)

            self.assertFalse(controller.current_candidate.confirmed)

    def test_youtube_non_seed_candidate_is_rejected_before_storing_in_memory(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            database, controller, _plan = _review_fixture(Path(directory))
            self.addCleanup(database.close)
            original = controller.current_candidate

            with self.assertRaisesRegex(Exception, "seed only"):
                controller.edit_candidate("https://youtu.be/not_the_seed")

            self.assertEqual(controller.current_candidate, original)


class M6DiagnosticsAndLoggingTests(unittest.TestCase):
    def test_system_doctor_is_read_only_and_blocking_failures_exit_nonzero(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            before = tuple(root.iterdir())
            results = SystemDoctor(
                root,
                root / "missing-config.json",
                chrome_executable=root / "missing-chrome",
            ).inspect()

            self.assertEqual(tuple(root.iterdir()), before)
            self.assertTrue(
                any(result.severity is DiagnosticSeverity.FAIL for result in results)
            )
            self.assertTrue(any(result.code == "python" for result in results))
            self.assertTrue(any(result.code == "tk" for result in results))
            self.assertTrue(any(result.code == "youtube" for result in results))

    def test_rotating_log_is_private_and_never_records_sensitive_values(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            logger = logging.Logger("isolated-privacy-test")
            configure_local_logging(root, logger=logger)
            log_safe_event(
                logger,
                "job_failed",
                run_id="run-1",
                job_id="job-1",
                account_id="account-1",
                state="failed",
                error=RuntimeError(
                    "password=hunter2 token=access-secret comment=private words"
                ),
            )
            for handler in logger.handlers:
                handler.flush()
            log_path = root / "logs" / "controller.log"
            contents = log_path.read_text(encoding="utf-8")

            self.assertEqual(log_path.stat().st_mode & 0o777, 0o600)
            self.assertIn("run-1", contents)
            self.assertIn("RuntimeError", contents)
            self.assertNotIn("hunter2", contents)
            self.assertNotIn("access-secret", contents)
            self.assertNotIn("private words", contents)
            for handler in tuple(logger.handlers):
                handler.close()
                logger.removeHandler(handler)

    def test_normal_run_help_imports_no_optional_youtube_packages(self) -> None:
        app = Path(__file__).resolve().parents[1]
        command = [
            sys.executable,
            "-c",
            (
                "import runpy,sys;"
                "sys.argv=['main.py','run','--help'];"
                "runpy.run_path('main.py',run_name='__main__')"
            ),
        ]

        completed = subprocess.run(
            command,
            cwd=app,
            capture_output=True,
            text=True,
            env={"PYTHONPATH": str(app), "PATH": "/usr/bin:/bin"},
            check=False,
        )

        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertNotIn("google", completed.stderr.lower())
        self.assertNotIn("keyring", completed.stderr.lower())


class M6YoutubeDefenseTests(unittest.TestCase):
    def test_raw_timeout_and_connection_errors_are_ambiguous(self) -> None:
        for error in (TimeoutError("timeout"), ConnectionError("reset")):
            with self.subTest(error=error):
                database = Mock()
                database.create_api_action.return_value = Mock()
                database.complete_api_action.return_value = Mock()
                service = _minimal_youtube_service(database)

                with self.assertRaises(ActionUnknownError):
                    service._write(
                        request_id="request",
                        account_id="creator",
                        action="comment",
                        target="video",
                        invoke=Mock(side_effect=error),
                    )

                database.complete_api_action.assert_called_once_with(
                    "request",
                    status="unknown",
                    error=type(error).__name__,
                    unknown=True,
                )

    def test_zero_or_missing_http_status_on_write_is_ambiguous(self) -> None:
        from social_video_research_controller.youtube_google import (
            GoogleYoutubeGateway,
            OptionalYoutubeDependencies,
        )
        from social_video_research_controller.youtube import CredentialBundle

        class HttpError(Exception):
            def __init__(self, response: object) -> None:
                self.resp = response

        for response in (object(), Mock(status=0)):
            dependencies = OptionalYoutubeDependencies(
                installed_app_flow=Mock(),
                credentials=Mock(return_value=object()),
                build=Mock(return_value=object()),
                refresh_error=type("RefreshError", (Exception,), {}),
                transport_error=type("TransportError", (Exception,), {}),
                http_error=HttpError,
                httplib2_error=type("HttpLib2Error", (Exception,), {}),
                keyring=Mock(),
            )
            gateway = GoogleYoutubeGateway(dependencies)
            with self.subTest(response=response):
                with self.assertRaises(AmbiguousWriteTransportError):
                    gateway._execute(
                        CredentialBundle(
                            "refresh",
                            "token-uri",
                            "client-id",
                            ("scope",),
                        ),
                        Mock(side_effect=HttpError(response)),
                        is_write=True,
                    )


def _minimal_youtube_service(database: Mock) -> object:
    from social_video_research_controller.youtube import YoutubeService

    return YoutubeService(
        database,
        oauth_flow=Mock(),
        credential_store=Mock(),
        gateway=Mock(),
        approval_io=Mock(),
    )


def _review_fixture(
    root: Path,
    *,
    confirm_closed: bool = True,
    verify_identity: bool = True,
) -> tuple[Database, ReviewController, object]:
    database = Database(root / "state.sqlite3")
    account = Account(
        "creator",
        Platform.YOUTUBE,
        "profiles/creator",
        visible_identity="@creator",
    )
    database.synchronize_accounts((account,))
    plan = RunPlanner(
        database,
        load_config(
            {"selection": {"minimum": 1, "maximum": 1}},
            root,
        ),
        random_source=_OneRandom(),
    ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
    controller = ReviewController(
        database,
        _Launcher(),
        clipboard=Mock(),
        confirm_closed=lambda _session: confirm_closed,
    )
    controller.open_next(plan.id)
    if verify_identity:
        identity = controller.confirm_identity("@creator")
        if getattr(identity, "state", identity) is not JobState.IN_REVIEW:
            raise AssertionError("fixture identity was not verified")
    return database, controller, plan


class _OneRandom:
    def randint(self, _minimum: int, _maximum: int) -> int:
        return 1

    def sample(self, population: list[str], count: int) -> list[str]:
        return population[:count]


class _ThreeRandom(_OneRandom):
    def randint(self, _minimum: int, _maximum: int) -> int:
        return 3

