from __future__ import annotations

import json
import os
import tempfile
from dataclasses import dataclass, replace
from enum import StrEnum
from pathlib import Path
from typing import Callable

from social_video_research_controller.browser import (
    BrowserLauncher,
    BrowserSession,
    clear_profile_ownership_marker,
    profile_ownership_marker_path,
)
from social_video_research_controller.config import (
    ACCOUNT_ID_PATTERN,
    load_config_file,
)
from social_video_research_controller.locks import (
    ProfileLockManager,
    is_lock_busy,
)
from social_video_research_controller.models import (
    Account,
    AccountHealth,
    AuthState,
    Platform,
)
from social_video_research_controller.storage import Database


class OnboardingCancelled(RuntimeError):
    pass


class ProfileClosureRequired(RuntimeError):
    pass


class IdentityVerification(StrEnum):
    VERIFIED = "verified"
    WRONG_ACCOUNT = "wrong-account"
    REAUTHENTICATION_REQUIRED = "reauthentication-required"


@dataclass(frozen=True)
class DoctorResult:
    account_id: str
    platform: Platform
    health: AccountHealth
    detail: str
    ownership_marker_present: bool = False


class AccountRegistry:
    def __init__(
        self, config_path: Path, data_directory: Path, database: Database
    ) -> None:
        self.config_path = config_path.expanduser().resolve()
        self.data_directory = data_directory.expanduser().resolve()
        self.database = database

    def load(self) -> tuple[Account, ...]:
        if not self.config_path.exists():
            return ()
        return load_config_file(
            self.config_path, self.data_directory
        ).accounts

    def get(self, account_id: str) -> Account:
        try:
            return next(
                account for account in self.load() if account.id == account_id
            )
        except StopIteration as error:
            raise KeyError(account_id) from error

    def reserve(
        self,
        account_id: str,
        platform: Platform,
        *,
        label: str | None = None,
    ) -> Account:
        if (
            not ACCOUNT_ID_PATTERN.fullmatch(account_id)
            or account_id == "default"
            or account_id.startswith("profile")
        ):
            raise ValueError("account ID must be a safe lowercase local identifier")
        accounts = self.load()
        profile_ref = f"chrome-profiles/{platform.value}/{account_id}"
        for existing in accounts:
            if existing.id == account_id:
                if (
                    existing.platform != platform
                    or existing.profile_ref != profile_ref
                ):
                    raise ValueError(
                        f"account {account_id} cannot change platform or profile"
                    )
                if not existing.onboarded:
                    retried = replace(existing, label=label or existing.label)
                    if retried != existing:
                        self._replace(retried)
                    return retried
                raise ValueError(f"account ID already exists: {account_id}")
            if existing.profile_ref == profile_ref:
                raise ValueError(f"profile already belongs to {existing.id}")
        profile_path = (self.data_directory / profile_ref).resolve()
        profile_path.mkdir(parents=True, exist_ok=True, mode=0o700)
        account = Account(
            id=account_id,
            platform=platform,
            profile_ref=profile_ref,
            label=label or None,
            onboarded=False,
            auth_state=AuthState.UNKNOWN,
        )
        self._write((*accounts, account))
        return account

    def complete_onboarding(
        self, account_id: str, visible_identity: str
    ) -> Account:
        if not visible_identity.strip():
            raise ValueError("visible identity is required")
        current = self.get(account_id)
        updated = replace(
            current,
            visible_identity=visible_identity.strip(),
            onboarded=True,
            auth_state=AuthState.READY,
            onboarded_at=self.database.timestamp(),
        )
        self._replace(updated)
        return updated

    def set_auth_state(
        self, account_id: str, auth_state: AuthState
    ) -> Account:
        updated = replace(self.get(account_id), auth_state=auth_state)
        self._replace(updated)
        return updated

    def set_enabled(self, account_id: str, enabled: bool) -> Account:
        updated = replace(self.get(account_id), enabled=enabled)
        self._replace(updated)
        return updated

    def _replace(self, updated: Account) -> None:
        accounts = tuple(
            updated if account.id == updated.id else account
            for account in self.load()
        )
        self._write(accounts)

    def _write(self, accounts: tuple[Account, ...]) -> None:
        if self.config_path.exists():
            raw = json.loads(self.config_path.read_text(encoding="utf-8"))
            previous_bytes = self.config_path.read_bytes()
            previous_mode = self.config_path.stat().st_mode & 0o777
        else:
            raw = {}
            previous_bytes = None
            previous_mode = 0o600
        raw["accounts"] = [
            {
                "id": account.id,
                "platform": account.platform.value,
                "profile_ref": account.profile_ref,
                **({"label": account.label} if account.label else {}),
                **(
                    {"visible_identity": account.visible_identity}
                    if account.visible_identity
                    else {}
                ),
                "enabled": account.enabled,
                "onboarded": account.onboarded,
                "auth_state": account.auth_state.value,
                **(
                    {"onboarded_at": account.onboarded_at}
                    if account.onboarded_at
                    else {}
                ),
            }
            for account in accounts
        ]
        encoded = (
            json.dumps(raw, indent=2, sort_keys=True) + "\n"
        ).encode("utf-8")
        self._atomic_replace(encoded, 0o600)
        try:
            self.database.synchronize_accounts(accounts)
        except BaseException:
            if previous_bytes is None:
                self.config_path.unlink(missing_ok=True)
            else:
                self._atomic_replace(previous_bytes, previous_mode)
            raise

    def _atomic_replace(self, contents: bytes, mode: int) -> None:
        self.config_path.parent.mkdir(parents=True, exist_ok=True)
        descriptor, temporary_name = tempfile.mkstemp(
            prefix=f".{self.config_path.name}.",
            dir=self.config_path.parent,
        )
        temporary_path = Path(temporary_name)
        try:
            with os.fdopen(descriptor, "wb") as file:
                file.write(contents)
                file.flush()
                os.fsync(file.fileno())
            os.chmod(temporary_path, mode)
            os.replace(temporary_path, self.config_path)
        finally:
            temporary_path.unlink(missing_ok=True)


