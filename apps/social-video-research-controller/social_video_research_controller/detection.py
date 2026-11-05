from __future__ import annotations

import subprocess
from dataclasses import dataclass
from enum import StrEnum
from typing import Callable


CHROME_ACTIVE_TAB_SCRIPT = (
    'tell application "Google Chrome"\n'
    "if (count of windows) is 0 then error \"no front window\"\n"
    "return URL of active tab of front window\n"
    "end tell"
)


class DetectionStatus(StrEnum):
    DETECTED = "detected"
    PERMISSION_DENIED = "permission_denied"
    NO_FRONT_WINDOW = "no_front_window"
    TIMEOUT = "timeout"
    EMPTY_OUTPUT = "empty_output"
    FAILED = "failed"


@dataclass(frozen=True)
class DetectionResult:
    status: DetectionStatus
    url: str | None
    message: str


class AppleScriptUrlDetector:
    def __init__(
        self,
        *,
        runner: Callable[..., object] = subprocess.run,
        timeout: float = 3.0,
    ) -> None:
        self.runner = runner
        self.timeout = timeout

    def detect(self) -> DetectionResult:
        try:
            completed = self.runner(
                ["osascript", "-e", CHROME_ACTIVE_TAB_SCRIPT],
                capture_output=True,
                text=True,
                timeout=self.timeout,
                check=False,
                shell=False,
            )
        except subprocess.TimeoutExpired:
            return DetectionResult(
                DetectionStatus.TIMEOUT,
                None,
                "Chrome URL detection timed out; paste the URL manually.",
            )
        except OSError:
            return DetectionResult(
                DetectionStatus.FAILED,
                None,
                "Chrome URL detection could not start; paste the URL manually.",
            )
        return_code = int(getattr(completed, "returncode"))
        stdout = str(getattr(completed, "stdout", "")).strip()
        stderr = str(getattr(completed, "stderr", "")).strip()
        if return_code != 0:
            lowered = stderr.lower()
            if (
                "not authorized" in lowered
                or "not permitted" in lowered
                or "permission" in lowered
            ):
                return DetectionResult(
                    DetectionStatus.PERMISSION_DENIED,
                    None,
                    "Chrome automation permission was denied; paste the URL manually.",
                )
            if "no window" in lowered or "front window" in lowered:
                return DetectionResult(
                    DetectionStatus.NO_FRONT_WINDOW,
                    None,
                    "Chrome has no usable front window; paste the URL manually.",
                )
            return DetectionResult(
                DetectionStatus.FAILED,
                None,
                "Chrome URL detection failed; paste the URL manually.",
            )
        if not stdout:
            return DetectionResult(
                DetectionStatus.EMPTY_OUTPUT,
                None,
                "Chrome returned no URL; paste the URL manually.",
            )
        return DetectionResult(
            DetectionStatus.DETECTED,
            stdout,
            "Detected the active Chrome tab URL; confirm it before saving.",
        )
