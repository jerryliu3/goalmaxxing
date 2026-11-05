from __future__ import annotations

import gc
import json
import sqlite3
import stat
import tempfile
import unittest
import urllib.error
import warnings
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from social_video_research_controller.accounts import (
    AccountRegistry,
    ProfileClosureRecovery,
)
from social_video_research_controller.cli import build_parser, main
from social_video_research_controller.config import ConfigError, load_config
from social_video_research_controller.locks import ProfileLockManager
from social_video_research_controller.models import (
    Account,
    AuthState,
    JobState,
    Platform,
    ReviewJob,
)
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.review import (
    ApplicationLock,
    ReviewController,
    ReviewStateError,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.urls import (
    UrlValidationError,
    parse_video_url,
    resolve_redirect_once,
)
from social_video_research_controller.views import CliReviewView, TkReviewView
from social_video_research_controller.youtube import (
    COMMENT_SCOPES,
    ChannelIdentity,
    CredentialBundle,
    ReauthorizationRequired,
    YoutubeService,
)


YOUTUBE_URL = "https://www.youtube.com/watch?v=abc_123"


class FinalReplyBindingTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.database = Database(self.root / "state.sqlite3")
        self.addCleanup(self.database.close)
        self.database.add_account(
            Account(
                "creator",
                Platform.YOUTUBE,
                "chrome-profiles/youtube/creator",
                visible_identity="@creator",
            )
        )
        self.store = _CredentialStore()
        self.gateway = _YoutubeGateway()
        self.approval = _Approval([True, True])
        self.service = YoutubeService(
            self.database,
            oauth_flow=_OAuthFlow(),
            credential_store=self.store,
            gateway=self.gateway,
            approval_io=self.approval,
        )
        self.service.authorize(
            "creator", self.root / "client.json", capability="write"
        )

    def test_reply_approval_binds_verified_parent_to_exact_video(self) -> None:
        self.gateway.parent_video_id = "abc_123"

        result = self.service.reply(
            "creator",
            YOUTUBE_URL,
            "Ugkx_parent",
            "Exact reply",
            request_id="reply-bound",
        )

        self.assertEqual(result.remote_id, "reply-1")
        self.assertIn("verified-parent-video=abc_123", self.approval.payloads[-1])
        self.assertEqual(self.gateway.parent_lookups, ["Ugkx_parent"])

    def test_missing_or_mismatched_parent_refuses_before_approval_or_intent(self) -> None:
        for resolved in (None, "different_video"):
            with self.subTest(resolved=resolved):
                self.gateway.parent_video_id = resolved
                approvals_before = len(self.approval.payloads)
                with self.assertRaises(ValueError):
                    self.service.reply(
                        "creator",
                        YOUTUBE_URL,
                        "Ugkx_parent",
                        "Must not write",
                        request_id=f"rejected-{resolved}",
                    )
                self.assertEqual(len(self.approval.payloads), approvals_before)
                self.assertEqual(self.gateway.replies, [])
                self.assertEqual(self.database.api_actions(), ())


class CanonicalConfigTests(unittest.TestCase):
    def test_initialize_installs_canonical_config_for_later_default_commands(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "source.json"
            data = root / "data"
            source.write_text(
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

            self.assertEqual(
                main(
                    [
                        "initialize",
                        "--data-directory",
                        str(data),
                        "--config",
                        str(source),
                    ]
                ),
                0,
            )
            canonical = data / "config.json"
            self.assertTrue(canonical.is_file())
            self.assertEqual(stat.S_IMODE(canonical.stat().st_mode), 0o600)
            source.unlink()

            account_output: list[str] = []
            self.assertEqual(
                main(
                    ["accounts", "doctor", "--data-directory", str(data)],
                    output_fn=account_output.append,
                ),
                0,
            )
            self.assertTrue(any("creator:" in line for line in account_output))
            with patch(
                "social_video_research_controller.cli.CliReviewView.run",
                return_value=None,
            ):
                self.assertEqual(
                    main(
                        [
                            "run",
                            "--youtube",
                            YOUTUBE_URL,
                            "--cli",
                            "--data-directory",
                            str(data),
                        ],
                        output_fn=Mock(),
                    ),
                    0,
                )
            database = Database(data / "state.sqlite3")
            self.addCleanup(database.close)
            jobs = database.list_jobs(database.latest_run_id())
            self.assertEqual([job.account_id for job in jobs], ["creator"])

    def test_initialize_without_override_preserves_existing_canonical_registry(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            canonical = root / "config.json"
            canonical.write_text(
                json.dumps(
                    {
                        "accounts": [
                            {
                                "id": "creator",
                                "platform": "youtube",
                                "profile_ref": "chrome-profiles/youtube/creator",
                                "visible_identity": "@creator",
                                "onboarded": True,
                                "auth_state": "ready",
                            }
                        ]
                    }
                ),
                encoding="utf-8",
            )

            self.assertEqual(
                main(["initialize", "--data-directory", str(root)]),
                0,
            )

            self.assertEqual(
                json.loads(canonical.read_text(encoding="utf-8"))["accounts"][
                    0
                ]["id"],
                "creator",
            )
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            self.assertEqual(database.get_account("creator").id, "creator")


class SafeRecoveryTests(unittest.TestCase):
    def test_confirm_closed_refuses_busy_profile_and_active_controller(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            account = Account(
                "creator",
                Platform.YOUTUBE,
                "chrome-profiles/youtube/creator",
                onboarded=False,
                auth_state=AuthState.UNKNOWN,
            )
            profile = root / account.profile_ref
            profile.mkdir(parents=True)
            marker = profile / ".avoca-profile-ownership.json"
            marker.write_text("owned", encoding="utf-8")
            profile_lock = ProfileLockManager().acquire(profile)
            self.addCleanup(profile_lock.release)
            output: list[str] = []

            confirmed = ProfileClosureRecovery(
                root, input_fn=lambda _prompt: "yes", output_fn=output.append
            ).confirm_closed(account)

            self.assertFalse(confirmed)
            self.assertTrue(marker.exists())
            profile_lock.release()
            app_lock = ApplicationLock.acquire(root / ".review-controller.lock")
            self.addCleanup(app_lock.release)

            confirmed = ProfileClosureRecovery(
                root, input_fn=lambda _prompt: "yes", output_fn=output.append
            ).confirm_closed(account)

            self.assertFalse(confirmed)
            self.assertTrue(marker.exists())
            self.assertTrue(any("busy" in line.lower() for line in output))


class TkLifecycleTests(unittest.TestCase):
    def test_initial_empty_queue_exits_without_entering_mainloop(self) -> None:
        root = Mock()
        controller = Mock(current_job=None)
        controller.open_next.return_value = None
        view = TkReviewView(controller, "run-1")
        view.root = root

        view.run()

        root.mainloop.assert_not_called()
        root.quit.assert_called_once_with()
        root.destroy.assert_called_once_with()

    def test_tk_delayed_retry_close_keeps_view_on_next_job(self) -> None:
        root = Mock()
        blocked = _review_job(JobState.WRONG_ACCOUNT, job_id="blocked")
        next_job = _review_job(JobState.IN_REVIEW, job_id="next")
        controller = Mock(current_job=blocked, current_session=object())
        controller.database.get_job.side_effect = [
            blocked,
            blocked,
            next_job,
            next_job,
        ]
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@next",
            auth_state=SimpleNamespace(value="ready"),
        )
        controller.database.list_jobs.return_value = (blocked, next_job)

        def retry_close() -> bool:
            if controller.retry_close.call_count == 1:
                return False
            controller.current_job = next_job
            controller.current_session = object()
            return True

        controller.retry_close.side_effect = retry_close
        view = TkReviewView(controller, "run-1", tk_module=_TkConstants())
        view.root = root
        view.status = _StringValue()

        view._pause()
        view._pause()

        root.destroy.assert_not_called()
        self.assertIn("next", view.status.get())


class DelayedClosureTests(unittest.TestCase):
    def test_blocked_false_then_true_retry_close_immediately_opens_next(self) -> None:
        for state in (
            JobState.REAUTH_REQUIRED,
            JobState.WRONG_ACCOUNT,
            JobState.FAILED,
        ):
            with self.subTest(state=state):
                with tempfile.TemporaryDirectory() as directory:
                    root = Path(directory)
                    database = Database(root / "state.sqlite3")
                    self.addCleanup(database.close)
                    accounts = (
                        Account(
                            "first",
                            Platform.YOUTUBE,
                            "profiles/first",
                            visible_identity="@first",
                        ),
                        Account(
                            "second",
                            Platform.YOUTUBE,
                            "profiles/second",
                            visible_identity="@second",
                        ),
                    )
                    database.synchronize_accounts(accounts)
                    plan = RunPlanner(
                        database,
                        load_config(
                            {"selection": {"minimum": 2, "maximum": 2}},
                            root,
                        ),
                        random_source=_OrderedRandom(),
                    ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
                    answers = iter((False, True))
                    controller = ReviewController(
                        database,
                        _Launcher(),
                        clipboard=Mock(),
                        confirm_closed=lambda _session: next(answers),
                    )
                    controller.open_next(plan.id)
                    database.transition_job(
                        plan.jobs[0].id,
                        (JobState.OPENING,),
                        state,
                        error="blocked",
                    )
                    controller.current_job = database.get_job(
                        plan.jobs[0].id
                    )

                    self.assertFalse(controller.retry_close())
                    self.assertTrue(controller.retry_close())

                    self.assertEqual(
                        controller.current_job.id, plan.jobs[1].id
                    )
                    self.assertEqual(
                        database.get_job(plan.jobs[0].id).state, state
                    )

    def test_cli_delayed_retry_close_continues_same_session(self) -> None:
        blocked = _review_job(JobState.WRONG_ACCOUNT, job_id="blocked")
        next_job = _review_job(JobState.IN_REVIEW, job_id="next")
        controller = Mock(current_job=blocked, current_session=object())
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@expected"
        )
        controller.database.get_job.side_effect = [
            blocked,
            blocked,
            next_job,
        ]

        def retry_close() -> bool:
            if controller.retry_close.call_count == 1:
                return False
            controller.current_job = next_job
            controller.current_session = object()
            return True

        def pause() -> bool:
            controller.current_job = None
            return True

        controller.retry_close.side_effect = retry_close
        controller.pause.side_effect = pause
        answers = iter(("retry-close", "retry-close", "pause"))

        CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=Mock(),
        ).run("run-1")

        self.assertEqual(controller.retry_close.call_count, 2)
        controller.pause.assert_called_once_with()

    def test_cli_shows_auto_advance_launch_failure_without_returning(self) -> None:
        opening = _review_job(JobState.OPENING, job_id="first")
        failed = _review_job(
            JobState.FAILED,
            job_id="second",
            error="OSError: browser launch failed",
        )
        controller = Mock(current_job=opening, current_session=object())
        controller.database.get_account.return_value = SimpleNamespace(
            visible_identity="@first"
        )
        controller.database.get_job.side_effect = [opening, failed]
        controller.confirm_identity.return_value = SimpleNamespace(
            state=JobState.WRONG_ACCOUNT,
            closure_confirmed=True,
        )

        def confirm_identity(_identity: str) -> object:
            controller.current_job = failed
            controller.current_session = None
            return SimpleNamespace(
                state=JobState.WRONG_ACCOUNT,
                closure_confirmed=True,
            )

        def retry_current() -> None:
            controller.current_job = None

        controller.confirm_identity.side_effect = confirm_identity
        controller.retry_current.side_effect = retry_current
        output: list[str] = []
        answers = iter(("@wrong", "retry"))

        CliReviewView(
            controller,
            input_fn=lambda _prompt: next(answers),
            output_fn=output.append,
        ).run("run-1")

        controller.retry_current.assert_called_once_with()
        self.assertTrue(
            any("browser launch failed" in line for line in output)
        )

    def test_final_transition_exits_and_destroys_window(self) -> None:
        root = Mock()
        controller = Mock(current_job=SimpleNamespace(id="job-1"))

        def finish() -> bool:
            controller.current_job = None
            return True

        view = TkReviewView(controller, "run-1")
        view.root = root
        view._transition_buttons = []

        view._transition(finish)

        root.quit.assert_called_once_with()
        root.destroy.assert_called_once_with()


class BlockedQueueTests(unittest.TestCase):
    def test_blocked_job_closes_then_advances_without_losing_blocked_count(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            accounts = (
                Account("first", Platform.YOUTUBE, "profiles/first", visible_identity="@first"),
                Account("second", Platform.YOUTUBE, "profiles/second", visible_identity="@second"),
            )
            database.synchronize_accounts(accounts)
            plan = RunPlanner(
                database,
                load_config(
                    {"selection": {"minimum": 2, "maximum": 2}},
                    root,
                ),
                random_source=_OrderedRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            controller = ReviewController(
                database,
                _Launcher(),
                clipboard=Mock(),
                confirm_closed=lambda _session: True,
            )
            controller.open_next(plan.id)

            result = controller.confirm_identity("@wrong")

            self.assertEqual(result.state, JobState.WRONG_ACCOUNT)
            self.assertEqual(controller.current_job.id, plan.jobs[1].id)
            self.assertEqual(
                database.get_job(plan.jobs[0].id).state,
                JobState.WRONG_ACCOUNT,
            )
            self.assertEqual(database.summary(plan.id).wrong_account, 1)

    def test_resume_skips_persisted_blocked_and_retry_is_deliberate(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            accounts = (
                Account("first", Platform.YOUTUBE, "profiles/first"),
                Account("second", Platform.YOUTUBE, "profiles/second"),
            )
            database.synchronize_accounts(accounts)
            plan = RunPlanner(
                database,
                load_config({"selection": {"minimum": 2, "maximum": 2}}, root),
                random_source=_OrderedRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            database.transition_job(
                plan.jobs[0].id,
                (JobState.PENDING,),
                JobState.REAUTH_REQUIRED,
                error="reauth required",
            )
            controller = ReviewController(
                database,
                _Launcher(),
                clipboard=Mock(),
                confirm_closed=lambda _session: True,
            )

            opened = controller.resume(plan.id)

            self.assertEqual(opened.id, plan.jobs[1].id)
            self.assertEqual(
                database.get_job(plan.jobs[0].id).state,
                JobState.REAUTH_REQUIRED,
            )
            self.assertEqual(database.retry_blocked_jobs(plan.id), 1)
            self.assertEqual(
                database.get_job(plan.jobs[0].id).state,
                JobState.PENDING,
            )

    def test_resume_retry_blocked_flag_resets_persisted_blocked_jobs(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw = {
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
            (root / "config.json").write_text(
                json.dumps(raw), encoding="utf-8"
            )
            database = Database(root / "state.sqlite3")
            database.synchronize_accounts(load_config(raw, root).accounts)
            plan = RunPlanner(
                database,
                load_config(raw, root),
                random_source=_OrderedRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            database.transition_job(
                plan.jobs[0].id,
                (JobState.PENDING,),
                JobState.FAILED,
                error="launch failed",
            )
            database.close()

            with patch(
                "social_video_research_controller.cli.CliReviewView.run",
                return_value=None,
            ):
                self.assertEqual(
                    main(
                        [
                            "resume",
                            plan.id,
                            "--retry-blocked",
                            "--cli",
                            "--data-directory",
                            str(root),
                        ],
                        output_fn=Mock(),
                    ),
                    0,
                )
            reopened = Database(root / "state.sqlite3")
            self.addCleanup(reopened.close)
            self.assertEqual(
                reopened.get_job(plan.jobs[0].id).state,
                JobState.PENDING,
            )
            self.assertIsNone(reopened.get_job(plan.jobs[0].id).error)

    def test_job_specific_retry_resets_only_requested_blocked_job(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            accounts = (
                Account("first", Platform.YOUTUBE, "profiles/first"),
                Account("second", Platform.YOUTUBE, "profiles/second"),
            )
            database.synchronize_accounts(accounts)
            plan = RunPlanner(
                database,
                load_config({"selection": {"minimum": 2, "maximum": 2}}, root),
                random_source=_OrderedRandom(),
            ).create_run({Platform.YOUTUBE: YOUTUBE_URL})
            for job in plan.jobs:
                database.transition_job(
                    job.id,
                    (JobState.PENDING,),
                    JobState.FAILED,
                    error="launch failed",
                )

            self.assertTrue(
                database.retry_blocked_job(plan.id, plan.jobs[1].id)
            )

            self.assertEqual(
                database.get_job(plan.jobs[0].id).state, JobState.FAILED
            )
            self.assertEqual(
                database.get_job(plan.jobs[1].id).state, JobState.PENDING
            )
            options = build_parser().parse_args(
                [
                    "resume",
                    plan.id,
                    "--retry-blocked-job",
                    plan.jobs[1].id,
                ]
            )
            self.assertEqual(
                options.retry_blocked_job, [plan.jobs[1].id]
            )


class ShortFormSettingTests(unittest.TestCase):
    def test_disabled_short_form_platform_is_seed_only(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database, controller, job = _short_form_review(
                root, Platform.INSTAGRAM, enabled_platforms=(Platform.TIKTOK,)
            )
            self.addCleanup(database.close)
            controller.confirm_candidate(job_id=job.id, account_id=job.account_id)
            self.assertTrue(controller.save_confirmed_candidate())
            controller.edit_candidate("https://www.instagram.com/reel/SECOND/")
            controller.confirm_candidate(job_id=job.id, account_id=job.account_id)

            with self.assertRaises(ReviewStateError):
                controller.save_confirmed_candidate()

    def test_enabled_short_form_platform_uses_configured_cap(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database, controller, job = _short_form_review(
                root, Platform.TIKTOK, enabled_platforms=(Platform.TIKTOK,)
            )
            self.addCleanup(database.close)
            controller.confirm_candidate(job_id=job.id, account_id=job.account_id)
            self.assertTrue(controller.save_confirmed_candidate())
            controller.edit_candidate(
                "https://www.tiktok.com/@creator/video/2222222222"
            )
            controller.confirm_candidate(job_id=job.id, account_id=job.account_id)

            self.assertTrue(controller.save_confirmed_candidate())


class ImportedAccountSafetyTests(unittest.TestCase):
    def test_incomplete_import_is_ineligible_and_can_be_onboarded(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            raw = {
                "accounts": [
                    {
                        "id": "creator",
                        "platform": "youtube",
                        "profile_ref": "chrome-profiles/youtube/creator",
                    }
                ]
            }
            config_path = root / "config.json"
            config_path.write_text(json.dumps(raw), encoding="utf-8")
            config = load_config(raw, root)
            account = config.accounts[0]
            self.assertFalse(account.onboarded)
            self.assertEqual(account.auth_state, AuthState.UNKNOWN)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            database.synchronize_accounts(config.accounts)
            self.assertEqual(database.eligible_accounts(Platform.YOUTUBE), ())

            reserved = AccountRegistry(config_path, root, database).reserve(
                "creator", Platform.YOUTUBE
            )

            self.assertFalse(reserved.onboarded)

    def test_import_rejects_unsafe_ids_profiles_and_false_ready_accounts(self) -> None:
        unsafe_accounts = (
            {
                "id": "../escape",
                "platform": "youtube",
                "profile_ref": "chrome-profiles/youtube/escape",
            },
            {
                "id": "creator",
                "platform": "youtube",
                "profile_ref": "profiles/creator",
            },
            {
                "id": "creator",
                "platform": "youtube",
                "profile_ref": "chrome-profiles/youtube/creator",
                "onboarded": True,
                "auth_state": "ready",
            },
        )
        with tempfile.TemporaryDirectory() as directory:
            for account in unsafe_accounts:
                with self.subTest(account=account):
                    with self.assertRaises(ConfigError):
                        load_config({"accounts": [account]}, Path(directory))


class TikTokRedirectTests(unittest.TestCase):
    def test_short_share_resolves_through_bounded_validated_hops(self) -> None:
        hops = {
            "https://vm.tiktok.com/ZM123": "https://www.tiktok.com/t/NEXT",
            "https://www.tiktok.com/t/NEXT": (
                "https://www.tiktok.com/@creator/video/1234567890"
            ),
        }

        parsed = parse_video_url(
            "https://vm.tiktok.com/ZM123",
            Platform.TIKTOK,
            redirect_resolver=lambda url: hops[url],
            dns_resolver=lambda _host: ("8.8.8.8",),
        )

        self.assertEqual(
            parsed.canonical,
            "https://www.tiktok.com/@creator/video/1234567890",
        )

    def test_short_share_refuses_unresolved_or_unsafe_redirect_targets(self) -> None:
        with self.assertRaises(UrlValidationError):
            parse_video_url(
                "https://vm.tiktok.com/ZM123",
                Platform.TIKTOK,
            )
        for target, addresses in (
            ("https://evil.example/video/1", ("8.8.8.8",)),
            ("https://www.tiktok.com/@creator/video/1", ("127.0.0.1",)),
            ("https://user@www.tiktok.com/@creator/video/1", ("8.8.8.8",)),
        ):
            with self.subTest(target=target):
                with self.assertRaises(UrlValidationError):
                    parse_video_url(
                        "https://vm.tiktok.com/ZM123",
                        Platform.TIKTOK,
                        redirect_resolver=lambda _url, value=target: value,
                        dns_resolver=lambda _host, value=addresses: value,
                    )

    def test_short_share_performs_at_most_five_redirect_requests(self) -> None:
        calls: list[str] = []

        def endless_redirect(url: str) -> str:
            calls.append(url)
            return f"https://vm.tiktok.com/ZM{len(calls)}"

        with self.assertRaises(UrlValidationError):
            parse_video_url(
                "https://vm.tiktok.com/ZM0",
                Platform.TIKTOK,
                redirect_resolver=endless_redirect,
                dns_resolver=lambda _host: ("8.8.8.8",),
            )

        self.assertEqual(len(calls), 5)

    def test_production_probe_uses_get_without_reading_and_joins_relative_hop(
        self,
    ) -> None:
        response = _RedirectResponse("/t/NEXT")
        opener = _RedirectOpener(response)

        resolved = resolve_redirect_once(
            "https://vm.tiktok.com/ZM123", opener=opener
        )

        self.assertEqual(resolved, "https://vm.tiktok.com/t/NEXT")
        self.assertEqual(opener.methods, ["GET"])
        self.assertTrue(response.closed)
        self.assertFalse(response.body_read)

    def test_relative_get_redirects_still_validate_every_hop(self) -> None:
        locations = iter(
            (
                "/t/NEXT",
                "/@creator/video/1234567890",
            )
        )

        parsed = parse_video_url(
            "https://www.tiktok.com/t/START",
            Platform.TIKTOK,
            redirect_resolver=lambda url: resolve_redirect_once(
                url, opener=_RedirectOpener(_RedirectResponse(next(locations)))
            ),
            dns_resolver=lambda _host: ("8.8.8.8",),
        )

        self.assertEqual(
            parsed.canonical,
            "https://www.tiktok.com/@creator/video/1234567890",
        )


class GrantedScopeTests(unittest.TestCase):
    def test_authorize_rejects_missing_grant_and_persists_actual_grants(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            database.add_account(
                Account("creator", Platform.YOUTUBE, "profiles/creator")
            )
            store = _CredentialStore()
            service = YoutubeService(
                database,
                oauth_flow=_OAuthFlow(scopes=()),
                credential_store=store,
                gateway=_YoutubeGateway(),
                approval_io=_Approval([True]),
            )
            with self.assertRaises(ReauthorizationRequired):
                service.authorize(
                    "creator", root / "client.json", capability="write"
                )
            self.assertEqual(store.values, {})
            self.assertIsNone(database.youtube_oauth("creator"))

            granted = (*COMMENT_SCOPES, "additional-granted-scope")
            service.oauth_flow = _OAuthFlow(scopes=granted)
            record = service.authorize(
                "creator", root / "client.json", capability="write"
            )
            self.assertEqual(record.scopes, granted)


class V4MigrationTests(unittest.TestCase):
    def test_production_shaped_v4_migrates_rows_constraints_and_m6_fields(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state.sqlite3"
            connection = sqlite3.connect(path)
            connection.executescript(_V4_FIXTURE)
            connection.close()

            database = Database(path)
            self.addCleanup(database.close)

            self.assertEqual(database.schema_version, 6)
            self.assertEqual(database.get_account("creator").id, "creator")
            self.assertEqual(database.get_job("job-1").state, JobState.SKIPPED)
            saved = database.saved_videos_for_run("run-1")
            self.assertEqual(len(saved), 1)
            self.assertEqual(database.api_action("legacy-action").status, "succeeded")
            oauth_columns = {
                str(row["name"])
                for row in database.connection.execute(
                    "PRAGMA table_info(youtube_oauth)"
                )
            }
            action_columns = {
                str(row["name"])
                for row in database.connection.execute(
                    "PRAGMA table_info(api_actions)"
                )
            }
            self.assertIn("oauth_ref", oauth_columns)
            self.assertIn("observation_notes", action_columns)
            with self.assertRaises(sqlite3.IntegrityError):
                database.connection.execute(
                    "DELETE FROM accounts WHERE id = 'creator'"
                )

    def test_failed_read_only_open_closes_partial_database_connection(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state.sqlite3"
            path.write_bytes(b"not a sqlite database")
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always", ResourceWarning)
                with self.assertRaises(sqlite3.DatabaseError):
                    Database.open_read_only(path)
                gc.collect()

            self.assertEqual(
                [
                    warning
                    for warning in caught
                    if issubclass(warning.category, ResourceWarning)
                ],
                [],
            )


class _StringValue:
    def __init__(self) -> None:
        self.value = ""

    def set(self, value: str) -> None:
        self.value = value

    def get(self) -> str:
        return self.value


class _TkConstants:
    NORMAL = "normal"
    DISABLED = "disabled"


class _RedirectResponse:
    def __init__(self, location: str) -> None:
        self.status = 302
        self.headers = {"Location": location}
        self.closed = False
        self.body_read = False

    def read(self) -> bytes:
        self.body_read = True
        raise AssertionError("redirect response body must not be read")

    def close(self) -> None:
        self.closed = True


class _RedirectOpener:
    def __init__(self, response: _RedirectResponse) -> None:
        self.response = response
        self.methods: list[str] = []

    def open(self, request: object, *, timeout: int) -> _RedirectResponse:
        method = request.get_method()
        self.methods.append(method)
        if method == "HEAD":
            raise AssertionError("TikTok rejects HEAD; use GET")
        self.assert_timeout = timeout
        return self.response


def _review_job(
    state: JobState,
    *,
    job_id: str,
    error: str | None = None,
) -> ReviewJob:
    return ReviewJob(
        id=job_id,
        run_id="run-1",
        account_id=job_id,
        platform=Platform.YOUTUBE,
        source_url=YOUTUBE_URL,
        canonical_url=YOUTUBE_URL,
        position=0,
        state=state,
        created_at="2026-09-20T00:00:00Z",
        error=error,
    )


class _OrderedRandom:
    def randint(self, _minimum: int, maximum: int) -> int:
        return maximum

    def sample(self, population: list[str], count: int) -> list[str]:
        return population[:count]


class _Session:
    def __init__(self, account_id: str) -> None:
        self.account_id = account_id

    def close(self, *, manual_closure_confirmed: bool = False) -> bool:
        return manual_closure_confirmed


class _Launcher:
    def launch(self, account: Account, *, url: str) -> _Session:
        return _Session(account.id)


class _OAuthFlow:
    def __init__(self, scopes: tuple[str, ...] = COMMENT_SCOPES) -> None:
        self.scopes = scopes

    def authorize(
        self, _client_json: Path, _scopes: tuple[str, ...]
    ) -> CredentialBundle:
        return CredentialBundle(
            "refresh", "token-uri", "client", self.scopes
        )


class _CredentialStore:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def store(self, oauth_ref: str, payload: str) -> None:
        self.values[oauth_ref] = payload

    def load(self, oauth_ref: str) -> str:
        return self.values[oauth_ref]

    def delete(self, oauth_ref: str) -> None:
        self.values.pop(oauth_ref, None)


class _YoutubeGateway:
    def __init__(self) -> None:
        self.parent_video_id: str | None = "abc_123"
        self.parent_lookups: list[str] = []
        self.replies: list[tuple[str, str]] = []

    def get_identity(self, _credentials: CredentialBundle) -> ChannelIdentity:
        return ChannelIdentity("channel-1", "Creator")

    def get_parent_video_id(
        self, _credentials: CredentialBundle, parent_id: str
    ) -> str | None:
        self.parent_lookups.append(parent_id)
        return self.parent_video_id

    def insert_reply(
        self, _credentials: CredentialBundle, parent_id: str, text: str
    ) -> str:
        self.replies.append((parent_id, text))
        return "reply-1"


class _Approval:
    def __init__(self, answers: list[bool]) -> None:
        self.answers = answers
        self.payloads: list[str] = []

    def approve(self, payload: str) -> bool:
        self.payloads.append(payload)
        return self.answers.pop(0)

    def tell(self, _message: str) -> None:
        pass

    def observation_notes(self) -> str:
        return ""


def _short_form_review(
    root: Path,
    platform: Platform,
    *,
    enabled_platforms: tuple[Platform, ...],
) -> tuple[Database, ReviewController, object]:
    database = Database(root / "state.sqlite3")
    account = Account(
        "creator",
        platform,
        f"profiles/{platform.value}/creator",
        visible_identity="@creator",
    )
    database.add_account(account)
    seed = (
        "https://www.instagram.com/reel/SEED/"
        if platform is Platform.INSTAGRAM
        else "https://www.tiktok.com/@creator/video/1111111111"
    )
    plan = RunPlanner(
        database,
        load_config({"selection": {"minimum": 1, "maximum": 1}}, root),
        random_source=_OrderedRandom(),
    ).create_run({platform: seed})
    controller = ReviewController(
        database,
        _Launcher(),
        clipboard=Mock(),
        confirm_closed=lambda _session: True,
        maximum_per_account=3,
        enabled_short_form_platforms=enabled_platforms,
    )
    controller.open_next(plan.id)
    controller.confirm_identity("@creator")
    return database, controller, plan.jobs[0]


_V4_FIXTURE = """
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
    state TEXT NOT NULL DEFAULT 'pending',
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
    state TEXT NOT NULL DEFAULT 'pending',
    completed_at TEXT,
    skip_reason TEXT,
    interrupted INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    confirmed_original_url TEXT,
    confirmed_canonical_url TEXT,
    confirmed_source TEXT,
    confirmed_at TEXT,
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
    origin TEXT NOT NULL DEFAULT 'seed',
    source TEXT NOT NULL DEFAULT 'seed_confirmed',
    note TEXT,
    ordinal INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (job_id, canonical_url),
    UNIQUE (job_id, ordinal)
);
CREATE TABLE api_actions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    platform TEXT NOT NULL,
    action_key TEXT NOT NULL,
    created_at TEXT NOT NULL
);
INSERT INTO accounts VALUES (
    'creator', 'youtube', 'chrome-profiles/youtube/creator', 1, 1, 'ready',
    NULL, '@creator', '2026-09-01T00:00:00Z',
    '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z'
);
INSERT INTO runs VALUES (
    'run-1', '2026-09-01T00:00:00Z', '[]', 'active',
    '2026-09-01T00:00:00Z'
);
INSERT INTO jobs VALUES (
    'job-1', 'run-1', 'creator', 'youtube',
    'https://youtu.be/abc_123',
    'https://www.youtube.com/watch?v=abc_123', 0,
    '2026-09-01T00:00:00Z', 'skipped',
    '2026-09-01T01:00:00Z', 'not relevant', 0, NULL,
    'https://youtu.be/abc_123',
    'https://www.youtube.com/watch?v=abc_123',
    'seed', '2026-09-01T00:30:00Z'
);
INSERT INTO saved_videos VALUES (
    'saved-1', 'creator', 'youtube',
    'https://youtu.be/abc_123',
    'https://www.youtube.com/watch?v=abc_123',
    'run-1', 'job-1', 'seed', 'seed_confirmed', 'kept', 1,
    '2026-09-01T00:30:00Z'
);
INSERT INTO api_actions VALUES (
    'legacy-action', 'creator', 'youtube', 'legacy-comment',
    '2026-09-01T00:00:00Z'
);
PRAGMA user_version = 4;
"""


if __name__ == "__main__":
    unittest.main()