class OnboardingService:
    def __init__(
        self,
        registry: AccountRegistry,
        launcher: BrowserLauncher,
        *,
        input_fn: Callable[[str], str] = input,
        output_fn: Callable[[str], object] = print,
    ) -> None:
        self.registry = registry
        self.launcher = launcher
        self.input = input_fn
        self.output = output_fn
        self.pending_session: BrowserSession | None = None

    def add(self, platform: Platform) -> Account:
        account_id = self.input("Stable local account ID: ").strip()
        label = self.input("Optional label: ").strip()
        account = self.registry.reserve(account_id, platform, label=label or None)
        session = None
        closure_confirmed = False
        closure_prompted = False
        try:
            session = self.launcher.launch(account, allow_unonboarded=True)
            self.output("Authenticate manually in the opened Chrome window.")
            visible_identity = self.input(
                "Visible handle or channel identity: "
            ).strip()
            confirmed = self.input(
                "Confirm this visible identity [yes/no]: "
            ).strip().lower()
            if confirmed not in {"y", "yes"}:
                raise OnboardingCancelled("account onboarding cancelled")
            if not visible_identity:
                raise OnboardingCancelled("visible identity was not confirmed")
            closure_prompted = True
            self._confirm_profile_closed(session)
            closure_confirmed = True
            completed = self.registry.complete_onboarding(
                account.id, visible_identity
            )
            return completed
        except BaseException:
            if (
                session is not None
                and not closure_confirmed
                and not closure_prompted
            ):
                self._confirm_profile_closed(session)
            raise

    def _confirm_profile_closed(self, session: BrowserSession) -> None:
        self.pending_session = session
        while True:
            confirmed = self.input(
                "Confirm the dedicated profile window is closed [yes/no]: "
            ).strip().lower()
            if confirmed in {"y", "yes"}:
                break
            self.output(
                "The profile remains locked until closure is confirmed."
            )
        if not session.close(manual_closure_confirmed=True):
            self.pending_session = session
            raise ProfileClosureRequired("profile lock could not be released")
        self.pending_session = None

    def verify_identity(
        self, account: Account, visible_identity: str
    ) -> IdentityVerification:
        entered = visible_identity.strip()
        if not entered:
            return IdentityVerification.REAUTHENTICATION_REQUIRED
        if entered == account.visible_identity:
            return IdentityVerification.VERIFIED
        return IdentityVerification.WRONG_ACCOUNT


