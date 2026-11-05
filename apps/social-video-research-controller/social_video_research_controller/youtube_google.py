from __future__ import annotations

import socket
import ssl
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from social_video_research_controller.youtube import (
    AmbiguousWriteTransportError,
    ChannelIdentity,
    CredentialBundle,
    ReauthorizationRequired,
)


class OptionalYoutubeDependencyError(RuntimeError):
    pass


@dataclass(frozen=True)
class OptionalYoutubeDependencies:
    installed_app_flow: Any
    credentials: Any
    build: Callable[..., Any]
    refresh_error: type[BaseException]
    transport_error: type[BaseException]
    http_error: type[BaseException]
    keyring: Any
    httplib2_error: type[BaseException] = OSError


def load_optional_dependencies() -> OptionalYoutubeDependencies:
    try:
        import keyring
        from httplib2 import HttpLib2Error
        from google.auth.exceptions import RefreshError, TransportError
        from google.oauth2.credentials import Credentials
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
        from googleapiclient.errors import HttpError
    except (ImportError, ModuleNotFoundError) as error:
        raise OptionalYoutubeDependencyError(
            "YouTube API support is optional. Install it with "
            "pip install -e '.[youtube]' and retry this YouTube command."
        ) from error
    return OptionalYoutubeDependencies(
        installed_app_flow=InstalledAppFlow,
        credentials=Credentials,
        build=build,
        refresh_error=RefreshError,
        transport_error=TransportError,
        http_error=HttpError,
        httplib2_error=HttpLib2Error,
        keyring=keyring,
    )


class InstalledAppOAuth:
    def __init__(self, dependencies: OptionalYoutubeDependencies) -> None:
        self.dependencies = dependencies

    def authorize(
        self, client_json: Path, scopes: tuple[str, ...]
    ) -> CredentialBundle:
        flow = self.dependencies.installed_app_flow.from_client_secrets_file(
            str(client_json.expanduser().resolve()),
            scopes=list(scopes),
        )
        credentials = flow.run_local_server(
            port=0,
            access_type="offline",
            prompt="consent",
        )
        return CredentialBundle(
            refresh_token=credentials.refresh_token,
            token_uri=credentials.token_uri,
            client_id=credentials.client_id,
            client_secret=credentials.client_secret,
            scopes=tuple(credentials.scopes or ()),
        )


class KeyringCredentialStore:
    SERVICE_NAME = "avoca-social-video-research-controller"

    def __init__(self, dependencies: OptionalYoutubeDependencies) -> None:
        self.keyring = dependencies.keyring

    def store(self, oauth_ref: str, payload: str) -> None:
        self.keyring.set_password(self.SERVICE_NAME, oauth_ref, payload)

    def load(self, oauth_ref: str) -> str:
        value = self.keyring.get_password(self.SERVICE_NAME, oauth_ref)
        if value is None:
            raise KeyError(oauth_ref)
        return str(value)

    def delete(self, oauth_ref: str) -> None:
        try:
            self.keyring.delete_password(self.SERVICE_NAME, oauth_ref)
        except self.keyring.errors.PasswordDeleteError:
            return


class GoogleYoutubeGateway:
    MAX_PARENT_LOOKUPS = 10

    def __init__(self, dependencies: OptionalYoutubeDependencies) -> None:
        self.dependencies = dependencies

    def get_identity(self, credentials: CredentialBundle) -> ChannelIdentity:
        response = self._execute(
            credentials,
            lambda youtube: youtube.channels()
            .list(part="snippet", mine=True)
            .execute(),
        )
        items = response.get("items", [])
        if len(items) != 1:
            raise ReauthorizationRequired(
                "authorized Google identity has no unique YouTube channel"
            )
        return ChannelIdentity(
            channel_id=str(items[0]["id"]),
            title=str(items[0]["snippet"]["title"]),
        )

    def get_parent_video_id(
        self, credentials: CredentialBundle, parent_id: str
    ) -> str | None:
        current_id = parent_id
        seen: set[str] = set()
        for _ in range(self.MAX_PARENT_LOOKUPS):
            if current_id in seen:
                return None
            seen.add(current_id)
            response = self._execute(
                credentials,
                lambda youtube, comment_id=current_id: youtube.comments()
                .list(part="snippet", id=comment_id)
                .execute(),
            )
            items = response.get("items", [])
            if len(items) != 1:
                return None
            snippet = items[0].get("snippet", {})
            video_id = snippet.get("videoId")
            if video_id:
                return str(video_id)
            next_parent = snippet.get("parentId")
            if not next_parent:
                return None
            current_id = str(next_parent)
        return None

    def insert_comment(
        self, credentials: CredentialBundle, video_id: str, text: str
    ) -> str:
        response = self._execute(
            credentials,
            lambda youtube: youtube.commentThreads()
            .insert(
                part="snippet",
                body={
                    "snippet": {
                        "videoId": video_id,
                        "topLevelComment": {
                            "snippet": {"textOriginal": text}
                        },
                    }
                },
            )
            .execute(),
            is_write=True,
        )
        return str(response["id"])

    def insert_reply(
        self, credentials: CredentialBundle, parent_id: str, text: str
    ) -> str:
        response = self._execute(
            credentials,
            lambda youtube: youtube.comments()
            .insert(
                part="snippet",
                body={
                    "snippet": {
                        "parentId": parent_id,
                        "textOriginal": text,
                    }
                },
            )
            .execute(),
            is_write=True,
        )
        return str(response["id"])

    def get_rating(
        self, credentials: CredentialBundle, video_id: str
    ) -> str:
        response = self._execute(
            credentials,
            lambda youtube: youtube.videos()
            .getRating(id=video_id)
            .execute(),
        )
        items = response.get("items", [])
        if len(items) != 1:
            raise ValueError("YouTube returned no rating for the exact video")
        return str(items[0]["rating"])

    def rate(
        self, credentials: CredentialBundle, video_id: str, rating: str
    ) -> None:
        self._execute(
            credentials,
            lambda youtube: youtube.videos()
            .rate(id=video_id, rating=rating)
            .execute(),
            is_write=True,
        )

    def _execute(
        self,
        credentials: CredentialBundle,
        operation: Callable[[Any], Any],
        *,
        is_write: bool = False,
    ) -> Any:
        google_credentials = self.dependencies.credentials(
            token=None,
            refresh_token=credentials.refresh_token,
            token_uri=credentials.token_uri,
            client_id=credentials.client_id,
            client_secret=credentials.client_secret,
            scopes=list(credentials.scopes),
        )
        youtube = self.dependencies.build(
            "youtube",
            "v3",
            credentials=google_credentials,
            cache_discovery=False,
        )
        try:
            return operation(youtube)
        except self.dependencies.refresh_error as error:
            raise ReauthorizationRequired(
                "YouTube credentials were revoked or expired; reauthorize"
            ) from error
        except self.dependencies.http_error as error:
            status = int(getattr(error.resp, "status", 0))
            if is_write and (
                status == 0 or status in {408, 429} or status >= 500
            ):
                raise AmbiguousWriteTransportError(
                    "YouTube write transport outcome is uncertain"
                ) from error
            raise
        except (
            self.dependencies.transport_error,
            self.dependencies.httplib2_error,
            TimeoutError,
            socket.timeout,
            ssl.SSLError,
            ConnectionError,
            OSError,
        ) as error:
            if is_write:
                raise AmbiguousWriteTransportError(
                    "YouTube write transport outcome is uncertain"
                ) from error
            raise
