from __future__ import annotations

import json
import re
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Protocol
from uuid import uuid4

from social_video_research_controller.models import (
    Account,
    ApiAction,
    AuthState,
    Platform,
    YoutubeOAuthRecord,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.urls import parse_video_url


READ_SCOPES = ("https://www.googleapis.com/auth/youtube.readonly",)
COMMENT_SCOPES = ("https://www.googleapis.com/auth/youtube.force-ssl",)
RATINGS = {"like", "dislike", "none"}
COMMENT_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{5,255}$")


class ReauthorizationRequired(RuntimeError):
    pass


class DuplicateRequestError(RuntimeError):
    pass


class ActionUnknownError(RuntimeError):
    pass


class AmbiguousWriteTransportError(RuntimeError):
    pass


@dataclass(frozen=True)
class CredentialBundle:
    refresh_token: str | None
    token_uri: str
    client_id: str
    scopes: tuple[str, ...]
    client_secret: str | None = None

    def to_json(self) -> str:
        return json.dumps(
            {
                "refresh_token": self.refresh_token,
                "token_uri": self.token_uri,
                "client_id": self.client_id,
                "client_secret": self.client_secret,
                "scopes": self.scopes,
            },
            separators=(",", ":"),
            sort_keys=True,
        )

    @classmethod
    def from_json(cls, value: str) -> CredentialBundle:
        raw = json.loads(value)
        return cls(
            refresh_token=raw["refresh_token"],
            token_uri=raw["token_uri"],
            client_id=raw["client_id"],
            client_secret=raw.get("client_secret"),
            scopes=tuple(raw["scopes"]),
        )


@dataclass(frozen=True)
class ChannelIdentity:
    channel_id: str
    title: str


@dataclass(frozen=True)
class RatingDiagnostic:
    baseline: str
    after: str
    observation_notes: str | None
    restored: bool


class OAuthFlow(Protocol):
    def authorize(
        self, client_json: Path, scopes: tuple[str, ...]
    ) -> CredentialBundle: ...


class CredentialStore(Protocol):
    def store(self, oauth_ref: str, payload: str) -> None: ...

    def load(self, oauth_ref: str) -> str: ...

    def delete(self, oauth_ref: str) -> None: ...


class YoutubeGateway(Protocol):
    def get_identity(self, credentials: CredentialBundle) -> ChannelIdentity: ...

    def get_parent_video_id(
        self, credentials: CredentialBundle, parent_id: str
    ) -> str | None: ...

    def insert_comment(
        self, credentials: CredentialBundle, video_id: str, text: str
    ) -> str: ...

    def insert_reply(
        self, credentials: CredentialBundle, parent_id: str, text: str
    ) -> str: ...

    def get_rating(
        self, credentials: CredentialBundle, video_id: str
    ) -> str: ...

    def rate(
        self, credentials: CredentialBundle, video_id: str, rating: str
    ) -> None: ...


class ApprovalIO(Protocol):
    def approve(self, payload: str) -> bool: ...

    def tell(self, message: str) -> None: ...

    def observation_notes(self) -> str: ...


class ObservationBrowser(Protocol):
    def open(self, account: Account, url: str) -> None: ...


class YoutubeService:
    def __init__(
        self,
        database: Database,
        *,
        oauth_flow: OAuthFlow,
        credential_store: CredentialStore,
        gateway: YoutubeGateway,
        approval_io: ApprovalIO,
        browser: ObservationBrowser | None = None,
    ) -> None:
        self.database = database
        self.oauth_flow = oauth_flow
        self.credential_store = credential_store
        self.gateway = gateway
        self.approval = approval_io
        self.browser = browser

    def authorize(
        self,
        account_id: str,
        client_json: Path,
        *,
        capability: str,
    ) -> YoutubeOAuthRecord:
        account = self._youtube_account(account_id)
        if (
            not account.enabled
            or not account.onboarded
            or account.auth_state is not AuthState.READY
        ):
            raise ValueError("YouTube OAuth requires a registered ready account")
        if capability not in {"read", "write"}:
            raise ValueError("capability must be read or write")
        scopes = READ_SCOPES if capability == "read" else COMMENT_SCOPES
        credentials = self.oauth_flow.authorize(client_json, scopes)
        if not credentials.refresh_token:
            raise ReauthorizationRequired(
                "Google issued no refresh token; revoke prior consent if needed "
                "and reauthorize with offline access"
            )
        if not set(scopes).issubset(credentials.scopes):
            raise ReauthorizationRequired(
                "Google did not grant all required YouTube scopes; reauthorize"
            )
        identity = self.gateway.get_identity(credentials)
        existing = self.database.youtube_oauth(account_id)
        if existing is not None and existing.channel_id != identity.channel_id:
            raise ValueError(
                "authorized channel does not match the previously verified channel"
            )
        if existing is None:
            payload = (
                f"account={account.id}\nchannel={identity.channel_id}\n"
                f"title={identity.title}"
            )
            if not self.approval.approve(payload):
                raise PermissionError("channel identity was not confirmed")
        oauth_ref = f"youtube:{account.id}:{uuid4()}"
        self.credential_store.store(oauth_ref, credentials.to_json())
        try:
            with self.database.transaction():
                record = self.database.save_youtube_oauth(
                    account.id,
                    oauth_ref=oauth_ref,
                    scopes=credentials.scopes,
                    channel_id=identity.channel_id,
                )
        except BaseException:
            self.credential_store.delete(oauth_ref)
            raise
        if existing is not None and existing.oauth_ref != oauth_ref:
            self.credential_store.delete(existing.oauth_ref)
        return record

    def oauth_status(self, account_id: str) -> YoutubeOAuthRecord:
        record = self.database.youtube_oauth(account_id)
        if record is None:
            raise ReauthorizationRequired("YouTube OAuth authorization is required")
        return record

    def get_rating(self, account_id: str, video: str) -> str:
        video_id, _ = self._video(video)
        credentials, _ = self._credentials(account_id, require_write=False)
        try:
            return self.gateway.get_rating(credentials, video_id)
        except ReauthorizationRequired:
            self.database.set_youtube_oauth_status(
                account_id, "reauthorization_required"
            )
            raise

    def comment(
        self,
        account_id: str,
        video: str,
        text: str,
        *,
        request_id: str,
    ) -> ApiAction | None:
        if not text.strip():
            raise ValueError("comment text must not be blank")
        video_id, _ = self._video(video)
        credentials, oauth = self._credentials(account_id, require_write=True)
        payload = self._approval_payload(
            "top-level-comment",
            account_id,
            oauth.channel_id,
            f"video={video_id}",
            text=text,
        )
        if not self.approval.approve(payload):
            return None
        return self._write(
            request_id=request_id,
            account_id=account_id,
            action="comment",
            target=video_id,
            text=text,
            invoke=lambda: self.gateway.insert_comment(
                credentials, video_id, text
            ),
        )

    def reply(
        self,
        account_id: str,
        video: str,
        parent_id: str,
        text: str,
        *,
        request_id: str,
    ) -> ApiAction | None:
        if not text.strip():
            raise ValueError("reply text must not be blank")
        video_id, _ = self._video(video)
        if not COMMENT_ID_PATTERN.fullmatch(parent_id):
            raise ValueError("invalid YouTube parent comment ID")
        credentials, oauth = self._credentials(account_id, require_write=True)
        parent_video_id = self.gateway.get_parent_video_id(
            credentials, parent_id
        )
        if parent_video_id is None:
            raise ValueError("YouTube parent comment does not exist")
        if parent_video_id != video_id:
            raise ValueError(
                "YouTube parent comment belongs to a different video"
            )
        payload = self._approval_payload(
            "reply",
            account_id,
            oauth.channel_id,
            f"video={video_id}\nparent={parent_id}\n"
            f"verified-parent-video={parent_video_id}",
            text=text,
        )
        if not self.approval.approve(payload):
            return None
        return self._write(
            request_id=request_id,
            account_id=account_id,
            action="reply",
            target=f"{video_id}:{parent_id}",
            text=text,
            invoke=lambda: self.gateway.insert_reply(
                credentials, parent_id, text
            ),
        )

    def test_rating(
        self,
        account_id: str,
        video: str,
        rating: str,
        *,
        request_id: str,
        observe_in_browser: bool = False,
        offer_restore: bool = False,
    ) -> RatingDiagnostic | None:
        if rating not in RATINGS:
            raise ValueError("rating must be like, dislike, or none")
        video_id, canonical_url = self._video(video)
        account = self._youtube_account(account_id)
        credentials, oauth = self._credentials(account_id, require_write=True)
        baseline = self.gateway.get_rating(credentials, video_id)
        self.approval.tell(
            "YouTube documents that videos.rate does not update official "
            "like/dislike counts and cannot prove recommendation equivalence."
        )
        payload = self._approval_payload(
            "rating",
            account_id,
            oauth.channel_id,
            f"video={video_id}",
            rating=rating,
        )
        if not self.approval.approve(payload):
            return None
        self._rate_write(
            request_id=request_id,
            account_id=account_id,
            video_id=video_id,
            rating=rating,
            baseline=baseline,
            credentials=credentials,
        )
        after = self.gateway.get_rating(credentials, video_id)
        self.database.complete_api_action(
            request_id, status="succeeded", result_rating=after
        )
        notes = None
        if observe_in_browser:
            if self.browser is None:
                raise ValueError("browser observation is unavailable")
            self.browser.open(account, canonical_url)
            notes = self.approval.observation_notes()
            self.database.record_api_action_observation(request_id, notes)
        restored = False
        if offer_restore and baseline != rating:
            restore_payload = self._approval_payload(
                "restore-rating",
                account_id,
                oauth.channel_id,
                f"video={video_id}",
                rating=baseline,
            )
            if self.approval.approve(restore_payload):
                self._rate_write(
                    request_id=f"{request_id}:restore",
                    account_id=account_id,
                    video_id=video_id,
                    rating=baseline,
                    baseline=after,
                    credentials=credentials,
                    action="restore_rating",
                )
                self.database.complete_api_action(
                    f"{request_id}:restore",
                    status="succeeded",
                    result_rating=baseline,
                )
                restored = True
        return RatingDiagnostic(baseline, after, notes, restored)

    def _rate_write(
        self,
        *,
        request_id: str,
        account_id: str,
        video_id: str,
        rating: str,
        baseline: str,
        credentials: CredentialBundle,
        action: str = "rate",
    ) -> ApiAction:
        return self._write(
            request_id=request_id,
            account_id=account_id,
            action=action,
            target=video_id,
            rating=rating,
            baseline_rating=baseline,
            invoke=lambda: self.gateway.rate(credentials, video_id, rating),
        )

    def _write(
        self,
        *,
        request_id: str,
        account_id: str,
        action: str,
        target: str,
        invoke: Callable[[], str | None],
        text: str | None = None,
        rating: str | None = None,
        baseline_rating: str | None = None,
    ) -> ApiAction:
        if not request_id.strip():
            raise ValueError("request ID is required")
        try:
            self.database.create_api_action(
                request_id=request_id,
                account_id=account_id,
                action=action,
                target=target,
                text=text,
                rating=rating,
                baseline_rating=baseline_rating,
            )
        except sqlite3.IntegrityError as error:
            raise DuplicateRequestError(
                f"request {request_id} already exists and will not be replayed"
            ) from error
        try:
            remote_id = invoke()
        except (
            AmbiguousWriteTransportError,
            TimeoutError,
            ConnectionError,
        ) as error:
            self.database.complete_api_action(
                request_id,
                status="unknown",
                error=type(error).__name__,
                unknown=True,
            )
            raise ActionUnknownError(
                "write result is UNKNOWN; inspect the account state before "
                "creating a new request"
            ) from error
        except ReauthorizationRequired as error:
            self.database.complete_api_action(
                request_id, status="failed", error=str(error)
            )
            self.database.set_youtube_oauth_status(
                account_id, "reauthorization_required"
            )
            raise
        except BaseException as error:
            self.database.complete_api_action(
                request_id, status="failed", error=str(error)
            )
            raise
        return self.database.complete_api_action(
            request_id, status="succeeded", remote_id=remote_id
        )

    def _credentials(
        self, account_id: str, *, require_write: bool
    ) -> tuple[CredentialBundle, YoutubeOAuthRecord]:
        self._youtube_account(account_id)
        oauth = self.oauth_status(account_id)
        if oauth.status != "ready":
            raise ReauthorizationRequired("YouTube OAuth reauthorization is required")
        if require_write and not set(COMMENT_SCOPES).issubset(oauth.scopes):
            raise ReauthorizationRequired(
                "reauthorize this account with write capability"
            )
        try:
            credentials = CredentialBundle.from_json(
                self.credential_store.load(oauth.oauth_ref)
            )
        except (KeyError, ValueError, TypeError, json.JSONDecodeError) as error:
            self.database.set_youtube_oauth_status(
                account_id, "reauthorization_required"
            )
            raise ReauthorizationRequired(
                "stored credentials are unavailable; reauthorize the account"
            ) from error
        if not credentials.refresh_token:
            self.database.set_youtube_oauth_status(
                account_id, "reauthorization_required"
            )
            raise ReauthorizationRequired(
                "stored refresh token is unavailable; reauthorize the account"
            )
        return credentials, oauth

    def _youtube_account(self, account_id: str) -> Account:
        account = self.database.get_account(account_id)
        if account.platform is not Platform.YOUTUBE:
            raise ValueError("account must be a registered YouTube account")
        return account

    @staticmethod
    def _video(value: str) -> tuple[str, str]:
        parsed = parse_video_url(value, Platform.YOUTUBE)
        if "/watch?" in parsed.canonical:
            video_id = parsed.canonical.split("v=", 1)[1]
        else:
            video_id = parsed.canonical.rstrip("/").rsplit("/", 1)[1]
        return video_id, parsed.canonical

    @staticmethod
    def _approval_payload(
        action: str,
        account_id: str,
        channel_id: str,
        target: str,
        *,
        text: str | None = None,
        rating: str | None = None,
    ) -> str:
        values = [
            f"action={action}",
            f"account={account_id}",
            f"channel={channel_id}",
            target,
        ]
        if text is not None:
            values.append(f"text={text}")
        if rating is not None:
            values.append(f"rating={rating}")
        return "\n".join(values)
