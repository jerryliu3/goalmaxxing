from __future__ import annotations

import fcntl
import os
from dataclasses import dataclass
from pathlib import Path
from typing import IO


class ProfileBusyError(RuntimeError):
    pass


def is_lock_busy(lock_path: Path) -> bool:
    try:
        descriptor = os.open(lock_path, os.O_RDONLY)
    except FileNotFoundError:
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


@dataclass
class ProfileLock:
    path: Path
    _file: IO[bytes] | None

    @property
    def owned(self) -> bool:
        return self._file is not None

    def release(self) -> None:
        if self._file is None:
            return
        descriptor = self._file
        try:
            fcntl.flock(descriptor.fileno(), fcntl.LOCK_UN)
        finally:
            self._file = None
            descriptor.close()


class ProfileLockManager:
    def acquire(self, profile_path: Path) -> ProfileLock:
        lock_path = profile_path / ".avoca-profile.lock"
        descriptor = lock_path.open("a+b")
        try:
            fcntl.flock(
                descriptor.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB
            )
        except BlockingIOError as error:
            descriptor.close()
            raise ProfileBusyError(f"profile is busy: {profile_path}") from error
        os.chmod(lock_path, 0o600)
        return ProfileLock(lock_path, descriptor)

    def is_busy(self, profile_path: Path) -> bool:
        return is_lock_busy(profile_path / ".avoca-profile.lock")
