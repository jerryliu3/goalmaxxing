from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from social_video_research_controller.config import (
    ConfigError,
    load_config,
    load_config_file,
)
from social_video_research_controller.models import Platform


class ConfigTests(unittest.TestCase):
    def test_defaults_match_safe_m1_behavior(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            config = load_config({}, Path(directory))

        self.assertEqual((config.selection.minimum, config.selection.maximum), (10, 20))
        self.assertEqual(config.browser.kind, "native_chrome")
        self.assertEqual(config.browser.maximum_open_profiles, 1)
        self.assertEqual(config.controller.placement, "floating")
        self.assertEqual(config.controller.url_capture, "confirmation_paste")
        self.assertEqual(
            config.short_form.enabled_platforms,
            (Platform.INSTAGRAM, Platform.TIKTOK),
        )
        self.assertEqual(config.short_form.maximum_per_account, 3)
        self.assertFalse(config.engagement.automatic)
        self.assertFalse(config.analysis.enabled)
        self.assertEqual(config.network.connection, "system")
        self.assertFalse(config.network.preflight)

    def test_rejects_unsafe_or_contradictory_values(self) -> None:
        unsafe_configs = (
            {"engagement": {"automatic": True}},
            {"analysis": {"enabled": True}},
            {"browser": {"kind": "playwright"}},
            {"browser": {"maximum_open_profiles": 2}},
            {"selection": {"minimum": 20, "maximum": 10}},
            {"short_form": {"maximum_per_account": 1}},
            {"short_form": {"maximum_per_account": 6}},
            {"network": {"connection": "vpn"}},
            {"network": {"preflight": True}},
            {
                "accounts": [
                    {
                        "id": "one",
                        "platform": "youtube",
                        "profile_ref": "one",
                        "password": "secret",
                    }
                ]
            },
        )
        with tempfile.TemporaryDirectory() as directory:
            for value in unsafe_configs:
                with self.subTest(value=value):
                    with self.assertRaises(ConfigError):
                        load_config(value, Path(directory))

    def test_rejects_duplicate_or_escaping_profile_refs(self) -> None:
        duplicate = {
            "accounts": [
                {"id": "one", "platform": "youtube", "profile_ref": "profiles/a"},
                {"id": "two", "platform": "instagram", "profile_ref": "profiles/a"},
            ]
        }
        escaping = {
            "accounts": [
                {"id": "one", "platform": "youtube", "profile_ref": "../outside"}
            ]
        }
        with tempfile.TemporaryDirectory() as directory:
            for value in (duplicate, escaping):
                with self.subTest(value=value):
                    with self.assertRaises(ConfigError):
                        load_config(value, Path(directory))

    def test_loads_json_configuration_file(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "config.json"
            path.write_text(
                json.dumps({"selection": {"minimum": 4, "maximum": 8}}),
                encoding="utf-8",
            )

            config = load_config_file(path, root)

        self.assertEqual((config.selection.minimum, config.selection.maximum), (4, 8))

    def test_rejects_non_boolean_account_flags(self) -> None:
        for field in ("enabled", "onboarded"):
            for value in ("false", 0, 1, None, [], {}):
                with self.subTest(field=field, value=value):
                    raw = {
                        "accounts": [
                            {
                                "id": "one",
                                "platform": "youtube",
                                "profile_ref": "profiles/one",
                                field: value,
                            }
                        ]
                    }
                    with tempfile.TemporaryDirectory() as directory:
                        with self.assertRaises(ConfigError):
                            load_config(raw, Path(directory))

    def test_m2_chrome_executable_is_an_absolute_configured_path(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            config = load_config(
                {"browser": {"chrome_executable": "/Applications/Chrome Test"}},
                Path(directory),
            )
            self.assertEqual(
                config.browser.chrome_executable,
                Path("/Applications/Chrome Test"),
            )
            with self.assertRaises(ConfigError):
                load_config(
                    {"browser": {"chrome_executable": "relative/chrome"}},
                    Path(directory),
                )

    def test_rejects_all_sensitive_account_field_names(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            for field in ("cookie", "otp", "mfa_backup_code", "oauth"):
                with self.subTest(field=field):
                    with self.assertRaises(ConfigError):
                        load_config(
                            {
                                "accounts": [
                                    {
                                        "id": "one",
                                        "platform": "youtube",
                                        "profile_ref": "profiles/one",
                                        field: "unsafe",
                                    }
                                ]
                            },
                            Path(directory),
                        )

    def test_validation_errors_do_not_refer_to_stale_m1_milestone(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            for raw in (
                {"browser": {"kind": "playwright"}},
                {"browser": {"maximum_open_profiles": 2}},
                {"controller": {"placement": "docked"}},
                {"analysis": {"enabled": True}},
                {"network": {"preflight": True}},
            ):
                with self.subTest(raw=raw):
                    with self.assertRaises(ConfigError) as raised:
                        load_config(raw, Path(directory))
                    self.assertNotIn("M1", str(raised.exception))


if __name__ == "__main__":
    unittest.main()
