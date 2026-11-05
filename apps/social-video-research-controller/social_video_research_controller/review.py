from __future__ import annotations

import fcntl
import logging
import os
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, IO, Protocol

from social_video_research_controller.detection import (
    DetectionResult,
    DetectionStatus,
)
from social_video_research_controller.logging_config import log_safe_event
from social_video_research_controller.models import (
    JobState,
    Platform,
    ReviewJob,
    RunState,
    RunSummary,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.urls import (
    UrlValidationError,
    parse_video_url,
)


class ApplicationBusyError(RuntimeError):
    pass


class ClipboardError(RuntimeError):
    pass


class ReviewStateError(RuntimeError):
    pass


class ReviewSession(Protocol):
    account_id: str

    def close(self, *, manual_closure_confirmed: bool = False) -> bool: ...


class ReviewLauncher(Protocol):
    def launch(self, account: object, *, url: str) -> ReviewSession: ...


class Clipboard(Protocol):
    def copy(self, text: str) -> None: ...


class UrlDetector(Protocol):
    def detect(self) -> DetectionResult: ...


ClosureConfirmer = Callable[[ReviewSession], bool]


@dataclass(frozen=True)
class UrlCandidate:
    original_url: str
    canonical_url: str
    source: str
    confirmed: bool = False
    job_id: str | None = None
    account_id: str | None = None


@dataclass(frozen=True, eq=False)
class IdentityConfirmation:
    state: JobState
    closure_confirmed: bool

    @property
    def value(self) -> str:
        return self.state.value

    def __eq__(self, other: object) -> bool:
        if isinstance(other, JobState):
            return self.state is other
        if isinstance(other, IdentityConfirmation):
            return (
                self.state is other.state
                and self.closure_confirmed is other.closure_confirmed
            )
        return False


@dataclass
class ApplicationLock:
    path: Path
    _file: IO[bytes] | None

    @classmethod
    def acquire(cls, path: Path) -> ApplicationLock:
        path.parent.mkdir(parents=True, exist_ok=True)
        descriptor = path.open("a+b")
        try:
            fcntl.flock(
                descriptor.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB
            )
        except BlockingIOError as error:
            descriptor.close()
            raise ApplicationBusyError(
                "another review controller is already active"
            ) from error
        os.chmod(path, 0o600)
        return cls(path, descriptor)

    def release(self) -> None:
        if self._file is None:
            return
        descriptor = self._file
        try:
            fcntl.flock(descriptor.fileno(), fcntl.LOCK_UN)
        finally:
            self._file = None
            descriptor.close()


class ReviewController:
    def __init__(
        self,
        database: Database,
        launcher: ReviewLauncher,
        *,
        clipboard: Clipboard,
        confirm_closed: ClosureConfirmer,
        url_detector: UrlDetector | None = None,
        maximum_per_account: int = 3,
        enabled_short_form_platforms: tuple[Platform, ...] = (
            Platform.INSTAGRAM,
            Platform.TIKTOK,
        ),
        maximum_open_profiles: int = 1,
        logger: logging.Logger | None = None,
    ) -> None:
        if not 2 <= maximum_per_account <= 5:
            raise ValueError("short-form maximum must be between 2 and 5")
        if maximum_open_profiles != 1:
            raise ValueError("controller permits exactly one open profile")
        self.database = database
        self.launcher = launcher
        self.clipboard = clipboard
        self.confirm_closed = confirm_closed
        self.url_detector = url_detector
        self.maximum_per_account = maximum_per_account
        self.enabled_short_form_platforms = frozenset(
            enabled_short_form_platforms
        )
        self.logger = logger or logging.getLogger(
            "social_video_research_controller"
        )
        self.current_job: ReviewJob | None = None
        self.current_session: ReviewSession | None = None
        self.current_candidate: UrlCandidate | None = None
        self._transition_lock = threading.Lock()

    @property
    def switching(self) -> bool:
        return self._transition_lock.locked()

    def reconcile_interrupted(self, run_id: str) -> int:
        return self.database.reconcile_interrupted(run_id)

    def resume(self, run_id: str) -> ReviewJob | None:
        self.database.reconcile_interrupted(run_id)
        return self.open_next(run_id)

    def open_next(self, run_id: str) -> ReviewJob | None:
        if self.current_job is not None and self.current_session is not None:
            return self.database.get_job(self.current_job.id)
        if not self._transition_lock.acquire(blocking=False):
            return self.current_job
        try:
            while True:
                job = self.database.first_unfinished_job(run_id)
                if job is None:
                    self.database.set_run_state(run_id, RunState.COMPLETED)
                    self.current_job = None
                    return None
                if not self.database.transition_job(
                    job.id, (JobState.PENDING,), JobState.OPENING
                ):
                    return self.database.get_job(job.id)
                log_safe_event(
                    self.logger,
                    "job_state",
                    run_id=job.run_id,
                    job_id=job.id,
                    account_id=job.account_id,
                    state=JobState.OPENING.value,
                )
                opening = self.database.get_job(job.id)
                self.current_job = opening
                try:
                    saved_video = self.database.latest_saved_video(job.id)
                    launch_url = job.canonical_url
                    if (
                        job.platform
                        in {Platform.INSTAGRAM, Platform.TIKTOK}
                        and saved_video is not None
                    ):
                        launch_url = saved_video[1]
                    self.current_session = self.launcher.launch(
                        self.database.get_account(job.account_id),
                        url=launch_url,
                    )
                    self._load_candidate(job, saved_video)
                except BaseException as error:
                    self.database.transition_job(
                        job.id,
                        (JobState.OPENING,),
                        JobState.FAILED,
                        error=f"{type(error).__name__}: browser launch failed",
                    )
                    failed = self.database.get_job(job.id)
                    self.current_job = failed
                    self.current_session = None
                    log_safe_event(
                        self.logger,
                        "launch_failed",
                        run_id=job.run_id,
                        job_id=job.id,
                        account_id=job.account_id,
                        state=JobState.FAILED.value,
                        error=error,
                    )
                    if self.database.first_unfinished_job(run_id) is None:
                        self.database.set_run_state(
                            run_id, RunState.COMPLETED
                        )
                        return failed
                    self.current_job = None
                    continue
                self.database.set_run_state(run_id, RunState.ACTIVE)
                return opening
        finally:
            self._transition_lock.release()

    def confirm_identity(self, visible_identity: str) -> IdentityConfirmation:
        run_id: str | None = None
        with self._transition_lock:
            job = self._require_current(JobState.OPENING)
            account = self.database.get_account(job.account_id)
            entered = visible_identity.strip()
            if not entered:
                state = JobState.REAUTH_REQUIRED
            elif entered != account.visible_identity:
                state = JobState.WRONG_ACCOUNT
            else:
                state = JobState.IN_REVIEW
            self.database.transition_job(
                job.id, (JobState.OPENING,), state
            )
            self.current_job = self.database.get_job(job.id)
            log_safe_event(
                self.logger,
                "identity_state",
                run_id=job.run_id,
                job_id=job.id,
                account_id=job.account_id,
                state=state.value,
            )
            closure_confirmed = True
            if state != JobState.IN_REVIEW:
                closure_confirmed = self._close_current_locked()
                if closure_confirmed:
                    run_id = job.run_id
            result = IdentityConfirmation(state, closure_confirmed)
        if run_id is not None:
            self.open_next(run_id)
        return result

    def next(self) -> bool:
        return self._finish(JobState.REVIEW_COMPLETED)

    def skip(self, reason: str | None = None) -> bool:
        return self._finish(JobState.SKIPPED, reason=reason)

    def _finish(
        self, state: JobState, *, reason: str | None = None
    ) -> bool:
        if not self._transition_lock.acquire(blocking=False):
            return False
        run_id: str | None = None
        try:
            if self.current_job is None:
                return False
            job = self.database.get_job(self.current_job.id)
            if (
                job.state == state
                and job.state
                in {JobState.REVIEW_COMPLETED, JobState.SKIPPED}
                and self.current_session is not None
            ):
                if not self._close_current_locked():
                    return False
                run_id = job.run_id
            elif job.state != JobState.IN_REVIEW:
                return False
            else:
                changed = self.database.complete_or_skip_job(
                    job.id, state, reason
                )
                if changed:
                    log_safe_event(
                        self.logger,
                        "job_state",
                        run_id=job.run_id,
                        job_id=job.id,
                        account_id=job.account_id,
                        state=state.value,
                    )
                self.current_job = self.database.get_job(job.id)
                if not changed or not self._close_current_locked():
                    return False
                run_id = job.run_id
        finally:
            self._transition_lock.release()
        if run_id is not None:
            self.open_next(run_id)
            return True
        return False

    def detect_candidate(self) -> UrlCandidate | DetectionResult:
        job = self._require_current(JobState.IN_REVIEW)
        if self.url_detector is None:
            return DetectionResult(
                DetectionStatus.FAILED,
                None,
                "URL detection is unavailable; paste the URL manually.",
            )
        result = self.url_detector.detect()
        if result.status is not DetectionStatus.DETECTED:
            return result
        if result.url is None:
            raise ReviewStateError("URL detector returned no URL")
        return self._set_candidate(job, result.url, "applescript")

    def edit_candidate(self, value: str) -> UrlCandidate:
        job = self._require_current(JobState.IN_REVIEW)
        return self._set_candidate(job, value, "manual")

    def confirm_candidate(
        self, *, job_id: str, account_id: str
    ) -> UrlCandidate:
        job = self._require_current(JobState.IN_REVIEW)
        if job.id != job_id or job.account_id != account_id:
            raise ReviewStateError(
                "URL confirmation does not match the displayed job and account"
            )
        candidate = self.current_candidate
        if candidate is None:
            raise ReviewStateError("there is no URL candidate to confirm")
        if (
            job.platform is Platform.YOUTUBE
            and candidate.canonical_url != job.canonical_url
        ):
            raise ReviewStateError("YouTube V1 permits confirming the seed only")
        confirmed = UrlCandidate(
            candidate.original_url,
            candidate.canonical_url,
            candidate.source,
            confirmed=True,
            job_id=job.id,
            account_id=job.account_id,
        )
        self.database.confirm_current_url(
            job.id,
            original_url=confirmed.original_url,
            canonical_url=confirmed.canonical_url,
            source=confirmed.source,
        )
        self.current_candidate = confirmed
        return confirmed

    def save_confirmed_candidate(self, note: str | None = None) -> bool:
        job = self._require_current(JobState.IN_REVIEW)
        candidate = self.current_candidate
        if (
            candidate is None
            or not candidate.confirmed
            or candidate.job_id != job.id
            or candidate.account_id != job.account_id
        ):
            raise ReviewStateError(
                "confirm the current URL for the displayed account before saving"
            )
        if (
            job.platform is Platform.YOUTUBE
            and candidate.canonical_url != job.canonical_url
        ):
            raise ReviewStateError("YouTube V1 permits saving the seed only")
        maximum = (
            self.maximum_per_account
            if job.platform in self.enabled_short_form_platforms
            else 1
        )
        try:
            created = self.database.save_confirmed_video(
                job.id,
                original_url=candidate.original_url,
                canonical_url=candidate.canonical_url,
                source=candidate.source,
                note=note,
                maximum=maximum,
            )
            if created:
                log_safe_event(
                    self.logger,
                    "video_saved",
                    run_id=job.run_id,
                    job_id=job.id,
                    account_id=job.account_id,
                    state=job.state.value,
                )
            return created
        except ValueError as error:
            raise ReviewStateError(str(error)) from error

    def save_video(self, note: str | None = None) -> bool:
        return self.save_confirmed_candidate(note)

    def _set_candidate(
        self, job: ReviewJob, value: str, source: str
    ) -> UrlCandidate:
        try:
            parsed = parse_video_url(value.strip(), job.platform)
        except UrlValidationError as error:
            raise ReviewStateError(f"invalid current URL: {error}") from error
        if (
            job.platform is Platform.YOUTUBE
            and parsed.canonical != job.canonical_url
        ):
            raise ReviewStateError("YouTube V1 permits the seed only")
        candidate = UrlCandidate(
            parsed.original,
            parsed.canonical,
            source,
        )
        self.current_candidate = candidate
        return candidate

    def _load_candidate(
        self,
        job: ReviewJob,
        saved_video: tuple[str, str, str] | None,
    ) -> None:
        if saved_video is not None:
            original_url, canonical_url, persisted_source = saved_video
            source = persisted_source.removesuffix("_confirmed")
            persisted_match = (
                job.confirmed_original_url == original_url
                and job.confirmed_canonical_url == canonical_url
                and job.confirmed_source == source
            )
            self.current_candidate = UrlCandidate(
                original_url,
                canonical_url,
                source,
                confirmed=persisted_match,
                job_id=job.id if persisted_match else None,
                account_id=job.account_id if persisted_match else None,
            )
            return
        self.current_candidate = UrlCandidate(
            job.source_url,
            job.canonical_url,
            "seed",
        )

    def copy_comment(self, approved_text: str) -> None:
        self._require_current(JobState.IN_REVIEW)
        try:
            self.clipboard.copy(approved_text)
        except BaseException as error:
            raise ClipboardError(str(error)) from error

    def pause(self) -> bool:
        if not self._transition_lock.acquire(blocking=False):
            return False
        try:
            if self.current_job is None:
                return False
            job = self.database.get_job(self.current_job.id)
            if job.state == JobState.PAUSED and self.current_session is not None:
                return self._close_current_locked()
            if job.state not in {JobState.OPENING, JobState.IN_REVIEW}:
                return False
            if not self.database.pause_job(job.id):
                return False
            self.current_job = self.database.get_job(job.id)
            return self._close_current_locked()
        finally:
            self._transition_lock.release()

    def cancel_review(self) -> bool:
        if not self._transition_lock.acquire(blocking=False):
            return False
        try:
            job = self._require_current(
                JobState.OPENING, JobState.IN_REVIEW
            )
            self.database.transition_job(
                job.id,
                (JobState.OPENING, JobState.IN_REVIEW),
                JobState.PENDING,
                interrupted=True,
            )
            self.current_job = self.database.get_job(job.id)
            return self._close_current_locked()
        finally:
            self._transition_lock.release()

    def close_current(self) -> bool:
        if not self._transition_lock.acquire(blocking=False):
            return False
        try:
            return self._close_current_locked()
        finally:
            self._transition_lock.release()

    def retry_close(self) -> bool:
        if not self._transition_lock.acquire(blocking=False):
            return False
        run_id: str | None = None
        try:
            if self.current_job is not None:
                job = self.database.get_job(self.current_job.id)
                if job.state in {
                    JobState.REAUTH_REQUIRED,
                    JobState.WRONG_ACCOUNT,
                    JobState.FAILED,
                }:
                    run_id = job.run_id
            closed = self._close_current_locked()
        finally:
            self._transition_lock.release()
        if closed and run_id is not None:
            self.open_next(run_id)
        return closed

    def retry_current(self) -> ReviewJob | None:
        if not self._transition_lock.acquire(blocking=False):
            return self.current_job
        run_id: str | None = None
        try:
            if self.current_job is None or self.current_session is not None:
                return self.current_job
            job = self.database.get_job(self.current_job.id)
            if job.state not in {
                JobState.REAUTH_REQUIRED,
                JobState.WRONG_ACCOUNT,
                JobState.FAILED,
            }:
                return job
            if not self.database.reset_job(job.id):
                return self.database.get_job(job.id)
            run_id = job.run_id
            self.current_job = None
        finally:
            self._transition_lock.release()
        return self.open_next(run_id) if run_id is not None else None

    def _close_current_locked(self) -> bool:
        if self.current_session is None:
            self.current_job = None
            return True
        if not self.confirm_closed(self.current_session):
            return False
        if not self.current_session.close(manual_closure_confirmed=True):
            return False
        self.current_session = None
        self.current_job = None
        self.current_candidate = None
        return True

    def summary(self, run_id: str) -> RunSummary:
        return self.database.summary(run_id)

    def _require_current(self, *states: JobState) -> ReviewJob:
        if self.current_job is None:
            raise ReviewStateError("there is no current review job")
        job = self.database.get_job(self.current_job.id)
        if job.state not in states:
            raise ReviewStateError(
                f"job {job.id} is {job.state.value}, expected "
                + " or ".join(state.value for state in states)
            )
        return job


class TkClipboard:
    def __init__(self, root: object) -> None:
        self.root = root

    def copy(self, text: str) -> None:
        self.root.clipboard_clear()
        self.root.clipboard_append(text)
        self.root.update()
