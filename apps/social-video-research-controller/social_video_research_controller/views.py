from __future__ import annotations

from typing import Callable

from social_video_research_controller.detection import DetectionResult
from social_video_research_controller.models import JobState, ReviewJob
from social_video_research_controller.review import (
    ClipboardError,
    ReviewController,
    ReviewStateError,
    TkClipboard,
)


class CliReviewView:
    def __init__(
        self,
        controller: ReviewController,
        *,
        input_fn: Callable[[str], str] = input,
        output_fn: Callable[[str], object] = print,
    ) -> None:
        self.controller = controller
        self.input = input_fn
        self.output = output_fn

    def run(self, run_id: str) -> None:
        if self.controller.current_job is None:
            self.controller.open_next(run_id)
        while self.controller.current_job is not None:
            job = self.controller.database.get_job(
                self.controller.current_job.id
            )
            account = self.controller.database.get_account(job.account_id)
            self.output(
                f"[{job.position + 1}] {job.platform.value} / "
                f"{job.account_id} / {job.state.value}"
            )
            self.output(f"Verified handle: {account.visible_identity or '(none)'}")
            self.output(f"Seed URL: {job.canonical_url}")
            if job.state == JobState.FAILED and job.error:
                self.output(f"Failure: {job.error}")
            candidate = self.controller.current_candidate
            if candidate is None:
                self.output("Candidate/current URL: (none)")
            else:
                confirmation = (
                    "confirmed" if candidate.confirmed else "not confirmed"
                )
                self.output(
                    f"Candidate/current URL: {candidate.canonical_url} "
                    f"[{candidate.source}; {confirmation}]"
                )
            if job.state == JobState.OPENING:
                identity = self.input(
                    "Visible identity (blank means reauthentication required): "
                )
                result = self.controller.confirm_identity(identity)
                state = getattr(result, "state", result)
                if state != JobState.IN_REVIEW:
                    closure_confirmed = bool(
                        getattr(
                            result,
                            "closure_confirmed",
                            self.controller.current_session is None,
                        )
                    )
                    suffix = (
                        ""
                        if closure_confirmed
                        else "; profile closure is still required"
                    )
                    self.output(f"Review blocked: {state.value}{suffix}")
                    if self.controller.current_job is None:
                        return
                continue
            if job.state == JobState.PAUSED:
                action = self.input(
                    "Pause is checkpointed; action [pause] to retry closure: "
                ).strip().lower()
                if action == "pause":
                    if self.controller.pause():
                        return
                    self.output(
                        "Pause remains checkpointed; profile closure is still required."
                    )
                continue
            if job.state in {
                JobState.REVIEW_COMPLETED,
                JobState.SKIPPED,
            } and self.controller.current_session is not None:
                action = self.input(
                    f"Action [{ 'next' if job.state == JobState.REVIEW_COMPLETED else 'skip' }] "
                    "to retry closure: "
                ).strip().lower()
                expected = (
                    "next"
                    if job.state == JobState.REVIEW_COMPLETED
                    else "skip"
                )
                if action == expected:
                    succeeded = (
                        self.controller.next()
                        if expected == "next"
                        else self.controller.skip(job.skip_reason)
                    )
                    if not succeeded:
                        self.output(
                            "Profile closure is still required; no next account opened."
                        )
                continue
            if job.state in {
                JobState.REAUTH_REQUIRED,
                JobState.WRONG_ACCOUNT,
                JobState.FAILED,
            }:
                action = self.input(
                    "Action [retry-close/retry/pause]: "
                ).strip().lower()
                if action == "retry-close" and self.controller.current_session is not None:
                    if self.controller.retry_close():
                        if self.controller.current_job is None:
                            return
                        continue
                    self.output("Profile closure is still required.")
                elif action == "retry" and self.controller.current_session is None:
                    self.controller.retry_current()
                elif action == "pause" and self.controller.current_session is not None:
                    if self.controller.retry_close():
                        if self.controller.current_job is None:
                            return
                        continue
                    self.output("Profile closure is still required.")
                continue
            if job.state == JobState.PENDING and self.controller.current_session is not None:
                if self.input(
                    "Cancelled review; action [retry-close]: "
                ).strip().lower() == "retry-close":
                    if self.controller.retry_close():
                        return
                    self.output("Profile closure is still required.")
                continue
            if job.state != JobState.IN_REVIEW:
                self.output(f"Review cannot continue from {job.state.value}.")
                return
            action = self.input(
                "Action [detect/edit/confirm/save/comment/next/skip/pause]: "
            ).strip().lower()
            if action == "detect":
                try:
                    detected = self.controller.detect_candidate()
                except ReviewStateError as error:
                    self.output(f"URL error: {error}. Paste/edit remains available.")
                else:
                    if isinstance(detected, DetectionResult):
                        self.output(detected.message)
                    else:
                        self.output(
                            f"Candidate detected: {detected.canonical_url}. "
                            "Confirm it before saving."
                        )
            elif action == "edit":
                value = self.input("Paste current video URL: ")
                try:
                    candidate = self.controller.edit_candidate(value)
                except ReviewStateError as error:
                    self.output(f"URL error: {error}")
                else:
                    self.output(
                        f"Candidate updated: {candidate.canonical_url}. "
                        "Confirm it before saving."
                    )
            elif action == "confirm":
                try:
                    self.controller.confirm_candidate(
                        job_id=job.id,
                        account_id=job.account_id,
                    )
                except ReviewStateError as error:
                    self.output(f"Confirmation failed: {error}")
                else:
                    self.output(
                        "URL confirmed for the displayed account and job."
                    )
            elif action == "save":
                note = self.input("Optional note: ")
                try:
                    created = self.controller.save_confirmed_candidate(
                        note or None
                    )
                except ReviewStateError as error:
                    self.output(f"Save failed: {error}")
                else:
                    self.output(
                        "Video saved." if created else "Video already saved."
                    )
            elif action == "comment":
                text = self.input("Approved comment draft to copy: ")
                try:
                    self.controller.copy_comment(text)
                except ClipboardError as error:
                    self.output(f"Clipboard error: {error}")
                else:
                    self.output("Approved text copied; nothing was submitted.")
            elif action == "next":
                if not self.controller.next():
                    self.output("Could not safely advance; the profile remains locked.")
            elif action == "skip":
                reason = self.input("Optional skip reason: ")
                if not self.controller.skip(reason or None):
                    self.output("Could not safely advance; the profile remains locked.")
            elif action == "pause":
                if not self.controller.pause():
                    self.output("Pause saved, but profile closure is still required.")
                else:
                    return
            else:
                self.output("Unknown action.")


