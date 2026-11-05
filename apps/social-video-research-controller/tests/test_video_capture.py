from __future__ import annotations

import sqlite3
import subprocess
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from social_video_research_controller.config import load_config
from social_video_research_controller.detection import (
    AppleScriptUrlDetector,
    DetectionStatus,
)
from social_video_research_controller.models import Account, JobState, Platform
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.review import (
    ReviewController,
    ReviewStateError,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.views import TkReviewView


URLS = {
    Platform.YOUTUBE: "https://www.youtube.com/watch?v=seed_123",
    Platform.INSTAGRAM: "https://www.instagram.com/reel/SEED123/",
    Platform.TIKTOK: "https://www.tiktok.com/@creator/video/1234567890",
}
FEED_URLS = {
    Platform.INSTAGRAM: "https://www.instagram.com/reel/FEED456/?utm_source=x",
    Platform.TIKTOK: "https://www.tiktok.com/@creator/video/9876543210",
}


def fixed_clock() -> datetime:
    return datetime(2026, 9, 20, 22, 0, tzinfo=timezone.utc)


class FakeSession:
    def __init__(self, account_id: str) -> None:
        self.account_id = account_id

    def close(self, *, manual_closure_confirmed: bool = False) -> bool:
        return manual_closure_confirmed


class FakeLauncher:
    def __init__(self) -> None:
        self.launches: list[tuple[str, str]] = []

    def launch(self, account: Account, *, url: str) -> FakeSession:
        self.launches.append((account.id, url))
        return FakeSession(account.id)


class AppleScriptDetectorTests(unittest.TestCase):
    def test_detector_uses_fixed_argv_without_shell(self) -> None:
        runner = Mock(
            return_value=SimpleNamespace(
                returncode=0,
                stdout="https://www.instagram.com/reel/ABC123/\n",
                stderr="",
            )
        )

        result = AppleScriptUrlDetector(runner=runner, timeout=1.5).detect()

        self.assertEqual(result.status, DetectionStatus.DETECTED)
        self.assertEqual(result.url, "https://www.instagram.com/reel/ABC123/")
        args, kwargs = runner.call_args
        self.assertEqual(args[0][0:2], ["osascript", "-e"])
        self.assertNotIn("Google Chrome", args[0][0])
        self.assertEqual(
            kwargs,
            {
                "capture_output": True,
                "text": True,
                "timeout": 1.5,
                "check": False,
                "shell": False,
            },
        )

    def test_detector_maps_recoverable_failures(self) -> None:
        cases = (
            (
                Mock(
                    return_value=SimpleNamespace(
                        returncode=1,
                        stdout="",
                        stderr="Not authorized to send Apple events",
                    )
                ),
                DetectionStatus.PERMISSION_DENIED,
            ),
            (
                Mock(
                    return_value=SimpleNamespace(
                        returncode=1,
                        stdout="",
                        stderr="Google Chrome got an error: no window",
                    )
                ),
                DetectionStatus.NO_FRONT_WINDOW,
            ),
            (
                Mock(
                    side_effect=subprocess.TimeoutExpired(
                        cmd=["osascript"], timeout=1
                    )
                ),
                DetectionStatus.TIMEOUT,
            ),
            (
                Mock(
                    return_value=SimpleNamespace(
                        returncode=0, stdout=" \n", stderr=""
                    )
                ),
                DetectionStatus.EMPTY_OUTPUT,
            ),
            (
                Mock(
                    return_value=SimpleNamespace(
                        returncode=2, stdout="", stderr="unexpected"
                    )
                ),
                DetectionStatus.FAILED,
            ),
        )
        for runner, expected in cases:
            with self.subTest(expected=expected):
                result = AppleScriptUrlDetector(runner=runner).detect()
                self.assertEqual(result.status, expected)
                self.assertTrue(result.message)

    def test_detector_maps_missing_or_failed_osascript_to_recoverable_failure(
        self,
    ) -> None:
        for error in (
            FileNotFoundError("osascript missing"),
            OSError("could not execute osascript"),
        ):
            with self.subTest(error=error):
                result = AppleScriptUrlDetector(
                    runner=Mock(side_effect=error)
                ).detect()

                self.assertEqual(result.status, DetectionStatus.FAILED)
                self.assertIsNone(result.url)
                self.assertIn("paste", result.message.lower())


class ConfirmedUrlWorkflowTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)

    def _controller(
        self,
        platform: Platform,
        *,
        cap: int = 3,
        detector: object | None = None,
    ) -> tuple[Database, ReviewController, FakeLauncher, object]:
        database = Database(self.root / f"{platform.value}-{cap}.sqlite3", clock=fixed_clock)
        self.addCleanup(database.close)
        account = Account(
            "creator",
            platform,
            f"chrome-profiles/{platform.value}/creator",
            visible_identity="@creator",
        )
        database.synchronize_accounts((account,))
        plan = RunPlanner(
            database,
            load_config(
                {
                    "selection": {"minimum": 1, "maximum": 1},
                    "short_form": {"maximum_per_account": cap},
                },
                self.root,
            ),
            random_source=_OneRandom(),
        ).create_run({platform: URLS[platform]})
        launcher = FakeLauncher()
        controller = ReviewController(
            database,
            launcher,
            clipboard=Mock(),
            confirm_closed=lambda _session: True,
            url_detector=detector or Mock(),
            maximum_per_account=cap,
        )
        job = controller.open_next(plan.id)
        self.assertIsNotNone(job)
        controller.confirm_identity("@creator")
        return database, controller, launcher, plan

    def test_seed_requires_confirmation_before_save(self) -> None:
        database, controller, _launcher, plan = self._controller(Platform.INSTAGRAM)

        with self.assertRaisesRegex(ReviewStateError, "confirm"):
            controller.save_confirmed_candidate()
        self.assertEqual(database.saved_videos_for_run(plan.id), ())

        candidate = controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )
        self.assertTrue(candidate.confirmed)
        self.assertTrue(controller.save_confirmed_candidate(note="seed note"))
        saved = database.saved_videos_for_run(plan.id)
        self.assertEqual(saved[0]["source"], "seed_confirmed")
        self.assertEqual(saved[0]["origin"], "seed")
        self.assertEqual(saved[0]["ordinal"], 1)

    def test_manual_feed_save_tracks_original_canonical_and_confirmation(self) -> None:
        database, controller, _launcher, plan = self._controller(Platform.INSTAGRAM)
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        controller.save_confirmed_candidate()

        candidate = controller.edit_candidate(FEED_URLS[Platform.INSTAGRAM])
        self.assertFalse(candidate.confirmed)
        self.assertEqual(candidate.source, "manual")
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        self.assertTrue(controller.save_confirmed_candidate(note="feed"))

        saved = database.saved_videos_for_run(plan.id)
        self.assertEqual([row["ordinal"] for row in saved], [1, 2])
        self.assertEqual(saved[1]["source"], "manual_confirmed")
        self.assertEqual(saved[1]["origin"], "feed")
        self.assertEqual(saved[1]["original_url"], FEED_URLS[Platform.INSTAGRAM])
        self.assertEqual(
            saved[1]["canonical_url"],
            "https://www.instagram.com/reel/FEED456",
        )
        job = database.get_job(plan.jobs[0].id)
        self.assertEqual(job.confirmed_canonical_url, saved[1]["canonical_url"])

    def test_valid_detected_url_can_be_confirmed_and_saved(self) -> None:
        detector = Mock()
        detector.detect.return_value = SimpleNamespace(
            status=DetectionStatus.DETECTED,
            url=FEED_URLS[Platform.TIKTOK],
            message="Detected Chrome URL.",
        )
        database, controller, _launcher, plan = self._controller(
            Platform.TIKTOK, detector=detector
        )
        controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )
        controller.save_confirmed_candidate()

        candidate = controller.detect_candidate()
        self.assertEqual(candidate.source, "applescript")
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        controller.save_confirmed_candidate()

        self.assertEqual(
            database.saved_videos_for_run(plan.id)[1]["source"],
            "applescript_confirmed",
        )

    def test_detection_failures_leave_manual_paste_available(self) -> None:
        for status in (
            DetectionStatus.PERMISSION_DENIED,
            DetectionStatus.TIMEOUT,
            DetectionStatus.EMPTY_OUTPUT,
            DetectionStatus.NO_FRONT_WINDOW,
        ):
            with self.subTest(status=status):
                detector = Mock()
                detector.detect.return_value = SimpleNamespace(
                    status=status, url=None, message=f"{status.value}; paste instead."
                )
                _database, controller, _launcher, _plan = self._controller(
                    Platform.INSTAGRAM, detector=detector
                )
                result = controller.detect_candidate()
                self.assertEqual(result.status, status)
                manual = controller.edit_candidate(FEED_URLS[Platform.INSTAGRAM])
                self.assertEqual(manual.source, "manual")

    def test_detected_and_manual_urls_use_strict_platform_parser(self) -> None:
        bad_values = (
            "https://www.youtube.com/watch?v=wrong-platform",
            "https://www.instagram.com/explore/",
            "https://localhost/reel/ABC123/",
            "https://127.0.0.1/reel/ABC123/",
            "https://192.168.1.25/reel/ABC123/",
            "https://evil.example/reel/ABC123/",
        )
        for value in bad_values:
            with self.subTest(value=value):
                detector = Mock()
                detector.detect.return_value = SimpleNamespace(
                    status=DetectionStatus.DETECTED,
                    url=value,
                    message="detected",
                )
                _database, controller, _launcher, _plan = self._controller(
                    Platform.INSTAGRAM, detector=detector
                )
                with self.assertRaises(ReviewStateError):
                    controller.detect_candidate()
                with self.assertRaises(ReviewStateError):
                    controller.edit_candidate(value)

    def test_stale_job_or_wrong_account_cannot_confirm(self) -> None:
        database, controller, _launcher, plan = self._controller(Platform.INSTAGRAM)
        controller.edit_candidate(FEED_URLS[Platform.INSTAGRAM])

        for job_id, account_id in (
            ("stale-job", "creator"),
            (plan.jobs[0].id, "other-account"),
        ):
            with self.subTest(job_id=job_id, account_id=account_id):
                with self.assertRaises(ReviewStateError):
                    controller.confirm_candidate(
                        job_id=job_id, account_id=account_id
                    )
        self.assertIsNone(database.get_job(plan.jobs[0].id).confirmed_canonical_url)

    def test_duplicate_is_idempotent_and_does_not_consume_ordinal(self) -> None:
        database, controller, _launcher, plan = self._controller(Platform.INSTAGRAM)
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        self.assertTrue(controller.save_confirmed_candidate())
        self.assertFalse(controller.save_confirmed_candidate())
        controller.edit_candidate(FEED_URLS[Platform.INSTAGRAM])
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        self.assertTrue(controller.save_confirmed_candidate())

        saved = database.saved_videos_for_run(plan.id)
        self.assertEqual([row["ordinal"] for row in saved], [1, 2])

    def test_cap_boundaries_two_three_and_five(self) -> None:
        for cap in (2, 3, 5):
            with self.subTest(cap=cap):
                database, controller, _launcher, plan = self._controller(
                    Platform.INSTAGRAM, cap=cap
                )
                values = [URLS[Platform.INSTAGRAM]] + [
                    f"https://www.instagram.com/reel/FEED{index}"
                    for index in range(1, cap + 1)
                ]
                for value in values[:cap]:
                    controller.edit_candidate(value)
                    controller.confirm_candidate(
                        job_id=plan.jobs[0].id, account_id="creator"
                    )
                    self.assertTrue(controller.save_confirmed_candidate())
                controller.edit_candidate(values[cap])
                controller.confirm_candidate(
                    job_id=plan.jobs[0].id, account_id="creator"
                )
                with self.assertRaisesRegex(ReviewStateError, "cap"):
                    controller.save_confirmed_candidate()
                self.assertEqual(len(database.saved_videos_for_run(plan.id)), cap)

    def test_rollback_does_not_leave_ordinal_gap(self) -> None:
        database, controller, _launcher, plan = self._controller(Platform.INSTAGRAM)
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        controller.save_confirmed_candidate()
        original_execute = database._insert_saved_video
        calls = 0

        def fail_once(*args: object, **kwargs: object) -> None:
            nonlocal calls
            calls += 1
            if calls == 1:
                raise sqlite3.OperationalError("injected rollback")
            original_execute(*args, **kwargs)

        database._insert_saved_video = fail_once
        controller.edit_candidate(FEED_URLS[Platform.INSTAGRAM])
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        with self.assertRaisesRegex(sqlite3.OperationalError, "rollback"):
            controller.save_confirmed_candidate()
        self.assertTrue(controller.save_confirmed_candidate())
        self.assertEqual(
            [row["ordinal"] for row in database.saved_videos_for_run(plan.id)],
            [1, 2],
        )

    def test_youtube_rejects_non_seed_before_confirmation_persistence(self) -> None:
        database, controller, _launcher, plan = self._controller(Platform.YOUTUBE)
        controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )
        original_confirmation = database.get_job(
            plan.jobs[0].id
        ).confirmed_canonical_url
        with self.assertRaisesRegex(ReviewStateError, "seed only"):
            controller.edit_candidate("https://youtu.be/another_video")
        candidate = controller.current_candidate
        self.assertTrue(candidate.confirmed)
        self.assertEqual(candidate.job_id, plan.jobs[0].id)
        self.assertEqual(candidate.account_id, "creator")
        self.assertEqual(
            database.get_job(plan.jobs[0].id).confirmed_canonical_url,
            original_confirmation,
        )
        self.assertEqual(database.saved_videos_for_run(plan.id), ())

    def test_feed_save_before_seed_is_recoverable_and_writes_nothing(self) -> None:
        database, controller, _launcher, plan = self._controller(
            Platform.INSTAGRAM
        )
        controller.edit_candidate(FEED_URLS[Platform.INSTAGRAM])
        controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )

        with self.assertRaisesRegex(ReviewStateError, "seed.*first"):
            controller.save_confirmed_candidate()

        self.assertEqual(database.saved_videos_for_run(plan.id), ())
        controller.edit_candidate(URLS[Platform.INSTAGRAM])
        controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )
        self.assertTrue(controller.save_confirmed_candidate())
        self.assertEqual(
            database.saved_videos_for_run(plan.id)[0]["ordinal"], 1
        )

    def test_database_has_no_unconfirmed_seed_save_bypass(self) -> None:
        database, _controller, _launcher, _plan = self._controller(
            Platform.INSTAGRAM
        )

        self.assertFalse(hasattr(database, "save_confirmed_seed"))

    def test_storage_rejects_urls_not_matching_persisted_confirmation(
        self,
    ) -> None:
        database, _controller, _launcher, plan = self._controller(
            Platform.INSTAGRAM
        )

        with self.assertRaisesRegex(ValueError, "confirmed"):
            database.save_confirmed_video(
                plan.jobs[0].id,
                original_url=plan.jobs[0].source_url,
                canonical_url=plan.jobs[0].canonical_url,
                source="seed",
                note=None,
                maximum=3,
            )

        self.assertEqual(database.saved_videos_for_run(plan.id), ())

    def test_resume_opens_latest_saved_direct_url_without_changing_seed(self) -> None:
        database, controller, launcher, plan = self._controller(Platform.TIKTOK)
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        controller.save_confirmed_candidate()
        controller.edit_candidate(FEED_URLS[Platform.TIKTOK])
        controller.confirm_candidate(job_id=plan.jobs[0].id, account_id="creator")
        controller.save_confirmed_candidate()
        self.assertTrue(controller.pause())

        resumed = controller.resume(plan.id)

        self.assertEqual(resumed.canonical_url, URLS[Platform.TIKTOK])
        self.assertEqual(launcher.launches[-1], ("creator", FEED_URLS[Platform.TIKTOK]))
        self.assertEqual(database.list_jobs(plan.id)[0].position, 0)

    def test_resume_candidate_matches_launched_save_not_unsaved_confirmation(
        self,
    ) -> None:
        database, controller, launcher, plan = self._controller(Platform.TIKTOK)
        controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )
        controller.save_confirmed_candidate()
        controller.edit_candidate(FEED_URLS[Platform.TIKTOK])
        controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )
        self.assertTrue(controller.pause())

        controller.resume(plan.id)

        self.assertEqual(
            launcher.launches[-1],
            ("creator", URLS[Platform.TIKTOK]),
        )
        self.assertEqual(
            controller.current_candidate.canonical_url,
            URLS[Platform.TIKTOK],
        )
        self.assertNotEqual(
            controller.current_candidate.canonical_url,
            database.get_job(plan.jobs[0].id).confirmed_canonical_url,
        )

    def test_tk_confirm_uses_entry_text_instead_of_stale_candidate(self) -> None:
        database, controller, _launcher, plan = self._controller(
            Platform.INSTAGRAM
        )
        controller.edit_candidate(FEED_URLS[Platform.INSTAGRAM])
        replacement = "https://www.instagram.com/reel/REPLACED789/"
        entry = _Entry(replacement)
        view = TkReviewView(controller, plan.id, tk_module=SimpleNamespace())
        view.status = Mock()
        view.candidate = entry

        view._confirm_candidate()

        confirmed = database.get_job(plan.jobs[0].id)
        self.assertEqual(
            confirmed.confirmed_canonical_url,
            "https://www.instagram.com/reel/REPLACED789",
        )
        self.assertEqual(
            controller.current_candidate.canonical_url,
            "https://www.instagram.com/reel/REPLACED789",
        )

    def test_detection_and_refresh_populate_tk_entry(self) -> None:
        detector = Mock()
        detector.detect.return_value = SimpleNamespace(
            status=DetectionStatus.DETECTED,
            url=FEED_URLS[Platform.INSTAGRAM],
            message="detected",
        )
        _database, controller, _launcher, plan = self._controller(
            Platform.INSTAGRAM,
            detector=detector,
        )
        entry = _Entry("")
        view = TkReviewView(controller, plan.id, tk_module=SimpleNamespace())
        view.status = Mock()
        view.candidate = entry

        view._detect()

        self.assertEqual(
            entry.get(),
            "https://www.instagram.com/reel/FEED456",
        )

    def test_url_capture_never_invokes_platform_automation(self) -> None:
        detector = Mock()
        detector.detect.return_value = SimpleNamespace(
            status=DetectionStatus.DETECTED,
            url=FEED_URLS[Platform.INSTAGRAM],
            message="detected",
        )
        _database, controller, launcher, plan = self._controller(
            Platform.INSTAGRAM,
            detector=detector,
        )
        launch_count = len(launcher.launches)

        controller.detect_candidate()
        controller.edit_candidate(URLS[Platform.INSTAGRAM])
        controller.confirm_candidate(
            job_id=plan.jobs[0].id,
            account_id="creator",
        )
        controller.save_confirmed_candidate()

        detector.detect.assert_called_once_with()
        self.assertEqual(len(launcher.launches), launch_count)


