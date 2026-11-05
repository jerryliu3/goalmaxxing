from __future__ import annotations

import tempfile
import unittest
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock

from social_video_research_controller.config import load_config
from social_video_research_controller.browser import BrowserSession
from social_video_research_controller.models import (
    Account,
    JobState,
    Platform,
    RunState,
)
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.review import (
    ApplicationBusyError,
    ApplicationLock,
    ClipboardError,
    ReviewController,
)
from social_video_research_controller.storage import Database


YOUTUBE_URL = "https://www.youtube.com/watch?v=abc_123"


def fixed_clock() -> datetime:
    return datetime(2026, 9, 20, 20, 0, tzinfo=timezone.utc)


@dataclass
class FakeSession:
    account_id: str
    closed: bool = False

    def close(self, *, manual_closure_confirmed: bool = False) -> bool:
        if manual_closure_confirmed:
            self.closed = True
        return self.closed


class FakeLauncher:
    def __init__(self) -> None:
        self.launches: list[tuple[str, str]] = []
        self.sessions: list[FakeSession] = []
        self.failure: BaseException | None = None

    def launch(self, account: Account, *, url: str) -> FakeSession:
        if self.failure is not None:
            raise self.failure
        self.launches.append((account.id, url))
        session = FakeSession(account.id)
        self.sessions.append(session)
        return session


class ReviewControllerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.database = Database(self.root / "state.sqlite3", clock=fixed_clock)
        self.addCleanup(self.database.close)
        self.launcher = FakeLauncher()
        self.clipboard = Mock()
        self.closure_answers: list[bool] = []
        self.accounts = tuple(
            Account(
                f"account-{index}",
                Platform.YOUTUBE,
                f"chrome-profiles/youtube/account-{index}",
                visible_identity=f"@account-{index}",
            )
            for index in range(7)
        )
        self.database.synchronize_accounts(self.accounts)
        self.plan = RunPlanner(
            self.database,
            load_config(
                {"selection": {"minimum": 7, "maximum": 7}},
                self.root,
            ),
            random_source=_StableRandom(),
        ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
        self.controller = ReviewController(
            self.database,
            self.launcher,
            clipboard=self.clipboard,
            confirm_closed=lambda _session: self.closure_answers.pop(0),
        )

    def _open_verified(self) -> None:
        job = self.controller.open_next(self.plan.id)
        self.assertIsNotNone(job)
        self.controller.confirm_identity(f"@{job.account_id}")

    def test_five_reviews_then_pause_and_resume_sixth_in_saved_order(self) -> None:
        original_order = [job.account_id for job in self.plan.jobs]
        for _ in range(5):
            self._open_verified()
            self.closure_answers.append(True)
            self.controller.next()
        self._open_verified()
        self.closure_answers.append(True)
        self.controller.pause()

        self.assertEqual(self.database.run_state(self.plan.id), RunState.PAUSED)
        resumed = self.controller.resume(self.plan.id)
        self.assertEqual(resumed.account_id, original_order[5])
        self.assertEqual(
            [job.account_id for job in self.database.list_jobs(self.plan.id)],
            original_order,
        )

    def test_pause_refusal_keeps_session_until_later_pause_confirms(self) -> None:
        self._open_verified()
        self.closure_answers.extend((False, True))

        self.assertFalse(self.controller.pause())
        self.assertEqual(
            self.database.get_job(self.plan.jobs[0].id).state,
            JobState.PAUSED,
        )
        self.assertIsNotNone(self.controller.current_session)
        self.assertTrue(self.controller.pause())
        self.assertIsNone(self.controller.current_session)

    def test_each_platform_launches_its_own_confirmed_seed_url(self) -> None:
        root = self.root
        database = self.database
        database.synchronize_accounts(
            (
                Account("yt", Platform.YOUTUBE, "p/yt", visible_identity="@yt"),
                Account("ig", Platform.INSTAGRAM, "p/ig", visible_identity="@ig"),
                Account("tt", Platform.TIKTOK, "p/tt", visible_identity="@tt"),
            )
        )
        plan = RunPlanner(
            database,
            load_config({"selection": {"minimum": 1, "maximum": 1}}, root),
            random_source=_StableRandom(),
        ).create_run(
            {
                Platform.YOUTUBE: YOUTUBE_URL,
                Platform.INSTAGRAM: "https://www.instagram.com/reel/ABC123/",
                Platform.TIKTOK: "https://www.tiktok.com/@creator/video/1234567890",
            }
        )
        controller = ReviewController(
            database,
            self.launcher,
            clipboard=self.clipboard,
            confirm_closed=lambda _session: True,
        )

        for expected in plan.jobs:
            opened = controller.open_next(plan.id)
            self.assertEqual(opened.id, expected.id)
            controller.confirm_identity(database.get_account(opened.account_id).visible_identity)
            controller.next()

        self.assertEqual(
            self.launcher.launches,
            [(job.account_id, job.canonical_url) for job in plan.jobs],
        )

    def test_double_next_and_next_while_opening_are_idempotent(self) -> None:
        opening = self.controller.open_next(self.plan.id)
        self.assertFalse(self.controller.next())
        self.controller.confirm_identity(f"@{opening.account_id}")
        self.closure_answers.append(True)
        self.assertTrue(self.controller.next())
        self.assertFalse(self.controller.next())
        jobs = self.database.list_jobs(self.plan.id)
        self.assertEqual(
            sum(job.state == JobState.REVIEW_COMPLETED for job in jobs), 1
        )

    def test_cancel_wrong_identity_reauth_and_launch_failure_never_complete(self) -> None:
        job = self.controller.open_next(self.plan.id)
        self.closure_answers.append(True)
        self.controller.cancel_review()
        self.assertEqual(self.database.get_job(job.id).state, JobState.PENDING)

        job = self.controller.open_next(self.plan.id)
        wrong_session = self.launcher.sessions[-1]
        self.closure_answers.append(True)
        self.controller.confirm_identity("@wrong")
        self.assertEqual(self.database.get_job(job.id).state, JobState.WRONG_ACCOUNT)
        self.assertFalse(self.controller.next())
        self.assertTrue(wrong_session.closed)
        self.closure_answers.append(True)
        self.controller.cancel_review()

        self.database.reset_job(job.id)
        job = self.controller.open_next(self.plan.id)
        reauth_session = self.launcher.sessions[-1]
        self.closure_answers.append(True)
        self.controller.confirm_identity("")
        self.assertEqual(self.database.get_job(job.id).state, JobState.REAUTH_REQUIRED)
        self.assertTrue(reauth_session.closed)

        self.assertNotEqual(self.controller.current_job.id, job.id)
        self.assertEqual(
            self.database.get_job(job.id).state, JobState.REAUTH_REQUIRED
        )
        self.assertEqual(
            self.controller.summary(self.plan.id).reauth_required, 1
        )
        self.closure_answers.append(True)
        self.controller.cancel_review()
        self.database.reset_job(job.id)
        retried = self.controller.open_next(self.plan.id)
        self.assertEqual(retried.id, job.id)
        self.assertEqual(self.database.get_job(job.id).state, JobState.OPENING)
        self.closure_answers.append(True)
        self.controller.cancel_review()
        self.launcher.failure = OSError("boom")
        failed = self.controller.open_next(self.plan.id)
        self.assertEqual(failed.state, JobState.FAILED)
        self.assertEqual(failed.error, "OSError: browser launch failed")
        self.assertEqual(self.database.get_job(job.id).state, JobState.FAILED)
        self.assertEqual(
            sum(
                item.state == JobState.REVIEW_COMPLETED
                for item in self.database.list_jobs(self.plan.id)
            ),
            0,
        )

    def test_blocked_identity_and_cancel_refusal_offer_closure_retry(self) -> None:
        job = self.controller.open_next(self.plan.id)
        self.closure_answers.extend((False, True))
        self.controller.confirm_identity("@wrong")
        self.assertIsNotNone(self.controller.current_session)
        self.assertFalse(self.launcher.sessions[-1].closed)
        self.assertTrue(self.controller.retry_close())
        self.assertIsNotNone(self.controller.current_session)
        self.assertNotEqual(self.controller.current_job.id, job.id)
        self.closure_answers.append(True)
        self.assertTrue(self.controller.cancel_review())

        self.database.reset_job(job.id)
        self.controller.open_next(self.plan.id)
        self.closure_answers.extend((False, True))
        self.assertFalse(self.controller.cancel_review())
        self.assertIsNotNone(self.controller.current_session)
        self.assertTrue(self.controller.retry_close())

    def test_skip_reason_save_seed_and_clipboard_are_exact(self) -> None:
        self._open_verified()
        job = self.database.list_jobs(self.plan.id)[0]
        self.controller.confirm_candidate(
            job_id=job.id,
            account_id=job.account_id,
        )
        self.assertTrue(self.controller.save_video(note="useful"))
        saved = self.database.saved_videos_for_run(self.plan.id)
        self.assertEqual(len(saved), 1)
        self.assertEqual(saved[0]["origin"], "seed")
        self.assertEqual(saved[0]["source"], "seed_confirmed")
        self.assertEqual(saved[0]["canonical_url"], YOUTUBE_URL)

        self.controller.copy_comment(" exact approved text ")
        self.clipboard.copy.assert_called_once_with(" exact approved text ")
        self.clipboard.copy.side_effect = RuntimeError("clipboard unavailable")
        with self.assertRaises(ClipboardError):
            self.controller.copy_comment("second")

        self.closure_answers.append(True)
        self.assertTrue(self.controller.skip("not relevant"))
        skipped = self.database.list_jobs(self.plan.id)[0]
        self.assertEqual(skipped.state, JobState.SKIPPED)
        self.assertEqual(skipped.skip_reason, "not relevant")

    def test_safe_closure_refusal_blocks_advance_and_preserves_ownership(self) -> None:
        self._open_verified()
        self.closure_answers.extend((False, True))
        self.assertFalse(self.controller.next())
        self.assertFalse(self.launcher.sessions[0].closed)
        self.assertEqual(len(self.launcher.launches), 1)
        self.assertEqual(
            self.database.list_jobs(self.plan.id)[0].state,
            JobState.REVIEW_COMPLETED,
        )
        self.assertTrue(self.controller.next())
        self.assertTrue(self.launcher.sessions[0].closed)
        self.assertEqual(len(self.launcher.launches), 2)

    def test_summary_and_crash_reconciliation(self) -> None:
        first = self.controller.open_next(self.plan.id)
        self.controller.reconcile_interrupted(self.plan.id)
        reconciled = self.database.get_job(first.id)
        self.assertEqual(reconciled.state, JobState.PENDING)
        self.assertTrue(reconciled.interrupted)
        summary = self.controller.summary(self.plan.id)
        self.assertEqual(summary.selected, 7)
        self.assertEqual(summary.pending, 7)
        self.assertEqual(summary.reviewed, 0)

    def test_summary_counts_all_non_happy_states(self) -> None:
        jobs = self.database.list_jobs(self.plan.id)
        self.database.transition_job(
            jobs[0].id, (JobState.PENDING,), JobState.SKIPPED
        )
        self.database.transition_job(
            jobs[1].id, (JobState.PENDING,), JobState.REAUTH_REQUIRED
        )
        self.database.transition_job(
            jobs[2].id, (JobState.PENDING,), JobState.WRONG_ACCOUNT
        )
        self.database.transition_job(
            jobs[3].id, (JobState.PENDING,), JobState.FAILED
        )

        summary = self.controller.summary(self.plan.id)

        self.assertEqual(summary.skipped, 1)
        self.assertEqual(summary.reauth_required, 1)
        self.assertEqual(summary.wrong_account, 1)
        self.assertEqual(summary.failed, 1)
        self.assertEqual(summary.pending, 3)

    def test_transition_preserves_metadata_not_explicitly_changed(self) -> None:
        job = self.plan.jobs[0]
        self.database.transition_job(
            job.id,
            (JobState.PENDING,),
            JobState.FAILED,
            skip_reason="keep-reason",
            error="keep-error",
            interrupted=True,
        )

        self.database.transition_job(
            job.id, (JobState.FAILED,), JobState.PENDING
        )

        transitioned = self.database.get_job(job.id)
        self.assertEqual(transitioned.skip_reason, "keep-reason")
        self.assertEqual(transitioned.error, "keep-error")
        self.assertTrue(transitioned.interrupted)

    def test_no_engagement_side_effect_surface_exists(self) -> None:
        forbidden = ("like", "follow", "subscribe", "submit_comment")
        for name in forbidden:
            self.assertFalse(hasattr(self.controller, name))


class ApplicationLockTests(unittest.TestCase):
    def test_only_one_controller_process_lock_can_be_owned(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "controller.lock"
            first = ApplicationLock.acquire(path)
            self.addCleanup(first.release)
            with self.assertRaises(ApplicationBusyError):
                ApplicationLock.acquire(path)
            first.release()
            second = ApplicationLock.acquire(path)
            second.release()


class DurableBrowserSessionContractTests(unittest.TestCase):
    def test_unconfirmed_terminal_actions_preserve_ownership_marker(self) -> None:
        for action in (
            "next",
            "pause",
            "wrong_identity",
            "reauth",
            "cancel",
        ):
            with self.subTest(action=action), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                database = Database(root / "state.sqlite3", clock=fixed_clock)
                self.addCleanup(database.close)
                account = Account(
                    "creator",
                    Platform.YOUTUBE,
                    "chrome-profiles/youtube/creator",
                    visible_identity="@creator",
                )
                database.synchronize_accounts((account,))
                plan = RunPlanner(
                    database,
                    load_config(
                        {"selection": {"minimum": 1, "maximum": 1}},
                        root,
                    ),
                    random_source=_StableRandom(),
                ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
                marker = root / "ownership-marker"
                marker.write_text("owned", encoding="utf-8")
                lock = _FakeProfileLock()
                session = BrowserSession(
                    account.id,
                    account.platform,
                    root,
                    Mock(pid=1),
                    lock,
                    marker,
                )
                launcher = Mock()
                launcher.launch.return_value = session
                controller = ReviewController(
                    database,
                    launcher,
                    clipboard=Mock(),
                    confirm_closed=lambda _session: False,
                )
                controller.open_next(plan.id)
                if action == "wrong_identity":
                    controller.confirm_identity("@wrong")
                elif action == "reauth":
                    controller.confirm_identity("")
                elif action == "cancel":
                    controller.cancel_review()
                else:
                    controller.confirm_identity("@creator")
                    getattr(controller, action)()

                self.assertTrue(marker.exists())
                self.assertTrue(lock.owned)
                self.assertIs(controller.current_session, session)


class _FakeProfileLock:
    def __init__(self) -> None:
        self.owned = True

    def release(self) -> None:
        self.owned = False


class _StableRandom:
    def randint(self, minimum: int, maximum: int) -> int:
        return maximum

    def sample(self, population: list[str], count: int) -> list[str]:
        return population[:count]


if __name__ == "__main__":
    unittest.main()