class AccountDoctor:
    def __init__(
        self,
        data_directory: Path,
        lock_manager: ProfileLockManager | None = None,
    ) -> None:
        self.data_directory = data_directory.expanduser().resolve()
        self.lock_manager = lock_manager or ProfileLockManager()

    def inspect(self, accounts: tuple[Account, ...]) -> tuple[DoctorResult, ...]:
        results: list[DoctorResult] = []
        for account in accounts:
            health, marker_present = self._health(account)
            marker_detail = "; uncertain ownership marker present" if marker_present else ""
            results.append(
                DoctorResult(
                    account.id,
                    account.platform,
                    health,
                    f"{account.id}: {health.value}{marker_detail}",
                    marker_present,
                )
            )
        return tuple(results)

    def _health(self, account: Account) -> tuple[AccountHealth, bool]:
        profile_path = (self.data_directory / account.profile_ref).resolve()
        marker_present = profile_ownership_marker_path(profile_path).is_file()
        if not account.enabled or account.auth_state == AuthState.DISABLED:
            return AccountHealth.DISABLED, marker_present
        if marker_present:
            return AccountHealth.BUSY, marker_present
        if not account.onboarded or not profile_path.is_dir():
            return AccountHealth.UNKNOWN, marker_present
        if account.auth_state == AuthState.REAUTHENTICATION_REQUIRED:
            return AccountHealth.REAUTHENTICATION_REQUIRED, marker_present
        if account.auth_state == AuthState.UNKNOWN:
            return AccountHealth.UNKNOWN, marker_present
        if (
            account.auth_state == AuthState.BUSY
            or self.lock_manager.is_busy(profile_path)
        ):
            return AccountHealth.BUSY, marker_present
        return AccountHealth.READY, marker_present


class ProfileClosureRecovery:
    def __init__(
        self,
        data_directory: Path,
        *,
        input_fn: Callable[[str], str] = input,
        output_fn: Callable[[str], object] = print,
        lock_manager: ProfileLockManager | None = None,
    ) -> None:
        self.data_directory = data_directory.expanduser().resolve()
        self.input = input_fn
        self.output = output_fn
        self.lock_manager = lock_manager or ProfileLockManager()

    def confirm_closed(self, account: Account) -> bool:
        profile_path = (
            self.data_directory / account.profile_ref
        ).resolve()
        expected_profile = (
            self.data_directory
            / "chrome-profiles"
            / account.platform.value
            / account.id
        ).resolve()
        if profile_path != expected_profile:
            raise ValueError("account does not use its dedicated profile path")
        confirmed = self.input(
            "Confirm the dedicated "
            f"{account.platform.value} profile window for {account.id} "
            f"at {profile_path} is closed [yes/no]: "
        ).strip().lower()
        if confirmed not in {"y", "yes"}:
            self.output("Ownership marker retained.")
            return False
        if self.lock_manager.is_busy(profile_path):
            self.output("Profile is busy; ownership marker retained.")
            return False
        if is_lock_busy(self.data_directory / ".review-controller.lock"):
            self.output(
                "Review controller is active; ownership marker retained."
            )
            return False
        marker_existed = profile_ownership_marker_path(profile_path).is_file()
        clear_profile_ownership_marker(profile_path)
        if marker_existed:
            self.output(f"Cleared ownership marker for {account.id}.")
        else:
            self.output(
                f"No ownership marker existed for {account.id}; nothing was cleared."
            )
        return True
