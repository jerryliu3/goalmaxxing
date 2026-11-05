from __future__ import annotations

import importlib.util
import fcntl
import os
import sqlite3
import sys
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path

from social_video_research_controller.browser import OWNERSHIP_MARKER_NAME
from social_video_research_controller.config import load_config_file
from social_video_research_controller.storage import (
    CURRENT_SCHEMA_VERSION,
    REQUIRED_TABLES,
    Database,
)


class DiagnosticSeverity(StrEnum):
    PASS = "PASS"
    WARN = "WARN"
    FAIL = "FAIL"


@dataclass(frozen=True)
class DiagnosticResult:
    code: str
    severity: DiagnosticSeverity
    detail: str


class SystemDoctor:
    def __init__(
        self,
        data_directory: Path,
        config_path: Path,
        *,
        chrome_executable: Path | None = None,
    ) -> None:
        self.data_directory = data_directory.expanduser().resolve()
        self.config_path = config_path.expanduser().resolve()
        self.chrome_executable = (
            None if chrome_executable is None else chrome_executable.expanduser()
        )

    def inspect(self) -> tuple[DiagnosticResult, ...]:
        results = [
            self._python(),
            self._tk(),
            self._config(),
            self._data_permissions(),
            self._chrome(),
            self._database(),
            self._ownership(),
            self._applescript(),
            self._youtube(),
        ]
        return tuple(results)

    @staticmethod
    def exit_code(results: tuple[DiagnosticResult, ...]) -> int:
        return int(any(item.severity is DiagnosticSeverity.FAIL for item in results))

    @staticmethod
    def _python() -> DiagnosticResult:
        supported = sys.version_info >= (3, 11)
        return DiagnosticResult(
            "python",
            DiagnosticSeverity.PASS if supported else DiagnosticSeverity.FAIL,
            f"Python {sys.version_info.major}.{sys.version_info.minor}",
        )

    @staticmethod
    def _tk() -> DiagnosticResult:
        available = importlib.util.find_spec("tkinter") is not None
        return DiagnosticResult(
            "tk",
            DiagnosticSeverity.PASS if available else DiagnosticSeverity.WARN,
            "Tkinter available"
            if available
            else "Tkinter unavailable; use the --cli review view",
        )

    def _config(self) -> DiagnosticResult:
        if not self.config_path.is_file():
            return DiagnosticResult(
                "config",
                DiagnosticSeverity.FAIL,
                f"Configuration missing: {self.config_path}",
            )
        try:
            config = load_config_file(self.config_path, self.data_directory)
        except (OSError, ValueError) as error:
            return DiagnosticResult(
                "config",
                DiagnosticSeverity.FAIL,
                f"Configuration invalid ({type(error).__name__})",
            )
        if self.chrome_executable is None:
            self.chrome_executable = config.browser.chrome_executable
        readable = os.access(self.config_path, os.R_OK)
        return DiagnosticResult(
            "config",
            DiagnosticSeverity.PASS if readable else DiagnosticSeverity.FAIL,
            "Configuration is valid and readable"
            if readable
            else "Configuration is not readable",
        )

    def _data_permissions(self) -> DiagnosticResult:
        if not self.data_directory.exists():
            return DiagnosticResult(
                "data",
                DiagnosticSeverity.WARN,
                "Data directory does not exist; initialize before use",
            )
        usable = (
            self.data_directory.is_dir()
            and os.access(self.data_directory, os.R_OK | os.W_OK | os.X_OK)
        )
        return DiagnosticResult(
            "data",
            DiagnosticSeverity.PASS if usable else DiagnosticSeverity.FAIL,
            "Data directory permissions are usable"
            if usable
            else "Data directory permissions block application use",
        )

    def _chrome(self) -> DiagnosticResult:
        executable = self.chrome_executable
        usable = bool(
            executable
            and executable.is_absolute()
            and executable.is_file()
            and os.access(executable, os.X_OK)
        )
        return DiagnosticResult(
            "chrome",
            DiagnosticSeverity.PASS if usable else DiagnosticSeverity.FAIL,
            "Configured Chrome executable is available"
            if usable
            else "Configured Chrome executable is missing or not executable",
        )

    def _database(self) -> DiagnosticResult:
        path = self.data_directory / "state.sqlite3"
        if not path.exists():
            return DiagnosticResult(
                "database",
                DiagnosticSeverity.WARN,
                "SQLite database does not exist; initialize before use",
            )
        try:
            database = Database.open_read_only(path)
            try:
                version = database.schema_version
                integrity = database.integrity_check()
                tables = database.table_names()
            finally:
                database.close()
        except (OSError, RuntimeError, sqlite3.DatabaseError) as error:
            return DiagnosticResult(
                "database",
                DiagnosticSeverity.FAIL,
                f"SQLite check failed ({type(error).__name__}); restore a known-good "
                "backup or move the corrupt file aside and run initialize",
            )
        if version != CURRENT_SCHEMA_VERSION:
            return DiagnosticResult(
                "database",
                DiagnosticSeverity.FAIL,
                f"SQLite schema v{version} is unsupported; migrate with this "
                "application or move the file aside and run initialize",
            )
        missing_tables = REQUIRED_TABLES - set(tables)
        if missing_tables:
            return DiagnosticResult(
                "database",
                DiagnosticSeverity.FAIL,
                "SQLite schema is incomplete; missing required tables "
                f"{sorted(missing_tables)}. Restore a known-good backup or move "
                "the file aside and run initialize",
            )
        if integrity != ("ok",):
            return DiagnosticResult(
                "database",
                DiagnosticSeverity.FAIL,
                "SQLite integrity check failed; restore a known-good backup or "
                "move the corrupt file aside and run initialize",
            )
        return DiagnosticResult(
            "database",
            DiagnosticSeverity.PASS,
            f"SQLite schema v{version} and integrity are valid",
        )

    def _ownership(self) -> DiagnosticResult:
        markers = (
            tuple(self.data_directory.glob(f"chrome-profiles/*/*/{OWNERSHIP_MARKER_NAME}"))
            if self.data_directory.exists()
            else ()
        )
        app_lock = self.data_directory / ".review-controller.lock"
        details = []
        if app_lock.exists():
            details.append(
                "application controller lock is active"
                if self._lock_is_held(app_lock)
                else "inactive application lock file exists"
            )
        active_profile_locks = 0
        if self.data_directory.exists():
            active_profile_locks = sum(
                self._lock_is_held(path)
                for path in self.data_directory.glob(
                    "chrome-profiles/*/*/.avoca-profile.lock"
                )
            )
        if active_profile_locks:
            details.append(f"{active_profile_locks} active profile lock(s)")
        if markers:
            details.append(f"{len(markers)} uncertain profile ownership marker(s)")
        if details:
            return DiagnosticResult(
                "ownership",
                DiagnosticSeverity.WARN,
                "; ".join(details)
                + "; confirm actual window closure before recovery",
            )
        return DiagnosticResult(
            "ownership",
            DiagnosticSeverity.PASS,
            "No uncertain profile ownership markers observed",
        )

    @staticmethod
    def _lock_is_held(path: Path) -> bool:
        try:
            descriptor = os.open(path, os.O_RDONLY)
        except OSError:
            return False
        try:
            try:
                fcntl.flock(descriptor, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError:
                return True
            fcntl.flock(descriptor, fcntl.LOCK_UN)
            return False
        finally:
            os.close(descriptor)

    @staticmethod
    def _applescript() -> DiagnosticResult:
        available = Path("/usr/bin/osascript").is_file()
        return DiagnosticResult(
            "applescript",
            DiagnosticSeverity.PASS if available else DiagnosticSeverity.WARN,
            "AppleScript executable available; Automation permission is checked "
            "only when Detect URL is used"
            if available
            else "AppleScript unavailable; manual URL paste remains supported",
        )

    @staticmethod
    def _youtube() -> DiagnosticResult:
        google = importlib.util.find_spec("googleapiclient") is not None
        keyring = importlib.util.find_spec("keyring") is not None
        ready = google and keyring
        return DiagnosticResult(
            "youtube",
            DiagnosticSeverity.PASS if ready else DiagnosticSeverity.WARN,
            "Optional YouTube packages and keyring module are installed; "
            "credentials were not read"
            if ready
            else "Optional YouTube support is not fully installed; core review is ready",
        )

