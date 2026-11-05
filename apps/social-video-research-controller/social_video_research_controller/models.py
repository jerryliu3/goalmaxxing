from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class Platform(StrEnum):
    YOUTUBE = "youtube"
    INSTAGRAM = "instagram"
    TIKTOK = "tiktok"


class AuthState(StrEnum):
    READY = "ready"
    UNKNOWN = "unknown"
    REAUTHENTICATION_REQUIRED = "reauthentication_required"
    BUSY = "busy"
    DISABLED = "disabled"


class JobState(StrEnum):
    PENDING = "pending"
    OPENING = "opening"
    IN_REVIEW = "in_review"
    REVIEW_COMPLETED = "review_completed"
    SKIPPED = "skipped"
    PAUSED = "paused"
    REAUTH_REQUIRED = "reauth_required"
    WRONG_ACCOUNT = "wrong_account"
    FAILED = "failed"


class RunState(StrEnum):
    PENDING = "pending"
    ACTIVE = "active"
    PAUSED = "paused"
    COMPLETED = "completed"


class AccountHealth(StrEnum):
    READY = "ready"
    UNKNOWN = "unknown"
    REAUTHENTICATION_REQUIRED = "reauthentication-required"
    BUSY = "busy"
    DISABLED = "disabled"


@dataclass(frozen=True)
class Account:
    id: str
    platform: Platform
    profile_ref: str
    label: str | None = None
    visible_identity: str | None = None
    enabled: bool = True
    onboarded: bool = True
    auth_state: AuthState = AuthState.READY
    onboarded_at: str | None = None


@dataclass(frozen=True)
class ParsedVideoUrl:
    platform: Platform
    original: str
    canonical: str


@dataclass(frozen=True)
class PlannedJob:
    id: str
    run_id: str
    account_id: str
    platform: Platform
    source_url: str
    canonical_url: str
    position: int
    created_at: str


@dataclass(frozen=True)
class PlatformTarget:
    platform: Platform
    source_url: str
    canonical_url: str
    eligible_count: int
    desired_count: int
    selected_count: int


@dataclass(frozen=True)
class RunPlan:
    id: str
    created_at: str
    targets: tuple[PlatformTarget, ...]
    jobs: tuple[PlannedJob, ...]


@dataclass(frozen=True)
class ReviewJob:
    id: str
    run_id: str
    account_id: str
    platform: Platform
    source_url: str
    canonical_url: str
    position: int
    state: JobState
    created_at: str
    completed_at: str | None = None
    skip_reason: str | None = None
    interrupted: bool = False
    error: str | None = None
    confirmed_original_url: str | None = None
    confirmed_canonical_url: str | None = None
    confirmed_source: str | None = None
    confirmed_at: str | None = None


@dataclass(frozen=True)
class RunSummary:
    selected: int
    reviewed: int
    skipped: int
    pending: int
    reauth_required: int
    wrong_account: int
    failed: int


@dataclass(frozen=True)
class YoutubeOAuthRecord:
    account_id: str
    oauth_ref: str
    scopes: tuple[str, ...]
    channel_id: str
    status: str
    authorized_at: str
    verified_at: str
    updated_at: str


@dataclass(frozen=True)
class ApiAction:
    request_id: str
    account_id: str
    action: str
    target: str
    text: str | None
    rating: str | None
    baseline_rating: str | None
    approval_at: str
    status: str
    remote_id: str | None
    result_rating: str | None
    observation_notes: str | None
    error: str | None
    unknown: bool
    created_at: str
    updated_at: str
