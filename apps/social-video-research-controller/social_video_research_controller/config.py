from __future__ import annotations

import json
import os
import re
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping, Sequence

from social_video_research_controller.models import Account, AuthState, Platform


class ConfigError(ValueError):
    pass


DEFAULT_CHROME_EXECUTABLE = Path(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
)
ACCOUNT_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


@dataclass(frozen=True)
class SelectionConfig:
    minimum: int = 10
    maximum: int = 20


@dataclass(frozen=True)
class BrowserConfig:
    kind: str = "native_chrome"
    maximum_open_profiles: int = 1
    chrome_executable: Path = DEFAULT_CHROME_EXECUTABLE


@dataclass(frozen=True)
class ControllerConfig:
    placement: str = "floating"
    url_capture: str = "confirmation_paste"
    topmost: bool = False


@dataclass(frozen=True)
class ShortFormConfig:
    enabled_platforms: tuple[Platform, ...] = (
        Platform.INSTAGRAM,
        Platform.TIKTOK,
    )
    maximum_per_account: int = 3


@dataclass(frozen=True)
class EngagementConfig:
    automatic: bool = False


@dataclass(frozen=True)
class AnalysisConfig:
    enabled: bool = False


@dataclass(frozen=True)
class NetworkConfig:
    connection: str = "system"
    preflight: bool = False


@dataclass(frozen=True)
class AppConfig:
    data_directory: Path
    selection: SelectionConfig
    browser: BrowserConfig
    controller: ControllerConfig
    short_form: ShortFormConfig
    engagement: EngagementConfig
    analysis: AnalysisConfig
    network: NetworkConfig
    accounts: tuple[Account, ...]


def _section(raw: Mapping[str, object], name: str) -> Mapping[str, object]:
    value = raw.get(name, {})
    if not isinstance(value, Mapping):
        raise ConfigError(f"{name} must be an object")
    return value


def _reject_unknown(
    section_name: str, values: Mapping[str, object], allowed: set[str]
) -> None:
    unknown = set(values) - allowed
    if unknown:
        raise ConfigError(f"unknown {section_name} settings: {sorted(unknown)}")


def _contains_secret_field(value: Mapping[str, object]) -> bool:
    unsafe_parts = (
        "password",
        "secret",
        "token",
        "credential",
        "api_key",
        "apikey",
        "cookie",
        "otp",
        "mfa",
        "oauth",
    )
    return any(any(part in key.lower() for part in unsafe_parts) for key in value)


def _account_boolean(
    value: Mapping[str, object], name: str, *, default: bool
) -> bool:
    field = value.get(name, default)
    if type(field) is not bool:
        raise ConfigError(f"account {name} must be a boolean")
    return field


def _load_accounts(
    value: object,
    data_directory: Path,
) -> tuple[Account, ...]:
    if value is None:
        return ()
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)):
        raise ConfigError("accounts must be a list")
    accounts: list[Account] = []
    profile_paths: set[Path] = set()
    account_ids: set[str] = set()
    resolved_data_directory = data_directory.expanduser().resolve()
    for raw_account in value:
        if not isinstance(raw_account, Mapping):
            raise ConfigError("each account must be an object")
        if _contains_secret_field(raw_account):
            raise ConfigError("account configuration must not contain secrets")
        _reject_unknown(
            "account",
            raw_account,
            {
                "id",
                "platform",
                "profile_ref",
                "label",
                "visible_identity",
                "enabled",
                "onboarded",
                "auth_state",
                "onboarded_at",
            },
        )
        try:
            account_id = str(raw_account["id"])
            platform = Platform(str(raw_account["platform"]))
            profile_ref = str(raw_account["profile_ref"])
            auth_state = AuthState(str(raw_account.get("auth_state", "unknown")))
        except (KeyError, ValueError) as error:
            raise ConfigError(f"invalid account: {error}") from error
        if (
            not ACCOUNT_ID_PATTERN.fullmatch(account_id)
            or account_id == "default"
            or account_id.startswith("profile")
        ):
            raise ConfigError("account ID must be a safe lowercase local identifier")
        if account_id in account_ids:
            raise ConfigError("account ids must be unique")
        expected_profile_ref = (
            f"chrome-profiles/{platform.value}/{account_id}"
        )
        if profile_ref != expected_profile_ref:
            raise ConfigError(
                "profile refs must use chrome-profiles/<platform>/<account_id>"
            )
        resolved_profile = (resolved_data_directory / profile_ref).resolve()
        if resolved_profile in profile_paths:
            raise ConfigError("profile refs may not be reused")
        onboarded = _account_boolean(
            raw_account, "onboarded", default=False
        )
        enabled = _account_boolean(raw_account, "enabled", default=True)
        visible_identity = (
            str(raw_account["visible_identity"]).strip()
            if raw_account.get("visible_identity") is not None
            else None
        )
        if onboarded and auth_state is AuthState.READY and not visible_identity:
            raise ConfigError(
                "ready onboarded accounts require a verified visible identity"
            )
        account_ids.add(account_id)
        profile_paths.add(resolved_profile)
        accounts.append(
            Account(
                id=account_id,
                platform=platform,
                profile_ref=str(resolved_profile.relative_to(resolved_data_directory)),
                label=(
                    str(raw_account["label"])
                    if raw_account.get("label") is not None
                    else None
                ),
                visible_identity=visible_identity,
                enabled=enabled,
                onboarded=onboarded,
                auth_state=auth_state,
                onboarded_at=(
                    str(raw_account["onboarded_at"])
                    if raw_account.get("onboarded_at") is not None
                    else None
                ),
            )
        )
    return tuple(accounts)


