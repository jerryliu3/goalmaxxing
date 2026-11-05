from __future__ import annotations

import json
import tempfile
import unittest
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from social_video_research_controller.models import Account, AuthState, Platform
from social_video_research_controller.storage import Database
from social_video_research_controller.youtube import (
    COMMENT_SCOPES,
    READ_SCOPES,
    ActionUnknownError,
    AmbiguousWriteTransportError,
    ChannelIdentity,
    CredentialBundle,
    DuplicateRequestError,
    ReauthorizationRequired,
    YoutubeService,
)


VIDEO_URL = "https://www.youtube.com/watch?v=abc_123"


def fixed_clock() -> datetime:
    return datetime(2026, 9, 20, 21, 0, tzinfo=timezone.utc)


class FakeOAuthFlow:
    def __init__(self, credentials: CredentialBundle) -> None:
        self.credentials = credentials
        self.calls: list[tuple[Path, tuple[str, ...]]] = []

    def authorize(
        self, client_json: Path, scopes: tuple[str, ...]
    ) -> CredentialBundle:
        self.calls.append((client_json, scopes))
        return self.credentials


class FakeCredentialStore:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def store(self, oauth_ref: str, payload: str) -> None:
        self.values[oauth_ref] = payload

    def load(self, oauth_ref: str) -> str:
        return self.values[oauth_ref]

    def delete(self, oauth_ref: str) -> None:
        self.values.pop(oauth_ref, None)


class FakeGateway:
    def __init__(self) -> None:
        self.identity = ChannelIdentity("channel-1", "Creator Channel")
        self.comments: list[tuple[str, str]] = []
        self.replies: list[tuple[str, str]] = []
        self.rate_calls: list[tuple[str, str]] = []
        self.ratings = ["none"]
        self.error: Exception | None = None
        self.parent_video_id: str | None = "abc_123"

    def _raise(self) -> None:
        if self.error is not None:
            raise self.error

    def get_identity(self, _credentials: CredentialBundle) -> ChannelIdentity:
        self._raise()
        return self.identity

    def get_parent_video_id(
        self, _credentials: CredentialBundle, _parent_id: str
    ) -> str | None:
        self._raise()
        return self.parent_video_id

    def insert_comment(
        self, _credentials: CredentialBundle, video_id: str, text: str
    ) -> str:
        self.comments.append((video_id, text))
        self._raise()
        return "thread-1"

    def insert_reply(
        self, _credentials: CredentialBundle, parent_id: str, text: str
    ) -> str:
        self.replies.append((parent_id, text))
        self._raise()
        return "reply-1"

    def get_rating(
        self, _credentials: CredentialBundle, video_id: str
    ) -> str:
        self._raise()
        return self.ratings.pop(0)

    def rate(
        self, _credentials: CredentialBundle, video_id: str, rating: str
    ) -> None:
        self.rate_calls.append((video_id, rating))
        self._raise()


class FakeApproval:
    def __init__(self, answers: list[bool] | None = None) -> None:
        self.answers = list(answers or [])
        self.payloads: list[str] = []
        self.messages: list[str] = []
        self.notes = "UI showed one additional like"

    def approve(self, payload: str) -> bool:
        self.payloads.append(payload)
        return self.answers.pop(0)

    def tell(self, message: str) -> None:
        self.messages.append(message)

    def observation_notes(self) -> str:
        return self.notes


@dataclass
class FakeBrowser:
    opened: list[tuple[Account, str]]

    def open(self, account: Account, url: str) -> None:
        self.opened.append((account, url))


class YoutubeServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary_directory.cleanup)
        self.root = Path(self.temporary_directory.name)
        self.database = Database(self.root / "state.sqlite3", clock=fixed_clock)
        self.addCleanup(self.database.close)
        self.account = Account(
            "creator",
            Platform.YOUTUBE,
            "chrome-profiles/youtube/creator",
        )
        self.database.add_account(self.account)
        self.store = FakeCredentialStore()
        self.gateway = FakeGateway()

    def service(
        self,
        *,
        credentials: CredentialBundle | None = None,
        approval: FakeApproval | None = None,
        browser: FakeBrowser | None = None,
    ) -> YoutubeService:
        bundle = credentials or CredentialBundle(
            refresh_token="refresh-secret",
            token_uri="https://oauth2.googleapis.com/token",
            client_id="desktop-client",
            scopes=COMMENT_SCOPES,
        )
        return YoutubeService(
            self.database,
            oauth_flow=FakeOAuthFlow(bundle),
            credential_store=self.store,
            gateway=self.gateway,
            approval_io=approval or FakeApproval(),
            browser=browser,
        )

    def authorize(self, service: YoutubeService | None = None) -> YoutubeService:
        selected = service or self.service(approval=FakeApproval([True]))
        selected.authorize(
            "creator",
            self.root / "client.json",
            capability="write",
        )
        return selected

    def test_scope_choice_separates_read_from_comment_and_rating_write(self) -> None:
        read_flow = FakeOAuthFlow(
            CredentialBundle("refresh", "token-uri", "client", READ_SCOPES)
        )
        service = YoutubeService(
            self.database,
            oauth_flow=read_flow,
            credential_store=self.store,
            gateway=self.gateway,
            approval_io=FakeApproval([True]),
        )

        service.authorize("creator", self.root / "client.json", capability="read")

        self.assertEqual(read_flow.calls[0][1], READ_SCOPES)
        self.assertNotEqual(READ_SCOPES, COMMENT_SCOPES)

    def test_oauth_rejects_account_that_is_not_ready(self) -> None:
        self.database.add_account(
            Account(
                "reauth",
                Platform.YOUTUBE,
                "chrome-profiles/youtube/reauth",
                auth_state=AuthState.REAUTHENTICATION_REQUIRED,
            )
        )

        with self.assertRaises(ValueError):
            self.service().authorize(
                "reauth", self.root / "client.json", capability="read"
            )

    def test_authorization_requires_refresh_token_and_persists_no_false_ready(self) -> None:
        service = self.service(
            credentials=CredentialBundle(
                refresh_token=None,
                token_uri="token-uri",
                client_id="client",
                scopes=READ_SCOPES,
            ),
            approval=FakeApproval([True]),
        )

        with self.assertRaises(ReauthorizationRequired):
            service.authorize(
                "creator", self.root / "client.json", capability="read"
            )

        self.assertEqual(self.store.values, {})
        self.assertIsNone(self.database.youtube_oauth("creator"))

    def test_identity_mismatch_or_decline_stores_nothing(self) -> None:
        self.database.save_youtube_oauth(
            "creator",
            oauth_ref="old-ref",
            scopes=READ_SCOPES,
            channel_id="expected-channel",
        )
        self.gateway.identity = ChannelIdentity("wrong-channel", "Wrong")

        with self.assertRaises(ValueError):
            self.service(approval=FakeApproval([True])).authorize(
                "creator", self.root / "client.json", capability="write"
            )

        self.assertEqual(self.store.values, {})
        self.assertEqual(
            self.database.youtube_oauth("creator").oauth_ref, "old-ref"
        )

        self.database.clear_youtube_oauth("creator")
        service = self.service(approval=FakeApproval([False]))
        with self.assertRaises(PermissionError):
            service.authorize(
                "creator", self.root / "client.json", capability="write"
            )
        self.assertEqual(self.store.values, {})
        self.assertIsNone(self.database.youtube_oauth("creator"))

    def test_keyring_payload_is_opaque_and_tokens_never_enter_sqlite(self) -> None:
        service = self.authorize()

        record = self.database.youtube_oauth("creator")
        self.assertIsNotNone(record)
        payload = next(iter(self.store.values.values()))
        self.assertEqual(json.loads(payload)["refresh_token"], "refresh-secret")
        database_bytes = (self.root / "state.sqlite3").read_bytes()
        self.assertNotIn(b"refresh-secret", database_bytes)
        self.assertNotIn(b"access_token", database_bytes)
        self.assertEqual(service.oauth_status("creator").status, "ready")

    def test_comment_and_reply_require_exact_approval_then_use_exact_endpoints(
        self,
    ) -> None:
        approval = FakeApproval([True, True, True])
        service = self.authorize(self.service(approval=approval))

        comment = service.comment(
            "creator",
            VIDEO_URL,
            "Exact top-level text",
            request_id="comment-request",
        )
        reply = service.reply(
            "creator",
            VIDEO_URL,
            "Ugkx_parent-1",
            "Exact reply text",
            request_id="reply-request",
        )

        self.assertEqual(comment.remote_id, "thread-1")
        self.assertEqual(reply.remote_id, "reply-1")
        self.assertEqual(self.gateway.comments, [("abc_123", "Exact top-level text")])
        self.assertEqual(self.gateway.replies, [("Ugkx_parent-1", "Exact reply text")])
        self.assertIn("account=creator", approval.payloads[1])
        self.assertIn("channel=channel-1", approval.payloads[1])
        self.assertIn("video=abc_123", approval.payloads[1])
        self.assertIn("text=Exact top-level text", approval.payloads[1])

    def test_declined_or_invalid_write_creates_no_intent_and_no_api_call(self) -> None:
        approval = FakeApproval([True, False])
        service = self.authorize(self.service(approval=approval))

        self.assertIsNone(
            service.comment(
                "creator", VIDEO_URL, "No thanks", request_id="declined"
            )
        )
        for invalid_text in ("", "   "):
            with self.assertRaises(ValueError):
                service.comment(
                    "creator", VIDEO_URL, invalid_text, request_id="blank"
                )
        with self.assertRaises(ValueError):
            service.reply(
                "creator",
                "https://www.instagram.com/reel/not-youtube/",
                "not a comment id!",
                "text",
                request_id="invalid",
            )

        self.assertEqual(self.database.api_actions(), ())
        self.assertEqual(self.gateway.comments, [])
        self.assertEqual(self.gateway.replies, [])

    def test_rating_decline_creates_no_intent_or_write(self) -> None:
        approval = FakeApproval([True, False])
        service = self.authorize(self.service(approval=approval))
        self.gateway.ratings = ["none"]

        result = service.test_rating(
            "creator",
            VIDEO_URL,
            "like",
            request_id="declined-rating",
        )

        self.assertIsNone(result)
        self.assertEqual(self.database.api_actions(), ())
        self.assertEqual(self.gateway.rate_calls, [])

    def test_real_dotted_parent_ids_are_allowed_but_unsafe_values_are_not(self) -> None:
        approval = FakeApproval([True, True])
        service = self.authorize(self.service(approval=approval))
        dotted = "UgwZ.a-real_parent-ID"

        result = service.reply(
            "creator",
            VIDEO_URL,
            dotted,
            "Exact reply",
            request_id="dotted-parent",
        )

        self.assertEqual(result.remote_id, "reply-1")
        self.assertEqual(self.gateway.replies, [(dotted, "Exact reply")])
        for unsafe in (
            "https://youtube.com/comment/abc",
            "comment with spaces",
            "../comment",
            "a" * 257,
        ):
            with self.subTest(unsafe=unsafe):
                with self.assertRaises(ValueError):
                    service.reply(
                        "creator",
                        VIDEO_URL,
                        unsafe,
                        "text",
                        request_id=f"unsafe-{len(unsafe)}",
                    )

    def test_timeout_is_unknown_and_same_request_id_never_replays(self) -> None:
        approval = FakeApproval([True, True, True])
        service = self.authorize(self.service(approval=approval))
        self.gateway.error = AmbiguousWriteTransportError("timed out")

        with self.assertRaises(ActionUnknownError):
            service.comment(
                "creator", VIDEO_URL, "Maybe posted", request_id="once"
            )
        with self.assertRaises(DuplicateRequestError):
            service.comment(
                "creator", VIDEO_URL, "Maybe posted", request_id="once"
            )

        self.assertEqual(len(self.gateway.comments), 1)
        action = self.database.api_action("once")
        self.assertEqual(action.status, "unknown")
        self.assertTrue(action.unknown)

    def test_dedicated_ambiguous_transport_error_is_unknown_without_retry(
        self,
    ) -> None:
        approval = FakeApproval([True, True])
        service = self.authorize(self.service(approval=approval))
        self.gateway.error = AmbiguousWriteTransportError(
            "transport outcome is uncertain"
        )

        with self.assertRaises(ActionUnknownError) as raised:
            service.comment(
                "creator", VIDEO_URL, "Maybe posted", request_id="ambiguous"
            )

        self.assertIn("inspect", str(raised.exception))
        self.assertEqual(len(self.gateway.comments), 1)
        self.assertEqual(
            self.database.api_action("ambiguous").status, "unknown"
        )

    def test_read_only_oauth_cannot_write_and_creates_no_intent(self) -> None:
        approval = FakeApproval([True])
        service = self.service(
            credentials=CredentialBundle(
                "refresh-secret",
                "token-uri",
                "client",
                READ_SCOPES,
            ),
            approval=approval,
        )
        service.authorize(
            "creator", self.root / "client.json", capability="read"
        )

        operations = (
            lambda: service.comment(
                "creator", VIDEO_URL, "text", request_id="read-comment"
            ),
            lambda: service.reply(
                "creator",
                VIDEO_URL,
                "UgwZ.parent",
                "text",
                request_id="read-reply",
            ),
            lambda: service.test_rating(
                "creator",
                VIDEO_URL,
                "like",
                request_id="read-rating",
            ),
        )
        for operation in operations:
            with self.subTest(operation=operation):
                with self.assertRaises(ReauthorizationRequired):
                    operation()

        self.assertEqual(self.database.api_actions(), ())
        self.assertEqual(self.gateway.comments, [])
        self.assertEqual(self.gateway.replies, [])
        self.assertEqual(self.gateway.rate_calls, [])

    def test_revoked_credentials_are_marked_reauthorization_required(self) -> None:
        service = self.authorize()
        self.gateway.error = ReauthorizationRequired("revoked")

        with self.assertRaises(ReauthorizationRequired):
            service.get_rating("creator", VIDEO_URL)

        self.assertEqual(
            self.database.youtube_oauth("creator").status,
            "reauthorization_required",
        )

    def test_revoked_credentials_during_write_require_reauthorization(self) -> None:
        approval = FakeApproval([True, True])
        service = self.authorize(self.service(approval=approval))
        self.gateway.error = ReauthorizationRequired("revoked")

        with self.assertRaises(ReauthorizationRequired):
            service.comment(
                "creator", VIDEO_URL, "One attempt", request_id="revoked-write"
            )

        self.assertEqual(
            self.database.youtube_oauth("creator").status,
            "reauthorization_required",
        )
        self.assertEqual(
            self.database.api_action("revoked-write").status, "failed"
        )

    def test_read_rating_and_one_account_diagnostic_with_optional_restore(self) -> None:
        approval = FakeApproval([True, True, True, True])
        browser = FakeBrowser([])
        service = self.authorize(
            self.service(approval=approval, browser=browser)
        )
        self.gateway.ratings = ["none", "like"]

        self.assertEqual(service.get_rating("creator", VIDEO_URL), "none")
        self.gateway.ratings = ["none", "like"]
        result = service.test_rating(
            "creator",
            VIDEO_URL,
            "like",
            request_id="rating-once",
            observe_in_browser=True,
            offer_restore=True,
        )

        self.assertEqual(result.baseline, "none")
        self.assertEqual(result.after, "like")
        self.assertEqual(
            self.gateway.rate_calls,
            [("abc_123", "like"), ("abc_123", "none")],
        )
        self.assertEqual(browser.opened, [(self.account, VIDEO_URL)])
        self.assertIn("UI showed one additional like", result.observation_notes)
        self.assertTrue(
            any("official like/dislike counts" in text for text in approval.messages)
        )
        actions = self.database.api_actions()
        self.assertEqual([action.action for action in actions], ["rate", "restore_rating"])
        self.assertEqual(actions[0].baseline_rating, "none")
        self.assertEqual(actions[0].result_rating, "like")
        self.assertEqual(
            actions[0].observation_notes,
            "UI showed one additional like",
        )


if __name__ == "__main__":
    unittest.main()