class StorageMigrationTests(unittest.TestCase):
    def test_v1_database_reaches_v6_in_one_open(self) -> None:
        self._assert_legacy_database_reaches_v6(1)

    def test_v2_database_reaches_v6_in_one_open(self) -> None:
        self._assert_legacy_database_reaches_v6(2)

    def _assert_legacy_database_reaches_v6(self, version: int) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state.sqlite3"
            _create_legacy_database(path, version)

            database = Database(path, clock=fixed_clock)
            self.addCleanup(database.close)

            self.assertEqual(database.schema_version, 6)
            job_columns = {
                str(row["name"])
                for row in database.connection.execute(
                    "PRAGMA table_info(jobs)"
                ).fetchall()
            }
            saved_columns = {
                str(row["name"])
                for row in database.connection.execute(
                    "PRAGMA table_info(saved_videos)"
                ).fetchall()
            }
            self.assertIn("confirmed_canonical_url", job_columns)
            self.assertIn("ordinal", saved_columns)
            self.assertEqual(database.get_job("legacy-job").state, JobState.PENDING)
            self.assertEqual(
                database.connection.execute(
                    "SELECT ordinal FROM saved_videos WHERE id = 'legacy-save'"
                ).fetchone()["ordinal"],
                1,
            )

    def test_v3_saved_videos_migrate_to_job_scoped_uniqueness_and_ordinals(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state.sqlite3"
            connection = sqlite3.connect(path)
            connection.executescript(
                """
                PRAGMA foreign_keys = ON;
                CREATE TABLE accounts (
                    id TEXT PRIMARY KEY,
                    platform TEXT NOT NULL,
                    profile_ref TEXT NOT NULL UNIQUE,
                    enabled INTEGER NOT NULL,
                    onboarded INTEGER NOT NULL,
                    auth_state TEXT NOT NULL,
                    label TEXT,
                    visible_identity TEXT,
                    onboarded_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE runs (
                    id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    targets_json TEXT NOT NULL,
                    state TEXT NOT NULL,
                    updated_at TEXT
                );
                CREATE TABLE jobs (
                    id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
                    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
                    platform TEXT NOT NULL,
                    source_url TEXT NOT NULL,
                    canonical_url TEXT NOT NULL,
                    position INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    state TEXT NOT NULL,
                    completed_at TEXT,
                    skip_reason TEXT,
                    interrupted INTEGER NOT NULL,
                    error TEXT,
                    UNIQUE (run_id, platform, account_id),
                    UNIQUE (run_id, platform, position)
                );
                CREATE TABLE saved_videos (
                    id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
                    platform TEXT NOT NULL,
                    original_url TEXT NOT NULL,
                    canonical_url TEXT NOT NULL,
                    run_id TEXT REFERENCES runs(id) ON DELETE RESTRICT,
                    job_id TEXT REFERENCES jobs(id) ON DELETE RESTRICT,
                    origin TEXT NOT NULL,
                    source TEXT NOT NULL,
                    note TEXT,
                    created_at TEXT NOT NULL,
                    UNIQUE (account_id, canonical_url)
                );
                CREATE TABLE api_actions (
                    id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
                    platform TEXT NOT NULL,
                    action_key TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    UNIQUE (account_id, action_key)
                );
                INSERT INTO accounts VALUES (
                    'creator', 'instagram', 'profile', 1, 1, 'ready',
                    NULL, '@creator', NULL, 'now', 'now'
                );
                INSERT INTO runs VALUES ('run-1', 'now', '[]', 'active', 'now');
                INSERT INTO runs VALUES ('run-2', 'now', '[]', 'active', 'now');
                INSERT INTO jobs VALUES (
                    'job-1', 'run-1', 'creator', 'instagram', 'source', 'canonical',
                    0, 'now', 'in_review', NULL, NULL, 0, NULL
                );
                INSERT INTO jobs VALUES (
                    'job-2', 'run-2', 'creator', 'instagram', 'source', 'canonical',
                    0, 'now', 'in_review', NULL, NULL, 0, NULL
                );
                INSERT INTO saved_videos VALUES (
                    'saved-1', 'creator', 'instagram', 'source', 'canonical',
                    'run-1', 'job-1', 'seed', 'seed_confirmed', NULL, 'now'
                );
                PRAGMA user_version = 3;
                """
            )
            connection.close()

            database = Database(path, clock=fixed_clock)
            self.addCleanup(database.close)

            self.assertEqual(database.schema_version, 6)
            self.assertEqual(
                database.saved_videos_for_run("run-1")[0]["ordinal"], 1
            )
            database.confirm_current_url(
                "job-2",
                original_url="source",
                canonical_url="canonical",
                source="seed",
            )
            self.assertTrue(
                database.save_confirmed_video(
                    "job-2",
                    original_url="source",
                    canonical_url="canonical",
                    source="seed",
                    note=None,
                    maximum=3,
                )
            )


def _create_legacy_database(path: Path, version: int) -> None:
    account_columns = (
        "label TEXT, visible_identity TEXT, onboarded_at TEXT,"
        if version >= 2
        else ""
    )
    connection = sqlite3.connect(path)
    connection.executescript(
        f"""
        PRAGMA foreign_keys = ON;
        CREATE TABLE accounts (
            id TEXT PRIMARY KEY,
            platform TEXT NOT NULL,
            profile_ref TEXT NOT NULL UNIQUE,
            enabled INTEGER NOT NULL,
            onboarded INTEGER NOT NULL,
            auth_state TEXT NOT NULL,
            {account_columns}
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE runs (
            id TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            targets_json TEXT NOT NULL
        );
        CREATE TABLE jobs (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
            account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
            platform TEXT NOT NULL,
            source_url TEXT NOT NULL,
            canonical_url TEXT NOT NULL,
            position INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE (run_id, platform, account_id),
            UNIQUE (run_id, platform, position)
        );
        CREATE TABLE saved_videos (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
            platform TEXT NOT NULL,
            original_url TEXT NOT NULL,
            canonical_url TEXT NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE (account_id, canonical_url)
        );
        CREATE TABLE api_actions (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
            platform TEXT NOT NULL,
            action_key TEXT NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE (account_id, action_key)
        );
        INSERT INTO accounts (
            id, platform, profile_ref, enabled, onboarded, auth_state,
            created_at, updated_at
        ) VALUES (
            'legacy-account', 'instagram', 'legacy-profile', 1, 1, 'ready',
            'now', 'now'
        );
        INSERT INTO runs VALUES ('legacy-run', 'now', '[]');
        INSERT INTO jobs VALUES (
            'legacy-job', 'legacy-run', 'legacy-account', 'instagram',
            'https://www.instagram.com/reel/SEED123/',
            'https://www.instagram.com/reel/SEED123', 0, 'now'
        );
        INSERT INTO saved_videos VALUES (
            'legacy-save', 'legacy-account', 'instagram',
            'https://www.instagram.com/reel/SEED123/',
            'https://www.instagram.com/reel/SEED123', 'now'
        );
        PRAGMA user_version = {version};
        """
    )
    connection.close()


class _OneRandom:
    def randint(self, minimum: int, maximum: int) -> int:
        return 1

    def sample(self, population: list[str], count: int) -> list[str]:
        return population[:count]


class _Entry:
    def __init__(self, value: str) -> None:
        self.value = value

    def get(self) -> str:
        return self.value

    def delete(self, _start: int, _end: object) -> None:
        self.value = ""

    def insert(self, _index: int, value: str) -> None:
        self.value = value


if __name__ == "__main__":
    unittest.main()
