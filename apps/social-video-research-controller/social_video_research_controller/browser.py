from __future__ import annotations

import json
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Protocol

from social_video_research_controller.locks import (
    ProfileBusyError,
    ProfileLock,
    ProfileLockManager,
)
from social_video_research_controller.models import Account, Platform


LOGIN_URLS = {
    Platform.YOUTUBE: "https://accounts.google.com/ServiceLogin?service=youtube",
    Platform.INSTAGRAM: "https://www.instagram.com/accounts/login/",
    Platform.TIKTOK: "https://www.tiktok.com/login",
}
OWNERSHIP_MARKER_NAME = ".avoca-profile-ownership.json"


def profile_ownership_marker_path(profile_path: Path) -> Path:
    return profile_path / OWNERSHIP_MARKER_NAME


def _create_profile_ownership_marker(
    profile_path: Path, account: Account
) -> Path:
    marker_path = profile_ownership_marker_path(profile_path)
    contents = json.dumps(
        {
            "account_id": account.id,
            "platform": account.platform.value,
            "profile_ref": account.profile_ref,
        },
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    try:
        descriptor = os.open(
            marker_path,
            os.O_WRONLY | os.O_CREAT | os.O_EXCL,
            0o600,
        )
    except FileExistsError as error:
        raise ProfileBusyError(
            f"profile ownership is uncertain: {profile_path}"
        ) from error
    try:
        with os.fdopen(descriptor, "wb") as marker:
            marker.write(contents)
            marker.flush()
            os.fsync(marker.fileno())
    except BaseException:
        marker_path.unlink(missing_ok=True)
        raise
    return marker_path


def clear_profile_ownership_marker(profile_path: Path) -> None:
    profile_ownership_marker_path(profile_path).unlink(missing_ok=True)


class ChromeExecutableError(RuntimeError):
    pass


class ProfileUnavailableError(RuntimeError):
    pass


class LauncherProcess(Protocol):
    pid: int

    def poll(self) -> int | None: ...

    def terminate(self) -> None: ...


@dataclass
class BrowserSession:
    account_id: str
    platform: Platform
    profile_path: Path
    process: LauncherProcess
    _lock: ProfileLock
    _ownership_marker: Path

    @property
    def pid(self) -> int:
        return self.process.pid

    @property
    def lock_owned(self) -> bool:
        return self._lock.owned

    def close(
        self,
        *,
        manual_closure_confirmed: bool = False,
        terminate_launcher: bool = False,
    ) -> bool:
        if terminate_launcher:
            self.process.terminate()
        if not manual_closure_confirmed:
            return not self.lock_owned and not self._ownership_marker.exists()
        self._ownership_marker.unlink(missing_ok=True)
        if self.lock_owned:
            self._lock.release()
        return True


class BrowserLauncher:
    def __init__(
        self,
        executable: Path,
        data_directory: Path,
        *,
        popen: Callable[..., LauncherProcess] = subprocess.Popen,
        lock_manager: ProfileLockManager | None = None,
    ) -> None:
        self.executable = executable.expanduser()
        self.data_directory = data_directory.expanduser().resolve()
        self._popen = popen
        self._locks = lock_manager or ProfileLockManager()

    def launch(
        self,
        account: Account,
        *,
        allow_unonboarded: bool = False,
        url: str | None = None,
    ) -> BrowserSession:
        executable = self.executable
        if not executable.is_absolute():
            raise ChromeExecutableError("Chrome executable path must be absolute")
        if not executable.is_file() or not os.access(executable, os.X_OK):
            raise ChromeExecutableError(
                f"Chrome executable is missing or not executable: {executable}"
            )
        profile_path = (self.data_directory / account.profile_ref).resolve()
        expected = (
            self.data_directory
            / "chrome-profiles"
            / account.platform.value
            / account.id
        ).resolve()
        if (
            profile_path != expected
            or not profile_path.is_dir()
            or (not account.onboarded and not allow_unonboarded)
        ):
            raise ProfileUnavailableError(
                f"profile is unavailable for account {account.id}"
            )
        if profile_path.name == "Default" or profile_path.name.startswith(
            "Profile "
        ):
            raise ProfileUnavailableError("Chrome internal profiles are prohibited")
        if profile_ownership_marker_path(profile_path).exists():
            raise ProfileBusyError(
                f"profile ownership is uncertain: {profile_path}"
            )
        profile_lock = self._locks.acquire(profile_path)
        try:
            ownership_marker = _create_profile_ownership_marker(
                profile_path, account
            )
        except BaseException:
            profile_lock.release()
            raise
        try:
            process = self._popen(
                [
                    str(executable),
                    f"--user-data-dir={profile_path}",
                    "--new-window",
                    url or LOGIN_URLS[account.platform],
                ],
                shell=False,
            )
        except BaseException:
            ownership_marker.unlink(missing_ok=True)
            profile_lock.release()
            raise
        return BrowserSession(
            account.id,
            account.platform,
            profile_path,
            process,
            profile_lock,
            ownership_marker,
        )


__all__ = [
    "BrowserLauncher",
    "BrowserSession",
    "ChromeExecutableError",
    "ProfileBusyError",
    "ProfileUnavailableError",
    "clear_profile_ownership_marker",
    "profile_ownership_marker_path",
]
