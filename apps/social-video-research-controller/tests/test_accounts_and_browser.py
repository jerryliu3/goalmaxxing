from __future__ import annotations

import json
import os
import sqlite3
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from social_video_research_controller.accounts import (
    AccountRegistry,
    IdentityVerification,
    OnboardingCancelled,
    OnboardingService,
)
from social_video_research_controller.browser import (
    BrowserLauncher,
    BrowserSession,
    ChromeExecutableError,
    ProfileBusyError,
    ProfileUnavailableError,
    profile_ownership_marker_path,
)
from social_video_research_controller.locks import ProfileLockManager
from social_video_research_controller.models import Account, AuthState, Platform
from social_video_research_controller.storage import Database


class AccountRegistryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.database = Database(self.root / "state.sqlite3")
        self.addCleanup(self.database.close)
        self.config_path = self.root / "config.json"
        self.registry = AccountRegistry(
            self.config_path, self.root, self.database
        )

    def test_reserves_safe_canonical_profile_and_writes_restrictive_config(self) -> None:
        account = self.registry.reserve(
            "creator_1", Platform.YOUTUBE, label="Primary"
        )

        self.assertEqual(
            account.profile_ref, "chrome-profiles/youtube/creator_1"
        )
        self.assertTrue((self.root / account.profile_ref).is_dir())
        self.assertEqual(stat.S_IMODE(self.config_path.stat().st_mode), 0o600)

    def test_rejects_unsafe_ids_rebinding_and_profile_collisions(self) -> None:
        for unsafe in ("", "../escape", "has space", "Default", "Profile 1"):
            with self.subTest(unsafe=unsafe):
                with self.assertRaises(ValueError):
                    self.registry.reserve(unsafe, Platform.YOUTUBE)

        self.registry.reserve("same", Platform.YOUTUBE)
        with self.assertRaises(ValueError):
            self.registry.reserve("same", Platform.INSTAGRAM)

        raw = json.loads(self.config_path.read_text(encoding="utf-8"))
        raw["accounts"].append(
            {
                "id": "other",
                "platform": "youtube",
                "profile_ref": "chrome-profiles/youtube/same",
            }
        )
        self.config_path.write_text(json.dumps(raw), encoding="utf-8")
        with self.assertRaises(ValueError):
            AccountRegistry(self.config_path, self.root, self.database).load()

    def test_auth_state_update_is_noninteractive_and_keeps_history(self) -> None:
        self.registry.reserve("creator", Platform.TIKTOK)
        updated = self.registry.set_auth_state(
            "creator", AuthState.REAUTHENTICATION_REQUIRED
        )

        self.assertEqual(updated.auth_state, AuthState.REAUTHENTICATION_REQUIRED)
        self.assertEqual(
            self.database.get_account("creator").auth_state,
            AuthState.REAUTHENTICATION_REQUIRED,
        )

    def test_unonboarded_same_account_can_retry_without_rebinding(self) -> None:
        original = self.registry.reserve("creator", Platform.YOUTUBE)

        retried = self.registry.reserve(
            "creator", Platform.YOUTUBE, label="Retry"
        )

        self.assertEqual(retried.profile_ref, original.profile_ref)
        self.assertEqual(retried.label, "Retry")
        self.assertFalse(retried.onboarded)

    def test_sqlite_failure_restores_previous_json_registry(self) -> None:
        self.registry.reserve("creator", Platform.YOUTUBE)
        before = self.config_path.read_bytes()
        before_database = self.database.get_account("creator")
        self.database.connection.execute(
            """
            CREATE TEMP TRIGGER fail_auth_update
            BEFORE UPDATE OF auth_state ON accounts
            WHEN NEW.auth_state = 'reauthentication_required'
            BEGIN
                SELECT RAISE(ABORT, 'injected database failure');
            END
            """
        )

        with self.assertRaisesRegex(
            sqlite3.IntegrityError, "injected database failure"
        ):
            self.registry.set_auth_state(
                "creator", AuthState.REAUTHENTICATION_REQUIRED
            )

        self.assertEqual(self.config_path.read_bytes(), before)
        self.assertEqual(self.database.get_account("creator"), before_database)

    def test_json_replace_failure_does_not_mutate_sqlite(self) -> None:
        self.registry.reserve("creator", Platform.YOUTUBE)
        before = self.config_path.read_bytes()
        before_database = self.database.get_account("creator")

        with (
            patch(
                "social_video_research_controller.accounts.os.replace",
                side_effect=OSError("replace failed"),
            ),
            patch.object(
                self.database,
                "synchronize_accounts",
                wraps=self.database.synchronize_accounts,
            ) as synchronize,
        ):
            with self.assertRaisesRegex(OSError, "replace failed"):
                self.registry.set_auth_state(
                    "creator", AuthState.REAUTHENTICATION_REQUIRED
                )

        synchronize.assert_not_called()
        self.assertEqual(self.config_path.read_bytes(), before)
        self.assertEqual(self.database.get_account("creator"), before_database)


class BrowserLauncherTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.executable = self.root / "Google Chrome With Spaces"
        self.executable.write_text("", encoding="utf-8")
        self.executable.chmod(0o700)
        self.account = Account(
            id="creator",
            platform=Platform.INSTAGRAM,
            profile_ref="chrome-profiles/instagram/creator",
        )
        (self.root / self.account.profile_ref).mkdir(parents=True)
        self.process = Mock(pid=4321)
        self.popen = Mock(return_value=self.process)
        self.launcher = BrowserLauncher(
            self.executable,
            self.root,
            popen=self.popen,
        )

    def test_launch_uses_exact_argument_vector_without_shell(self) -> None:
        session = self.launcher.launch(self.account)

        self.popen.assert_called_once_with(
            [
                str(self.executable),
                f"--user-data-dir={(self.root / self.account.profile_ref).resolve()}",
                "--new-window",
                "https://www.instagram.com/accounts/login/",
            ],
            shell=False,
        )
        self.assertEqual(session.pid, 4321)
        self.assertEqual(session.account_id, "creator")
        self.assertEqual(session.platform, Platform.INSTAGRAM)
        marker = profile_ownership_marker_path(session.profile_path)
        self.assertTrue(marker.is_file())
        self.assertEqual(
            json.loads(marker.read_text(encoding="utf-8")),
            {
                "account_id": "creator",
                "platform": "instagram",
                "profile_ref": "chrome-profiles/instagram/creator",
            },
        )
        self.assertEqual(stat.S_IMODE(marker.stat().st_mode), 0o600)
        session.close(manual_closure_confirmed=True)
        self.assertFalse(marker.exists())

    def test_rejects_missing_or_nonexecutable_chrome(self) -> None:
        missing = BrowserLauncher(self.root / "missing", self.root)
        with self.assertRaises(ChromeExecutableError):
            missing.launch(self.account)

        self.executable.chmod(0o600)
        with self.assertRaises(ChromeExecutableError):
            self.launcher.launch(self.account)

    def test_rejects_missing_or_unonboarded_profile(self) -> None:
        missing = Account(
            id="missing",
            platform=Platform.YOUTUBE,
            profile_ref="chrome-profiles/youtube/missing",
        )
        with self.assertRaises(ProfileUnavailableError):
            self.launcher.launch(missing)

        with self.assertRaises(ProfileUnavailableError):
            self.launcher.launch(
                Account(
                    id=self.account.id,
                    platform=self.account.platform,
                    profile_ref=self.account.profile_ref,
                    onboarded=False,
                )
            )

    def test_same_profile_is_busy_while_different_profiles_are_independent(self) -> None:
        second_account = Account(
            id="second",
            platform=Platform.INSTAGRAM,
            profile_ref="chrome-profiles/instagram/second",
        )
        (self.root / second_account.profile_ref).mkdir(parents=True)
        first = self.launcher.launch(self.account)
        with self.assertRaises(ProfileBusyError):
            self.launcher.launch(self.account)
        second = self.launcher.launch(second_account)

        first.close(manual_closure_confirmed=True)
        second.close(manual_closure_confirmed=True)

    def test_close_requires_confirmation_or_exact_launcher_termination(self) -> None:
        session = self.launcher.launch(self.account)
        self.process.poll.return_value = 0

        self.assertFalse(session.close())
        self.assertTrue(session.lock_owned)
        self.process.terminate.assert_not_called()

        self.assertFalse(session.close(terminate_launcher=True))
        self.process.terminate.assert_called_once_with()
        self.assertTrue(session.lock_owned)

        self.assertTrue(session.close(manual_closure_confirmed=True))
        self.assertFalse(session.lock_owned)

    def test_launcher_exit_does_not_release_lock_when_children_may_survive(self) -> None:
        session = self.launcher.launch(self.account)
        self.process.poll.return_value = 0

        self.assertFalse(session.close())

        self.assertTrue(session.lock_owned)
        with self.assertRaises(ProfileBusyError):
            self.launcher.launch(self.account)
        session.close(manual_closure_confirmed=True)

    def test_durable_marker_blocks_launch_after_process_lock_disappears(self) -> None:
        session = self.launcher.launch(self.account)
        marker = profile_ownership_marker_path(session.profile_path)
        session._lock.release()

        with self.assertRaises(ProfileBusyError):
            self.launcher.launch(self.account)

        self.assertTrue(marker.exists())

    def test_failed_popen_removes_prelaunch_ownership_marker(self) -> None:
        self.popen.side_effect = OSError("launch failed")
        marker = profile_ownership_marker_path(
            (self.root / self.account.profile_ref).resolve()
        )

        with self.assertRaisesRegex(OSError, "launch failed"):
            self.launcher.launch(self.account)

        self.assertFalse(marker.exists())

    def test_launch_does_not_inspect_or_terminate_personal_chrome(self) -> None:
        session = self.launcher.launch(self.account)

        self.process.terminate.assert_not_called()
        self.assertEqual(self.popen.call_count, 1)
        session.close(manual_closure_confirmed=True)


