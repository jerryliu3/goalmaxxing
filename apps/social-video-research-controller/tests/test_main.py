from __future__ import annotations

import json
import random
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from social_video_research_controller.cli import main
from social_video_research_controller.config import load_config_file
from social_video_research_controller.models import Platform
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.storage import Database


class MainTests(unittest.TestCase):
    def test_root_entry_point_exposes_m1_initialization_command(self) -> None:
        app_root = Path(__file__).parent.parent

        result = subprocess.run(
            [sys.executable, str(app_root / "main.py"), "--help"],
            cwd=app_root,
            check=False,
            capture_output=True,
            text=True,
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("initialize", result.stdout)

    def test_initialize_syncs_json_accounts_for_later_planning(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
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
                            },
                            {
                                "id": "disabled-flag",
                                "platform": "youtube",
                                "profile_ref": "chrome-profiles/youtube/disabled-flag",
                                "enabled": False,
                                "onboarded": True,
                                "auth_state": "ready",
                                "visible_identity": "@disabled-flag",
                            },
                            {
                                "id": "disabled-state",
                                "platform": "youtube",
                                "profile_ref": "chrome-profiles/youtube/disabled-state",
                                "onboarded": True,
                                "auth_state": "disabled",
                            },
                            {
                                "id": "reauth",
                                "platform": "youtube",
                                "profile_ref": "chrome-profiles/youtube/reauth",
                                "onboarded": True,
                                "auth_state": "reauthentication_required",
                            },
                            {
                                "id": "busy",
                                "platform": "youtube",
                                "profile_ref": "chrome-profiles/youtube/busy",
                                "onboarded": True,
                                "auth_state": "busy",
                            },
                        ]
                    }
                ),
                encoding="utf-8",
            )

            self.assertEqual(
                main(
                    [
                        "initialize",
                        "--config",
                        str(config_path),
                        "--data-directory",
                        str(root),
                    ]
                ),
                0,
            )
            config = load_config_file(config_path, root)
            database = Database(root / "state.sqlite3")
            self.addCleanup(database.close)
            video_url = "https://www.youtube.com/watch?v=account_registry"

            plan = RunPlanner(
                database,
                config,
                random_source=random.Random(5),
            ).create_run({Platform.YOUTUBE: video_url})

        self.assertEqual([job.account_id for job in plan.jobs], ["ready"])


if __name__ == "__main__":
    unittest.main()
