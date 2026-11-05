from __future__ import annotations

import random
import sqlite3
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

from social_video_research_controller.analysis import analyze_video
from social_video_research_controller.config import load_config
from social_video_research_controller.models import Account, AuthState, Platform
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.storage import Database


YOUTUBE_URL = "https://www.youtube.com/watch?v=abc_123"


def fixed_clock() -> datetime:
    return datetime(2026, 9, 20, 16, 0, tzinfo=timezone.utc)


class UpperBoundRandom:
    def __init__(self) -> None:
        self.bounds: list[tuple[int, int]] = []

    def randint(self, minimum: int, maximum: int) -> int:
        self.bounds.append((minimum, maximum))
        return maximum

    def sample(self, population: list[str], count: int) -> list[str]:
        return population[:count]


class AnalysisPlaceholderTests(unittest.TestCase):
    def test_error_copy_does_not_refer_to_stale_m1_milestone(self) -> None:
        account = Account(
            id="creator",
            platform=Platform.YOUTUBE,
            profile_ref="chrome-profiles/youtube/creator",
        )

        with self.assertRaises(NotImplementedError) as raised:
            analyze_video({}, account)

        self.assertNotIn("M1", str(raised.exception))


class PlanningAndStorageTests(unittest.TestCase):
    def test_selection_sizes_for_zero_one_six_ten_and_fifty_accounts(self) -> None:
        expected = {0: 0, 1: 1, 6: 6, 10: 10}
        for account_count in (0, 1, 6, 10, 50):
            with self.subTest(account_count=account_count):
                with tempfile.TemporaryDirectory() as directory:
                    root = Path(directory)
                    database = Database(root / "state.sqlite3", clock=fixed_clock)
                    self.addCleanup(database.close)
                    for index in range(account_count):
                        database.add_account(
                            Account(
                                id=f"youtube-{index}",
                                platform=Platform.YOUTUBE,
                                profile_ref=f"profiles/youtube-{index}",
                            )
                        )
                    planner = RunPlanner(
                        database,
                        load_config({}, root),
                        random_source=random.Random(42),
                    )

                    plan = planner.create_run({Platform.YOUTUBE: YOUTUBE_URL})

                    if account_count == 50:
                        self.assertGreaterEqual(len(plan.jobs), 10)
                        self.assertLessEqual(len(plan.jobs), 20)
                    else:
                        self.assertEqual(len(plan.jobs), expected[account_count])
                    self.assertEqual(
                        plan.targets[0].eligible_count,
                        account_count,
                    )
                    self.assertEqual(
                        plan.targets[0].selected_count,
                        len(plan.jobs),
                    )

    def test_selection_excludes_ineligible_accounts_and_has_no_duplicates(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3", clock=fixed_clock)
            self.addCleanup(database.close)
            accounts = (
                Account("ready", Platform.YOUTUBE, "profiles/ready"),
                Account(
                    "disabled",
                    Platform.YOUTUBE,
                    "profiles/disabled",
                    enabled=False,
                ),
                Account(
                    "reauth",
                    Platform.YOUTUBE,
                    "profiles/reauth",
                    auth_state=AuthState.REAUTHENTICATION_REQUIRED,
                ),
                Account(
                    "busy",
                    Platform.YOUTUBE,
                    "profiles/busy",
                    auth_state=AuthState.BUSY,
                ),
                Account(
                    "disabled-state",
                    Platform.YOUTUBE,
                    "profiles/disabled-state",
                    auth_state=AuthState.DISABLED,
                ),
                Account(
                    "unknown",
                    Platform.YOUTUBE,
                    "profiles/unknown",
                    auth_state=AuthState.UNKNOWN,
                ),
                Account(
                    "not-onboarded",
                    Platform.YOUTUBE,
                    "profiles/not-onboarded",
                    onboarded=False,
                ),
            )
            for account in accounts:
                database.add_account(account)
            planner = RunPlanner(
                database,
                load_config({}, root),
                random_source=random.Random(7),
            )

            plan = planner.create_run({Platform.YOUTUBE: YOUTUBE_URL})

            self.assertEqual([job.account_id for job in plan.jobs], ["ready"])
            self.assertEqual(len({job.account_id for job in plan.jobs}), len(plan.jobs))

    def test_custom_selection_bounds_are_used_inclusively(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3", clock=fixed_clock)
            self.addCleanup(database.close)
            for index in range(8):
                database.add_account(
                    Account(
                        f"account-{index}",
                        Platform.YOUTUBE,
                        f"profiles/account-{index}",
                    )
                )
            random_source = UpperBoundRandom()
            planner = RunPlanner(
                database,
                load_config(
                    {"selection": {"minimum": 2, "maximum": 4}},
                    root,
                ),
                random_source=random_source,
            )

            plan = planner.create_run({Platform.YOUTUBE: YOUTUBE_URL})

        self.assertEqual(random_source.bounds, [(2, 4)])
        self.assertEqual(plan.targets[0].desired_count, 4)
        self.assertEqual(len(plan.jobs), 4)

    def test_normal_planning_never_invokes_analysis_placeholder(self) -> None:
        self.assertTrue(callable(analyze_video))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3", clock=fixed_clock)
            self.addCleanup(database.close)
            database.add_account(
                Account("ready", Platform.YOUTUBE, "profiles/ready")
            )
            planner = RunPlanner(database, load_config({}, root))

            with mock.patch(
                "social_video_research_controller.analysis.analyze_video",
                side_effect=AssertionError("analysis must not run"),
            ) as analysis:
                planner.create_run({Platform.YOUTUBE: YOUTUBE_URL})

        analysis.assert_not_called()

    def test_registry_sync_preserves_historical_accounts_and_jobs(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3", clock=fixed_clock)
            self.addCleanup(database.close)
            database.synchronize_accounts(
                (Account("historical", Platform.YOUTUBE, "profiles/historical"),)
            )
            planner = RunPlanner(database, load_config({}, root))
            created = planner.create_run({Platform.YOUTUBE: YOUTUBE_URL})

            database.synchronize_accounts(())

            account = database.connection.execute(
                "SELECT enabled FROM accounts WHERE id = 'historical'"
            ).fetchone()
            self.assertIsNotNone(account)
            self.assertEqual(account["enabled"], 0)
            self.assertEqual(database.eligible_accounts(Platform.YOUTUBE), ())
            self.assertEqual(planner.load_run(created.id).jobs, created.jobs)

    def test_saved_plan_is_stable_after_database_reopen_and_never_rerolls(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "state.sqlite3"
            database = Database(path, clock=fixed_clock)
            for index in range(50):
                database.add_account(
                    Account(
                        id=f"youtube-{index}",
                        platform=Platform.YOUTUBE,
                        profile_ref=f"profiles/youtube-{index}",
                    )
                )
            created = RunPlanner(
                database,
                load_config({}, root),
                random_source=random.Random(42),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            database.close()

            reopened = Database(path, clock=fixed_clock)
            self.addCleanup(reopened.close)
            loaded = RunPlanner(
                reopened,
                load_config({}, root),
                random_source=random.Random(999),
            ).load_run(created.id)

            self.assertEqual(
                [(job.account_id, job.position) for job in loaded.jobs],
                [(job.account_id, job.position) for job in created.jobs],
            )
            self.assertEqual(loaded.targets, created.targets)

    def test_run_accepts_at_most_one_url_per_platform(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3", clock=fixed_clock)
            self.addCleanup(database.close)
            planner = RunPlanner(database, load_config({}, root))

            with self.assertRaises(ValueError):
                planner.create_run(
                    [
                        (Platform.YOUTUBE, YOUTUBE_URL),
                        (Platform.YOUTUBE, "https://youtu.be/other"),
                    ]
                )

    def test_schema_constraints_and_transaction_rollback(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            database = Database(Path(directory) / "state.sqlite3", clock=fixed_clock)
            self.addCleanup(database.close)
            self.assertEqual(database.schema_version, 6)
            self.assertEqual(
                set(database.table_names()),
                {
                    "accounts",
                    "api_actions",
                    "jobs",
                    "runs",
                    "saved_videos",
                    "youtube_oauth",
                },
            )

            with self.assertRaises(sqlite3.IntegrityError):
                with database.transaction():
                    database.connection.execute(
                        """
                        INSERT INTO runs (id, created_at, targets_json)
                        VALUES ('rolled-back', '2026-09-20T20:00:00Z', '{}')
                        """
                    )
                    database.connection.execute(
                        """
                        INSERT INTO jobs (
                            id, run_id, account_id, platform, source_url,
                            canonical_url, position, created_at
                        ) VALUES (
                            'bad-job', 'rolled-back', 'missing-account', 'youtube',
                            ?, ?, 0, '2026-09-20T20:00:00Z'
                        )
                        """,
                        (YOUTUBE_URL, YOUTUBE_URL),
                    )

            row = database.connection.execute(
                "SELECT id FROM runs WHERE id = 'rolled-back'"
            ).fetchone()
            self.assertIsNone(row)

    def test_v5_api_actions_adds_observation_notes_in_one_open(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state.sqlite3"
            connection = sqlite3.connect(path)
            connection.executescript(
                """
                CREATE TABLE api_actions (
                    request_id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL,
                    platform TEXT NOT NULL,
                    action TEXT NOT NULL,
                    target TEXT NOT NULL,
                    text TEXT,
                    rating TEXT,
                    baseline_rating TEXT,
                    approval_at TEXT NOT NULL,
                    status TEXT NOT NULL,
                    remote_id TEXT,
                    result_rating TEXT,
                    error TEXT,
                    unknown INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                PRAGMA user_version = 5;
                """
            )
            connection.close()

            database = Database(path, clock=fixed_clock)
            self.addCleanup(database.close)
            columns = {
                str(row["name"])
                for row in database.connection.execute(
                    "PRAGMA table_info(api_actions)"
                )
            }

        self.assertEqual(database.schema_version, 6)
        self.assertIn("observation_notes", columns)


if __name__ == "__main__":
    unittest.main()