def load_config(raw: Mapping[str, object], data_directory: Path) -> AppConfig:
    allowed_root = {
        "selection",
        "browser",
        "controller",
        "short_form",
        "engagement",
        "analysis",
        "network",
        "accounts",
    }
    _reject_unknown("root", raw, allowed_root)

    selection_raw = _section(raw, "selection")
    _reject_unknown("selection", selection_raw, {"minimum", "maximum"})
    selection = SelectionConfig(
        minimum=int(selection_raw.get("minimum", 10)),
        maximum=int(selection_raw.get("maximum", 20)),
    )
    if selection.minimum < 0 or selection.minimum > selection.maximum:
        raise ConfigError("selection minimum must be non-negative and at most maximum")

    browser_raw = _section(raw, "browser")
    _reject_unknown(
        "browser",
        browser_raw,
        {"kind", "maximum_open_profiles", "chrome_executable"},
    )
    browser = BrowserConfig(
        kind=str(browser_raw.get("kind", "native_chrome")),
        maximum_open_profiles=int(browser_raw.get("maximum_open_profiles", 1)),
        chrome_executable=Path(
            str(
                browser_raw.get(
                    "chrome_executable", DEFAULT_CHROME_EXECUTABLE
                )
            )
        ).expanduser(),
    )
    if browser.kind != "native_chrome":
        raise ConfigError("only native Chrome is supported")
    if browser.maximum_open_profiles != 1:
        raise ConfigError("at most one open profile is permitted")
    if not browser.chrome_executable.is_absolute():
        raise ConfigError("Chrome executable path must be absolute")

    controller_raw = _section(raw, "controller")
    _reject_unknown(
        "controller",
        controller_raw,
        {"placement", "url_capture", "topmost"},
    )
    controller = ControllerConfig(
        placement=str(controller_raw.get("placement", "floating")),
        url_capture=str(
            controller_raw.get("url_capture", "confirmation_paste")
        ),
        topmost=bool(controller_raw.get("topmost", False)),
    )
    if (
        controller.placement != "floating"
        or controller.url_capture != "confirmation_paste"
    ):
        raise ConfigError("the floating confirmation/paste controller is required")

    short_form_raw = _section(raw, "short_form")
    _reject_unknown(
        "short_form",
        short_form_raw,
        {"enabled_platforms", "maximum_per_account"},
    )
    try:
        enabled_platforms = tuple(
            Platform(str(platform))
            for platform in short_form_raw.get(
                "enabled_platforms", ("instagram", "tiktok")
            )
        )
    except (TypeError, ValueError) as error:
        raise ConfigError("invalid short-form platform") from error
    short_form = ShortFormConfig(
        enabled_platforms=enabled_platforms,
        maximum_per_account=int(short_form_raw.get("maximum_per_account", 3)),
    )
    if (
        set(short_form.enabled_platforms)
        - {Platform.INSTAGRAM, Platform.TIKTOK}
    ):
        raise ConfigError("short-form is supported only for Instagram and TikTok")
    if not 2 <= short_form.maximum_per_account <= 5:
        raise ConfigError("short-form maximum must be between 2 and 5")

    engagement_raw = _section(raw, "engagement")
    _reject_unknown("engagement", engagement_raw, {"automatic"})
    engagement = EngagementConfig(bool(engagement_raw.get("automatic", False)))
    if engagement.automatic:
        raise ConfigError("automatic engagement is prohibited")

    analysis_raw = _section(raw, "analysis")
    _reject_unknown("analysis", analysis_raw, {"enabled"})
    analysis = AnalysisConfig(bool(analysis_raw.get("enabled", False)))
    if analysis.enabled:
        raise ConfigError("AI analysis is disabled")

    network_raw = _section(raw, "network")
    _reject_unknown("network", network_raw, {"connection", "preflight"})
    network = NetworkConfig(
        connection=str(network_raw.get("connection", "system")),
        preflight=bool(network_raw.get("preflight", False)),
    )
    if network != NetworkConfig():
        raise ConfigError("system networking without preflight is required")

    return AppConfig(
        data_directory=data_directory.expanduser().resolve(),
        selection=selection,
        browser=browser,
        controller=controller,
        short_form=short_form,
        engagement=engagement,
        analysis=analysis,
        network=network,
        accounts=_load_accounts(raw.get("accounts"), data_directory),
    )


def load_config_file(path: Path, data_directory: Path) -> AppConfig:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ConfigError(f"unable to load configuration: {error}") from error
    if not isinstance(raw, Mapping):
        raise ConfigError("configuration root must be an object")
    return load_config(raw, data_directory)


def install_canonical_config(
    source_path: Path,
    canonical_path: Path,
    data_directory: Path,
) -> AppConfig:
    source = source_path.expanduser().resolve()
    canonical = canonical_path.expanduser().resolve()
    config = load_config_file(source, data_directory)
    _atomic_config_replace(canonical, source.read_bytes())
    return config


def install_default_config(
    canonical_path: Path, data_directory: Path
) -> AppConfig:
    config = load_config({}, data_directory)
    _atomic_config_replace(
        canonical_path.expanduser().resolve(), b"{}\n"
    )
    return config


def _atomic_config_replace(canonical: Path, contents: bytes) -> None:
    canonical.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{canonical.name}.", dir=canonical.parent
    )
    temporary_path = Path(temporary_name)
    try:
        with os.fdopen(descriptor, "wb") as file:
            file.write(contents)
            file.flush()
            os.fsync(file.fileno())
        os.chmod(temporary_path, 0o600)
        os.replace(temporary_path, canonical)
    finally:
        temporary_path.unlink(missing_ok=True)