class TkReviewView:
    def __init__(
        self,
        controller: ReviewController,
        run_id: str,
        *,
        topmost: bool = False,
        tk_module: object | None = None,
    ) -> None:
        self.controller = controller
        self.run_id = run_id
        self.topmost = topmost
        self._tk = tk_module
        self.root: object | None = None
        self.status: object | None = None
        self.candidate: object | None = None
        self.note: object | None = None
        self.comment: object | None = None
        self.skip_reason: object | None = None
        self._transition_buttons: list[object] = []
        self._exited = False

    def build(self) -> object:
        if self._tk is None:
            import tkinter as tk

            self._tk = tk
        tk = self._tk
        root = tk.Tk()
        self.root = root
        self.controller.clipboard = TkClipboard(root)
        root.title("Avoca Social Video Review")
        root.attributes("-topmost", self.topmost)
        root.protocol("WM_DELETE_WINDOW", self._window_close)
        self.status = tk.StringVar(value="")
        tk.Label(root, textvariable=self.status, justify="left").grid(
            row=0, column=0, columnspan=3, sticky="w"
        )
        tk.Label(root, text="Current video URL").grid(
            row=1, column=0, sticky="w"
        )
        self.candidate = tk.Entry(root)
        self.candidate.grid(row=1, column=1, columnspan=2, sticky="ew")
        for column, (label, callback) in enumerate(
            (
                ("Detect URL", self._detect),
                ("Edit/Paste", self._edit_candidate),
                ("Confirm", self._confirm_candidate),
            )
        ):
            tk.Button(root, text=label, command=callback).grid(
                row=2, column=column
            )
        tk.Label(root, text="Note").grid(row=3, column=0, sticky="w")
        self.note = tk.Entry(root)
        self.note.grid(row=3, column=1, columnspan=2, sticky="ew")
        tk.Label(root, text="Approved comment draft").grid(
            row=4, column=0, sticky="w"
        )
        self.comment = tk.Text(root, height=4, width=48)
        self.comment.grid(row=5, column=0, columnspan=3, sticky="ew")
        tk.Label(root, text="Skip reason").grid(row=6, column=0, sticky="w")
        self.skip_reason = tk.Entry(root)
        self.skip_reason.grid(row=6, column=1, columnspan=2, sticky="ew")
        tk.Button(root, text="Save Video", command=self._save).grid(
            row=7, column=0
        )
        tk.Button(root, text="Comment Draft / Copy", command=self._copy).grid(
            row=7, column=1
        )
        for column, (label, callback) in enumerate(
            (
                ("Next", self._next),
                ("Skip", self._skip),
                ("Pause", self._pause),
            )
        ):
            button = tk.Button(root, text=label, command=callback)
            button.grid(row=8, column=column)
            self._transition_buttons.append(button)
        root.bind("<Control-s>", lambda _event: self._save())
        root.bind("<Right>", lambda _event: self._next())
        root.bind("<Escape>", lambda _event: self._pause())
        self.refresh()
        return root

    def start(self) -> None:
        self.build()
        self.run()

    def run(self) -> None:
        if self.root is None:
            raise RuntimeError("Tk view must be built before run")
        try:
            if self.controller.current_job is None:
                self.controller.open_next(self.run_id)
            if self.controller.current_job is None:
                self._exit_view()
                return
            if self._confirm_opening_identity():
                self.refresh()
        except Exception as error:
            self._show_status(f"Review error: {error}")
        if self._exited:
            return
        self.root.mainloop()

    def refresh(self) -> None:
        if self.status is None or self.controller.current_job is None:
            return
        job = self.controller.database.get_job(self.controller.current_job.id)
        account = self.controller.database.get_account(job.account_id)
        jobs = self.controller.database.list_jobs(job.run_id)
        candidate = self.controller.current_candidate
        candidate_text = "(none)"
        if candidate is not None:
            confirmation = (
                "confirmed" if candidate.confirmed else "not confirmed"
            )
            candidate_text = (
                f"{candidate.canonical_url} "
                f"[{candidate.source}; {confirmation}]"
            )
            if self.candidate is not None:
                self.candidate.delete(0, "end")
                self.candidate.insert(0, candidate.canonical_url)
        self.status.set(
            f"{job.platform.value} | {job.account_id} | "
            f"{account.visible_identity or '(unverified)'}\n"
            f"{job.position + 1}/{len(jobs)} | {job.state.value} | "
            f"auth: {account.auth_state.value}\n"
            f"Seed: {job.canonical_url}\n"
            f"Candidate/current: {candidate_text}"
        )

    def _set_switching(self, switching: bool) -> None:
        if not self._transition_buttons:
            return
        state = self._tk.DISABLED if switching else self._tk.NORMAL
        for button in self._transition_buttons:
            button.configure(state=state)

    def _transition(self, action: Callable[[], object]) -> None:
        self._set_switching(True)
        try:
            succeeded = action()
            if succeeded is False:
                self._show_status(
                    "Profile closure is still required; controller remains active."
                )
                return
            if self.controller.current_job is None:
                self._exit_view()
                return
            if self._confirm_opening_identity():
                self.refresh()
        except Exception as error:
            self._show_status(f"Review error: {error}")
        finally:
            if not self._exited:
                self._set_switching(False)

    def _show_status(self, message: str) -> None:
        if self.status is not None:
            self.status.set(message)

    def _confirm_opening_identity(self) -> bool:
        if self.controller.current_job is None:
            return True
        job = self.controller.database.get_job(self.controller.current_job.id)
        if job.state != JobState.OPENING:
            return True
        from tkinter import simpledialog

        identity = simpledialog.askstring(
            "Confirm visible identity",
            "Enter the visible handle/channel identity. "
            "Leave blank if reauthentication is required.",
            parent=self.root,
        )
        if identity is None:
            if not self.controller.cancel_review():
                self._show_status(
                    "Review cancelled; profile closure is still required."
                )
                return False
            self._exit_view()
            return False
        else:
            result = self.controller.confirm_identity(identity)
            state = getattr(result, "state", result)
            if (
                state != JobState.IN_REVIEW
                and not bool(
                    getattr(
                        result,
                        "closure_confirmed",
                        self.controller.current_session is None,
                    )
                )
            ):
                self._show_status(
                    f"{state.value}; profile closure is still required."
                )
                return False
            if state != JobState.IN_REVIEW:
                if self.controller.current_job is None:
                    self._exit_view()
                elif self._confirm_opening_identity():
                    self.refresh()
                return False
        return True

    def _save(self) -> None:
        note = self.note.get() if self.note is not None else ""
        try:
            created = self.controller.save_confirmed_candidate(note or None)
        except ReviewStateError as error:
            self._show_status(f"Save failed: {error}")
        else:
            self.refresh()
            if not created:
                self._show_status("Video already saved.")

    def _detect(self) -> None:
        try:
            result = self.controller.detect_candidate()
        except ReviewStateError as error:
            self._show_status(
                f"URL error: {error}. Edit/Paste remains available."
            )
            return
        if isinstance(result, DetectionResult):
            self._show_status(result.message)
            return
        self.refresh()

    def _edit_candidate(self) -> None:
        value = self.candidate.get() if self.candidate is not None else ""
        try:
            self.controller.edit_candidate(value)
        except ReviewStateError as error:
            self._show_status(f"URL error: {error}")
        else:
            self.refresh()

    def _confirm_candidate(self) -> None:
        if self.controller.current_job is None:
            self._show_status("There is no current review job.")
            return
        job = self.controller.database.get_job(self.controller.current_job.id)
        try:
            entered = (
                self.candidate.get().strip()
                if self.candidate is not None
                else ""
            )
            current = self.controller.current_candidate
            if (
                current is None
                or entered
                not in {current.original_url, current.canonical_url}
            ):
                self.controller.edit_candidate(entered)
            self.controller.confirm_candidate(
                job_id=job.id,
                account_id=job.account_id,
            )
        except ReviewStateError as error:
            self._show_status(f"Confirmation failed: {error}")
        else:
            self.refresh()

    def _copy(self) -> None:
        text = (
            self.comment.get("1.0", self._tk.END).removesuffix("\n")
            if self.comment is not None
            else ""
        )
        try:
            self.controller.copy_comment(text)
        except ClipboardError as error:
            self._show_status(f"Clipboard error: {error}")
        else:
            self._show_status("Approved text copied; nothing was submitted.")

    def _next(self) -> None:
        if self.controller.current_job is not None:
            job = self.controller.database.get_job(
                self.controller.current_job.id
            )
            if (
                job.state
                in {
                    JobState.REAUTH_REQUIRED,
                    JobState.WRONG_ACCOUNT,
                    JobState.FAILED,
                }
                and self.controller.current_session is None
            ):
                self._transition(self.controller.retry_current)
                return
            if (
                job.state
                in {
                    JobState.PENDING,
                    JobState.REAUTH_REQUIRED,
                    JobState.WRONG_ACCOUNT,
                    JobState.FAILED,
                }
                and self.controller.current_session is not None
            ):
                self._transition(self.controller.retry_close)
                return
        self._transition(self.controller.next)

    def _skip(self) -> None:
        reason = (
            self.skip_reason.get() if self.skip_reason is not None else ""
        )
        self._transition(lambda: self.controller.skip(reason or None))

    def _pause(self) -> None:
        self._set_switching(True)
        try:
            action = self.controller.pause
            retrying_blocked_close = False
            if self.controller.current_job is not None:
                job = self.controller.database.get_job(
                    self.controller.current_job.id
                )
                if (
                    job.state
                    in {
                        JobState.PENDING,
                        JobState.REAUTH_REQUIRED,
                        JobState.WRONG_ACCOUNT,
                        JobState.FAILED,
                    }
                    and self.controller.current_session is not None
                ):
                    action = self.controller.retry_close
                    retrying_blocked_close = True
            if not action():
                self._show_status(
                    "Pause checkpointed; profile closure is still required."
                )
                return
            if (
                retrying_blocked_close
                and self.controller.current_job is not None
            ):
                if self._confirm_opening_identity():
                    self.refresh()
                return
            self._exit_view()
        except Exception as error:
            self._show_status(f"Review error: {error}")
        finally:
            if not self._exited:
                self._set_switching(False)

    def _window_close(self) -> None:
        if self._exited:
            return
        if self.controller.current_job is None:
            self._exit_view()
            return
        self._pause()

    def _exit_view(self) -> None:
        self._exited = True
        if self.root is not None:
            self.root.quit()
            self.root.destroy()
