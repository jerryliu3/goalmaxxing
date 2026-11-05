from __future__ import annotations

import json
import os
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from social_video_research_controller.accounts import AccountDoctor, AccountRegistry
from social_video_research_controller.browser import profile_ownership_marker_path
from social_video_research_controller.cli import main
from social_video_research_controller.locks import ProfileLockManager
from social_video_research_controller.models import (
    Account,
    AccountHealth,
    AuthState,
    Platform,
)
from social_video_research_controller.storage import Database


class AccountDoctorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.database = Database(self.root / "state.sqlite3")
        self.addCleanup(self.database.close)
        self.registry = AccountRegistry(
            self.root / "config.json", self.root, self.database
        )

    def _reserve(self, account_id: str, state: AuthState = AuthState.READY) -> Account:
        self.registry.reserve(account_id, Platform.YOUTUBE)
        self.registry.complete_onboarding(account_id, f"@{account_id}")
        return self.registry.set_auth_state(account_id, state)

    def test_reports_all_states_without_mutating_or_launching(self) -> None:
        ready = self._reserve("ready")
        unknown = self._reserve("unknown", AuthState.UNKNOWN)
        reauth = self._reserve(
            "reauth", AuthState.REAUTHENTICATION_REQUIRED
        )
        persisted_busy = self._reserve("persisted-busy", AuthState.BUSY)
        disabled = self._reserve("disabled")
        self.registry.set_enabled(disabled.id, False)
        missing = self._reserve("missing")
        (self.root / missing.profile_ref).rmdir()
        busy = self._reserve("busy")
        lock = ProfileLockManager().acquire(self.root / busy.profile_ref)
        self.addCleanup(lock.release)
        before = self.registry.config_path.read_bytes()

        results = AccountDoctor(self.root).inspect(self.registry.load())

        self.assertEqual(
            {result.account_id: result.health for result in results},
            {
                ready.id: AccountHealth.READY,
                unknown.id: AccountHealth.UNKNOWN,
                reauth.id: AccountHealth.REAUTHENTICATION_REQUIRED,
                persisted_busy.id: AccountHealth.BUSY,
                disabled.id: AccountHealth.DISABLED,
                missing.id: AccountHealth.UNKNOWN,
                busy.id: AccountHealth.BUSY,
            },
        )
        self.assertEqual(self.registry.config_path.read_bytes(), before)

    def test_doctor_cli_prints_readable_results(self) -> None:
        self._reserve("ready")
        output: list[str] = []

        result = main(
            [
                "accounts",
                "doctor",
                "--data-directory",
                str(self.root),
                "--config",
                str(self.registry.config_path),
            ],
            output_fn=output.append,
        )

        self.assertEqual(result, 0)
        self.assertIn("ready: ready", output)

    def test_doctor_uses_only_read_only_busy_probe(self) -> None:
        ready = self._reserve("ready")
        lock_manager = Mock()
        lock_manager.is_busy.return_value = False
        lock_manager.acquire.side_effect = AssertionError(
            "doctor must not acquire an exclusive lock"
        )

        results = AccountDoctor(
            self.root, lock_manager=lock_manager
        ).inspect((ready,))

        self.assertEqual(results[0].health, AccountHealth.READY)
        lock_manager.is_busy.assert_called_once_with(
            (self.root / ready.profile_ref).resolve()
        )
        lock_manager.acquire.assert_not_called()

    def test_doctor_reports_durable_ownership_marker_as_busy_without_mutation(
        self,
    ) -> None:
        pending = self.registry.reserve("pending", Platform.YOUTUBE)
        profile = (self.root / pending.profile_ref).resolve()
        marker = profile_ownership_marker_path(profile)
        marker.write_text("owned", encoding="utf-8")
        before = self._filesystem_snapshot(self.root)

        results = AccountDoctor(self.root).inspect((pending,))

        self.assertEqual(results[0].health, AccountHealth.BUSY)
        self.assertEqual(self._filesystem_snapshot(self.root), before)

    def test_doctor_cli_does_not_mutate_filesystem_registry_or_database(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            profile = root / "chrome-profiles" / "youtube" / "ready"
            profile.mkdir(parents=True)
            config_path = root / "config.json"
            config_path.write_text(
                json.dumps(
                    {
                        "accounts": [
                            {
                                "id": "ready",
                                "platform": "youtube",
                                "profile_ref": "chrome-profiles/youtube/ready",
                                "visible_identity": "@ready",
                                "onboarded": True,
                                "auth_state": "ready",
                            }
                        ]
                    }
                ),
                encoding="utf-8",
            )
            before = self._filesystem_snapshot(root)

            result = main(
                [
                    "accounts",
                    "doctor",
                    "--data-directory",
                    str(root),
                    "--config",
                    str(config_path),
                ],
                output_fn=Mock(),
            )

            self.assertEqual(result, 0)
            self.assertEqual(self._filesystem_snapshot(root), before)
            self.assertFalse((root / "state.sqlite3").exists())
            self.assertFalse((profile / ".avoca-profile.lock").exists())

    def test_doctor_does_not_create_missing_data_directory(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "missing"

            result = main(
                ["accounts", "doctor", "--data-directory", str(root)],
                output_fn=Mock(),
            )

            self.assertEqual(result, 0)
            self.assertFalse(root.exists())

    @staticmethod
    def _filesystem_snapshot(root: Path) -> tuple[tuple[object, ...], ...]:
        return tuple(
            (
                path.relative_to(root).as_posix(),
                path.is_dir(),
                stat.S_IMODE(path.stat().st_mode),
                None if path.is_dir() else path.read_bytes(),
            )
            for path in sorted(root.rglob("*"))
        )


class AccountsCliTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.executable = self.root / "Google Chrome"
        self.executable.write_text("", encoding="utf-8")
        self.executable.chmod(0o700)
        self.config_path = self.root / "config.json"

    @patch("social_video_research_controller.cli.subprocess.Popen")
    def test_accounts_add_command_onboards_account(self, popen: Mock) -> None:
        process = Mock(pid=7)
        popen.return_value = process
        prompts = iter(["creator", "Primary", "@creator", "yes", "yes"])

        result = main(
            [
                "accounts",
                "add",
                "youtube",
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config_path),
                "--chrome-executable",
                str(self.executable),
            ],
            input_fn=lambda _prompt: next(prompts),
            output_fn=Mock(),
        )

        self.assertEqual(result, 0)
        raw = json.loads(self.config_path.read_text(encoding="utf-8"))
        self.assertEqual(raw["accounts"][0]["visible_identity"], "@creator")
        self.assertNotIn("password", raw["accounts"][0])

    def test_set_auth_command_needs_no_input(self) -> None:
        database = Database(self.root / "state.sqlite3")
        registry = AccountRegistry(self.config_path, self.root, database)
        registry.reserve("creator", Platform.YOUTUBE)
        database.close()

        result = main(
            [
                "accounts",
                "set-auth",
                "creator",
                "reauthentication_required",
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config_path),
            ],
            input_fn=Mock(side_effect=AssertionError("must be noninteractive")),
            output_fn=Mock(),
        )

        self.assertEqual(result, 0)
        raw = json.loads(self.config_path.read_text(encoding="utf-8"))
        self.assertEqual(
            raw["accounts"][0]["auth_state"], "reauthentication_required"
        )

    def test_set_auth_accepts_and_prints_hyphenated_reauthentication(self) -> None:
        database = Database(self.root / "state.sqlite3")
        registry = AccountRegistry(self.config_path, self.root, database)
        registry.reserve("creator", Platform.YOUTUBE)
        database.close()
        output: list[str] = []

        result = main(
            [
                "accounts",
                "set-auth",
                "creator",
                "reauthentication-required",
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config_path),
            ],
            input_fn=Mock(side_effect=AssertionError("must be noninteractive")),
            output_fn=output.append,
        )

        self.assertEqual(result, 0)
        self.assertEqual(output, ["creator: reauthentication-required"])
        raw = json.loads(self.config_path.read_text(encoding="utf-8"))
        self.assertEqual(
            raw["accounts"][0]["auth_state"], "reauthentication_required"
        )

    def test_chrome_executable_must_be_absolute(self) -> None:
        prompts = iter(["creator", "", "@creator", "yes"])
        with self.assertRaises(ValueError):
            main(
                [
                    "accounts",
                    "add",
                    "youtube",
                    "--data-directory",
                    str(self.root),
                    "--config",
                    str(self.config_path),
                    "--chrome-executable",
                    "relative/chrome",
                ],
                input_fn=lambda _prompt: next(prompts),
                output_fn=Mock(),
            )

    def test_confirm_closed_requires_affirmation_then_clears_exact_marker(
        self,
    ) -> None:
        database = Database(self.root / "state.sqlite3")
        registry = AccountRegistry(self.config_path, self.root, database)
        account = registry.reserve("creator", Platform.YOUTUBE)
        database.close()
        marker = profile_ownership_marker_path(
            (self.root / account.profile_ref).resolve()
        )
        marker.write_text("owned", encoding="utf-8")

        declined = main(
            [
                "accounts",
                "confirm-closed",
                "creator",
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config_path),
            ],
            input_fn=Mock(return_value="no"),
            output_fn=Mock(),
        )
        self.assertEqual(declined, 1)
        self.assertTrue(marker.exists())

        confirmed = main(
            [
                "accounts",
                "confirm-closed",
                "creator",
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config_path),
            ],
            input_fn=Mock(return_value="yes"),
            output_fn=Mock(),
        )
        self.assertEqual(confirmed, 0)
        self.assertFalse(marker.exists())

    def test_confirm_closed_does_not_clear_another_accounts_marker(self) -> None:
        database = Database(self.root / "state.sqlite3")
        registry = AccountRegistry(self.config_path, self.root, database)
        first = registry.reserve("first", Platform.YOUTUBE)
        second = registry.reserve("second", Platform.YOUTUBE)
        database.close()
        first_marker = profile_ownership_marker_path(
            (self.root / first.profile_ref).resolve()
        )
        second_marker = profile_ownership_marker_path(
            (self.root / second.profile_ref).resolve()
        )
        first_marker.write_text("first", encoding="utf-8")
        second_marker.write_text("second", encoding="utf-8")

        result = main(
            [
                "accounts",
                "confirm-closed",
                "first",
                "--data-directory",
                str(self.root),
                "--config",
                str(self.config_path),
            ],
            input_fn=Mock(return_value="yes"),
            output_fn=Mock(),
        )

        self.assertEqual(result, 0)
        self.assertFalse(first_marker.exists())
        self.assertTrue(second_marker.exists())


if __name__ == "__main__":
    unittest.main()
