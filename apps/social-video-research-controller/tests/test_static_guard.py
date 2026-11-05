from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from scripts.static_guard import violations


class StaticGuardTests(unittest.TestCase):
    def test_core_runtime_and_sample_config_remain_safe(self) -> None:
        app = Path(__file__).resolve().parents[1]

        completed = subprocess.run(
            [sys.executable, "scripts/static_guard.py"],
            cwd=app,
            capture_output=True,
            text=True,
            check=False,
        )

        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(completed.stdout.strip(), "Static guard passed.")

    def test_rejects_direct_and_dynamic_browser_automation_imports(self) -> None:
        cases = {
            "direct.py": "import playwright\n",
            "from_import.py": "from selenium.webdriver import Chrome\n",
            "importlib_call.py": (
                "import importlib\n"
                "driver = importlib.import_module('playwright.sync_api')\n"
            ),
            "dunder_import.py": "driver = __import__('selenium.webdriver')\n",
        }
        for name, contents in cases.items():
            with self.subTest(name=name):
                root = self._fixture()
                (root / "social_video_research_controller" / name).write_text(
                    contents,
                    encoding="utf-8",
                )

                found = violations(root)

                self.assertTrue(
                    any("forbidden import" in item for item in found),
                    found,
                )

    def test_rejects_forbidden_engagement_methods(self) -> None:
        root = self._fixture()
        (root / "social_video_research_controller" / "actions.py").write_text(
            "class Actions:\n"
            "    def follow(self):\n"
            "        return None\n"
            "actions = Actions()\n"
            "actions.swipe()\n",
            encoding="utf-8",
        )

        found = violations(root)

        self.assertTrue(any("forbidden action follow" in item for item in found))
        self.assertTrue(any("forbidden action call swipe" in item for item in found))

    def test_rejects_secret_like_sample_keys(self) -> None:
        for key in ("password", "access_token", "clientSecret", "api_key"):
            with self.subTest(key=key):
                root = self._fixture(sample={key: "not-a-real-value"})

                found = violations(root)

                self.assertTrue(
                    any("secret-like key" in item for item in found),
                    found,
                )

    def test_approved_optional_youtube_service_remains_allowed(self) -> None:
        root = self._fixture()
        (root / "social_video_research_controller" / "youtube.py").write_text(
            "from googleapiclient.discovery import build\n"
            "class Youtube:\n"
            "    def comment(self):\n"
            "        return build\n",
            encoding="utf-8",
        )

        self.assertEqual(violations(root), ())

    def _fixture(self, *, sample: object | None = None) -> Path:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        package = root / "social_video_research_controller"
        package.mkdir()
        (package / "__init__.py").write_text("", encoding="utf-8")
        (root / "pyproject.toml").write_text(
            "[project]\ndependencies = []\n",
            encoding="utf-8",
        )
        (root / "config.example.json").write_text(
            json.dumps({} if sample is None else sample),
            encoding="utf-8",
        )
        return root


if __name__ == "__main__":
    unittest.main()

