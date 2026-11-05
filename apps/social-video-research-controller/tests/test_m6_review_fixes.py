from __future__ import annotations

import json
import logging
import sqlite3
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from social_video_research_controller.browser import (
    BrowserLauncher,
    ProfileBusyError,
    profile_ownership_marker_path,
)
from social_video_research_controller.cli import main
from social_video_research_controller.config import load_config
from social_video_research_controller.diagnostics import (
    DiagnosticSeverity,
    SystemDoctor,
)
from social_video_research_controller.logging_config import (
    configure_local_logging,
    log_safe_event,
)
from social_video_research_controller.models import Account, JobState, Platform
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.review import (
    IdentityConfirmation,
    ReviewController,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.views import CliReviewView


YOUTUBE_URL = "https://www.youtube.com/watch?v=abc_123"


class RestrictiveRotationTests(unittest.TestCase):
    def test_active_and_rotated_files_are_0600_after_forced_rollover(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            logger = logging.Logger("isolated-rollover-test")
            configure_local_logging(root, logger=logger, max_bytes=80, backup_count=2)
            self.addCleanup(_close_logger, logger)

            for index in range(20):
                log_safe_event(
                    logger,
                    "state",
                    run_id=f"run-{index}",
                    state="in_review",
                )
                for path in (root / "logs").glob("controller.log*"):
                    path.chmod(0o666)

            handler = logger.handlers[0]
            handler.doRollover()
            paths = tuple((root / "logs").glob("controller.log*"))

            self.assertGreaterEqual(len(paths), 2)
            self.assertTrue(
                all(stat.S_IMODE(path.stat().st_mode) == 0o600 for path in paths)
            )

    def test_configuring_isolated_logger_does_not_touch_root_or_shutdown_logging(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root_logger = logging.getLogger()
            before = tuple(root_logger.handlers)
            logger = logging.Logger("isolated-config-test")

            configure_local_logging(Path(directory), logger=logger)
            self.addCleanup(_close_logger, logger)

            self.assertEqual(tuple(root_logger.handlers), before)


class DoctorSchemaTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.config = self.root / "config.json"
        self.config.write_text("{}", encoding="utf-8")

    def _database_result(self) -> object:
        results = SystemDoctor(
            self.root,
            self.config,
            chrome_executable=Path("/bin/echo"),
        ).inspect()
        return next(result for result in results if result.code == "database")

    def test_empty_v0_database_is_blocking_and_read_only(self) -> None:
        path = self.root / "state.sqlite3"
        sqlite3.connect(path).close()
        before = path.read_bytes()

        result = self._database_result()

        self.assertEqual(result.severity, DiagnosticSeverity.FAIL)
        self.assertIn("initialize", result.detail.lower())
        self.assertEqual(path.read_bytes(), before)

    def test_old_schema_is_blocking_and_has_migration_guidance(self) -> None:
        path = self.root / "state.sqlite3"
        connection = sqlite3.connect(path)
        connection.execute("PRAGMA user_version = 5")
        connection.close()
        before = path.read_bytes()

        result = self._database_result()

        self.assertEqual(result.severity, DiagnosticSeverity.FAIL)
        self.assertIn("schema v5", result.detail)
        self.assertIn("migrat", result.detail.lower())
        self.assertEqual(path.read_bytes(), before)

    def test_current_schema_and_required_tables_pass(self) -> None:
        database = Database(self.root / "state.sqlite3")
        database.close()

        result = self._database_result()

        self.assertEqual(result.severity, DiagnosticSeverity.PASS)
        self.assertIn("schema v6", result.detail)

    def test_current_version_with_missing_required_tables_is_blocking(self) -> None:
        path = self.root / "state.sqlite3"
        connection = sqlite3.connect(path)
        connection.execute("PRAGMA user_version = 6")
        connection.close()

        result = self._database_result()

        self.assertEqual(result.severity, DiagnosticSeverity.FAIL)
        self.assertIn("missing required tables", result.detail)
        self.assertIn("initialize", result.detail.lower())

    def test_corrupt_database_is_blocking_with_recovery_guidance(self) -> None:
        path = self.root / "state.sqlite3"
        path.write_bytes(b"not a sqlite database")
        before = path.read_bytes()

        result = self._database_result()

        self.assertEqual(result.severity, DiagnosticSeverity.FAIL)
        self.assertIn("initialize", result.detail.lower())
        self.assertEqual(path.read_bytes(), before)


class ControllerFaultInjectionTests(unittest.TestCase):
    def test_save_survives_injected_next_transition_failure(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database, controller, plan = _review_fixture(root)
            job = plan.jobs[0]
            controller.confirm_candidate(job_id=job.id, account_id=job.account_id)
            self.assertTrue(controller.save_confirmed_candidate())

            with (
                patch.object(
                    database,
                    "complete_or_skip_job",
                    side_effect=RuntimeError("injected advance failure"),
                ),
                self.assertRaisesRegex(RuntimeError, "advance failure"),
            ):
                controller.next()
            database.close()

            reopened = Database(root / "state.sqlite3")
            self.addCleanup(reopened.close)
            self.assertEqual(len(reopened.saved_videos_for_run(plan.id)), 1)
            self.assertEqual(reopened.get_job(job.id).state, JobState.IN_REVIEW)

    def test_completed_checkpoint_with_unconfirmed_real_session_blocks_relaunch(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            executable = root / "Google Chrome"
            executable.write_text("", encoding="utf-8")
            executable.chmod(0o700)
            account = Account(
                "creator",
                Platform.YOUTUBE,
                "chrome-profiles/youtube/creator",
                visible_identity="@creator",
            )
            profile = root / account.profile_ref
            profile.mkdir(parents=True)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            database.synchronize_accounts((account,))
            plan = RunPlanner(
                database,
                load_config(
                    {"selection": {"minimum": 1, "maximum": 1}},
                    root,
                ),
                random_source=_OneRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            launcher = BrowserLauncher(
                executable,
                root,
                popen=Mock(return_value=Mock(pid=11)),
            )
            controller = ReviewController(
                database,
                launcher,
                clipboard=Mock(),
                confirm_closed=lambda _session: False,
            )
            controller.open_next(plan.id)
            controller.confirm_identity("@creator")

            self.assertFalse(controller.next())
            self.assertEqual(
                database.get_job(plan.jobs[0].id).state,
                JobState.REVIEW_COMPLETED,
            )
            self.assertTrue(profile_ownership_marker_path(profile).is_file())
            with self.assertRaises(ProfileBusyError):
                launcher.launch(account, url=YOUTUBE_URL)

            controller.current_session.close(manual_closure_confirmed=True)


class CliVisibilityTests(unittest.TestCase):
    def test_cli_reports_identity_closure_failure_directly(self) -> None:
        controller = Mock()
        opening = _review_job(JobState.OPENING)
        blocked = _review_job(JobState.WRONG_ACCOUNT)
        controller.current_job = opening
        controller.current_session = object()
        controller.current_candidate = None
        controller.database.get_account.return_value = Mock(
            visible_identity="@creator"
        )
        controller.database.get_job.side_effect = [opening, blocked]
        controller.confirm_identity.return_value = IdentityConfirmation(
            JobState.WRONG_ACCOUNT,
            False,
        )

        def retry_close() -> bool:
            controller.current_job = None
            controller.current_session = None
            return True

        controller.retry_close.side_effect = retry_close
        output: list[str] = []
        answers = iter(["@wrong", "retry-close"])

        CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=output.append,
        ).run("run-1")

        self.assertTrue(
            any(
                "wrong_account" in line
                and "closure" in line.lower()
                for line in output
            )
        )

    def test_status_prints_persisted_failed_job_error(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            config = {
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
            config_path = root / "config.json"
            config_path.write_text(json.dumps(config), encoding="utf-8")
            database = Database(root / "state.sqlite3")
            database.synchronize_accounts(
                (
                    Account(
                        "creator",
                        Platform.YOUTUBE,
                        "chrome-profiles/youtube/creator",
                        visible_identity="@creator",
                    ),
                )
            )
            plan = RunPlanner(
                database,
                load_config(config, root),
                random_source=_OneRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            database.transition_job(
                plan.jobs[0].id,
                (JobState.PENDING,),
                JobState.FAILED,
                error="OSError: browser launch failed",
            )
            database.close()
            output: list[str] = []

            result = main(
                [
                    "status",
                    plan.id,
                    "--data-directory",
                    str(root),
                    "--config",
                    str(config_path),
                ],
                output_fn=output.append,
            )

            self.assertEqual(result, 0)
            self.assertTrue(
                any(
                    plan.jobs[0].id in line
                    and "OSError: browser launch failed" in line
                    for line in output
                )
            )


def _close_logger(logger: logging.Logger) -> None:
    for handler in tuple(logger.handlers):
        handler.close()
        logger.removeHandler(handler)


def _review_fixture(
    root: Path,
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
        Mock(launch=Mock(return_value=Mock(account_id="creator"))),
        clipboard=Mock(),
        confirm_closed=lambda _session: True,
    )
    controller.open_next(plan.id)
    controller.confirm_identity("@creator")
    return database, controller, plan


def _review_job(state: JobState) -> object:
    from social_video_research_controller.models import ReviewJob

    return ReviewJob(
        id="job-1",
        run_id="run-1",
        account_id="creator",
        platform=Platform.YOUTUBE,
        source_url=YOUTUBE_URL,
        canonical_url=YOUTUBE_URL,
        position=0,
        state=state,
        created_at="2026-09-20T00:00:00Z",
        error=(
            "OSError: browser launch failed"
            if state is JobState.FAILED
            else None
        ),
    )


class _OneRandom:
    def randint(self, _minimum: int, _maximum: int) -> int:
        return 1

    def sample(self, population: list[str], count: int) -> list[str]:
        return population[:count]