class LockTests(unittest.TestCase):
    def test_os_locks_are_exclusive_per_profile(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            manager = ProfileLockManager()
            first_path = Path(directory) / "one"
            second_path = Path(directory) / "two"
            first_path.mkdir()
            second_path.mkdir()
            first = manager.acquire(first_path)
            with self.assertRaises(ProfileBusyError):
                manager.acquire(first_path)
            second = manager.acquire(second_path)

            first.release()
            second.release()

    def test_read_only_busy_probe_does_not_create_missing_lock_file(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            profile = Path(directory)
            manager = ProfileLockManager()
            lock_path = profile / ".avoca-profile.lock"

            self.assertFalse(manager.is_busy(profile))

            self.assertFalse(lock_path.exists())

    def test_read_only_shared_probe_observes_exclusive_owner(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            profile = Path(directory)
            manager = ProfileLockManager()
            lock = manager.acquire(profile)

            self.assertTrue(manager.is_busy(profile))

            lock.release()
            self.assertFalse(manager.is_busy(profile))

    def test_release_closes_descriptor_when_unlock_raises(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            profile = Path(directory)
            lock = ProfileLockManager().acquire(profile)
            descriptor = lock._file
            self.assertIsNotNone(descriptor)

            with patch(
                "social_video_research_controller.locks.fcntl.flock",
                side_effect=OSError("unlock failed"),
            ):
                with self.assertRaisesRegex(OSError, "unlock failed"):
                    lock.release()

            self.assertFalse(lock.owned)
            self.assertTrue(descriptor.closed)


class OnboardingTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.database = Database(self.root / "state.sqlite3")
        self.addCleanup(self.database.close)
        self.registry = AccountRegistry(
            self.root / "config.json", self.root, self.database
        )
        self.session = Mock(spec=BrowserSession)
        self.session.process = Mock()
        self.launcher = Mock()
        self.launcher.launch.return_value = self.session

    def test_cancel_does_not_complete_onboarding_and_releases_lock(self) -> None:
        seen: list[str] = []
        prompts = iter(
            ["creator", "", "visible-name", "no", "no", "no", "yes"]
        )
        service = OnboardingService(
            self.registry,
            self.launcher,
            input_fn=lambda prompt: (seen.append(prompt), next(prompts))[1],
            output_fn=Mock(),
        )

        with self.assertRaises(OnboardingCancelled):
            service.add(Platform.YOUTUBE)

        account = self.registry.get("creator")
        self.assertFalse(account.onboarded)
        self.session.close.assert_called_once_with(manual_closure_confirmed=True)
        self.session.process.terminate.assert_not_called()
        self.assertEqual(
            sum("dedicated profile window" in prompt for prompt in seen),
            3,
        )

    def test_confirm_persists_identity_and_onboarding_timestamp(self) -> None:
        prompts = iter(["creator", "Primary", "@visible", "yes", "yes"])
        service = OnboardingService(
            self.registry,
            self.launcher,
            input_fn=lambda _prompt: next(prompts),
            output_fn=Mock(),
        )

        account = service.add(Platform.TIKTOK)

        self.assertTrue(account.onboarded)
        self.assertEqual(account.visible_identity, "@visible")
        self.assertIsNotNone(account.onboarded_at)
        self.session.close.assert_called_once_with(manual_closure_confirmed=True)

    def test_prompts_never_request_sensitive_material(self) -> None:
        seen: list[str] = []
        prompts = iter(["creator", "", "@visible", "yes", "yes"])
        service = OnboardingService(
            self.registry,
            self.launcher,
            input_fn=lambda prompt: (seen.append(prompt), next(prompts))[1],
            output_fn=Mock(),
        )

        service.add(Platform.INSTAGRAM)

        prompt_text = " ".join(seen).lower()
        for forbidden in (
            "password",
            "otp",
            "mfa",
            "backup code",
            "cookie",
            "oauth",
            "token",
        ):
            self.assertNotIn(forbidden, prompt_text)

    def test_failure_after_launch_requires_manual_window_closure(self) -> None:
        prompts = iter(["creator", "", "@visible", "yes", "yes"])
        service = OnboardingService(
            self.registry,
            self.launcher,
            input_fn=lambda _prompt: next(prompts),
            output_fn=Mock(),
        )
        with patch.object(
            self.registry,
            "complete_onboarding",
            side_effect=RuntimeError("persistence failed"),
        ):
            with self.assertRaisesRegex(RuntimeError, "persistence failed"):
                service.add(Platform.YOUTUBE)

        self.session.close.assert_called_once_with(manual_closure_confirmed=True)
        self.session.process.terminate.assert_not_called()

    def test_no_reprompts_then_preserves_original_failure(self) -> None:
        answers: list[str | BaseException] = [
            "creator",
            "",
            RuntimeError("identity prompt failed"),
            "no",
            "yes",
        ]
        seen: list[str] = []

        def input_fn(prompt: str) -> str:
            seen.append(prompt)
            answer = answers.pop(0)
            if isinstance(answer, BaseException):
                raise answer
            return answer

        service = OnboardingService(
            self.registry,
            self.launcher,
            input_fn=input_fn,
            output_fn=Mock(),
        )

        with self.assertRaisesRegex(RuntimeError, "identity prompt failed"):
            service.add(Platform.INSTAGRAM)

        self.assertEqual(
            sum("dedicated profile window" in prompt for prompt in seen),
            2,
        )
        self.session.close.assert_called_once_with(manual_closure_confirmed=True)

    def test_interrupted_closure_confirmation_retains_session_lock(self) -> None:
        prompts = iter(["creator", "", "@visible", "yes"])

        def input_fn(_prompt: str) -> str:
            try:
                return next(prompts)
            except StopIteration as error:
                raise EOFError("input closed") from error

        service = OnboardingService(
            self.registry,
            self.launcher,
            input_fn=input_fn,
            output_fn=Mock(),
        )

        with self.assertRaisesRegex(EOFError, "input closed"):
            service.add(Platform.YOUTUBE)

        self.assertIs(service.pending_session, self.session)
        self.session.close.assert_not_called()

    def test_eof_persists_marker_and_blocks_later_launch(self) -> None:
        executable = self.root / "Google Chrome"
        executable.write_text("", encoding="utf-8")
        executable.chmod(0o700)
        process = Mock(pid=99)
        popen = Mock(return_value=process)
        launcher = BrowserLauncher(executable, self.root, popen=popen)
        prompts = iter(["creator", "", "@visible", "yes"])

        def input_fn(_prompt: str) -> str:
            try:
                return next(prompts)
            except StopIteration as error:
                raise EOFError("terminal closed") from error

        service = OnboardingService(
            self.registry,
            launcher,
            input_fn=input_fn,
            output_fn=Mock(),
        )
        with self.assertRaisesRegex(EOFError, "terminal closed"):
            service.add(Platform.YOUTUBE)
        account = self.registry.get("creator")
        marker = profile_ownership_marker_path(
            (self.root / account.profile_ref).resolve()
        )
        self.assertTrue(marker.exists())

        self.assertIsNotNone(service.pending_session)
        service.pending_session._lock.release()
        with self.assertRaises(ProfileBusyError):
            launcher.launch(account, allow_unonboarded=True)

    def test_keyboard_interrupt_persists_marker(self) -> None:
        executable = self.root / "Google Chrome"
        executable.write_text("", encoding="utf-8")
        executable.chmod(0o700)
        launcher = BrowserLauncher(
            executable, self.root, popen=Mock(return_value=Mock(pid=101))
        )
        answers: list[str | BaseException] = [
            "creator",
            "",
            "@visible",
            "yes",
            KeyboardInterrupt(),
        ]

        def input_fn(_prompt: str) -> str:
            answer = answers.pop(0)
            if isinstance(answer, BaseException):
                raise answer
            return answer

        service = OnboardingService(
            self.registry,
            launcher,
            input_fn=input_fn,
            output_fn=Mock(),
        )
        with self.assertRaises(KeyboardInterrupt):
            service.add(Platform.YOUTUBE)
        account = self.registry.get("creator")
        self.assertTrue(
            profile_ownership_marker_path(
                (self.root / account.profile_ref).resolve()
            ).exists()
        )
        service.pending_session._lock.release()

    def test_manual_identity_verification_has_three_outcomes(self) -> None:
        account = Account(
            id="creator",
            platform=Platform.YOUTUBE,
            profile_ref="chrome-profiles/youtube/creator",
            visible_identity="@expected",
        )
        service = OnboardingService(
            self.registry, self.launcher, input_fn=Mock(), output_fn=Mock()
        )

        self.assertEqual(
            service.verify_identity(account, "@expected"),
            IdentityVerification.VERIFIED,
        )
        self.assertEqual(
            service.verify_identity(account, "@wrong"),
            IdentityVerification.WRONG_ACCOUNT,
        )
        self.assertEqual(
            service.verify_identity(account, ""),
            IdentityVerification.REAUTHENTICATION_REQUIRED,
        )


if __name__ == "__main__":
    unittest.main()
