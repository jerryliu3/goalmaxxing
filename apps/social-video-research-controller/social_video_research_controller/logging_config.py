from __future__ import annotations

import logging
import os
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import TextIO


LOGGER_NAME = "social_video_research_controller"
_SAFE_FIELDS = {"run_id", "job_id", "account_id", "state", "event"}


class RestrictiveRotatingFileHandler(RotatingFileHandler):
    def _open(self) -> TextIO:
        stream = super()._open()
        os.chmod(self.baseFilename, 0o600)
        return stream

    def doRollover(self) -> None:
        super().doRollover()
        for path in self._managed_paths():
            if path.is_file():
                os.chmod(path, 0o600)

    def _managed_paths(self) -> tuple[Path, ...]:
        base = Path(self.baseFilename)
        backups = tuple(
            Path(f"{self.baseFilename}.{index}")
            for index in range(1, self.backupCount + 1)
        )
        return (base, *backups)


def configure_local_logging(
    data_directory: Path,
    *,
    logger: logging.Logger | None = None,
    max_bytes: int = 1_000_000,
    backup_count: int = 3,
) -> logging.Logger:
    logger = logger or logging.getLogger(LOGGER_NAME)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    for handler in tuple(logger.handlers):
        handler.close()
        logger.removeHandler(handler)
    log_directory = data_directory.expanduser().resolve() / "logs"
    log_directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(log_directory, 0o700)
    log_path = log_directory / "controller.log"
    handler = RestrictiveRotatingFileHandler(
        log_path,
        maxBytes=max_bytes,
        backupCount=backup_count,
        encoding="utf-8",
    )
    handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    )
    logger.addHandler(handler)
    return logger


def log_safe_event(
    logger: logging.Logger,
    event: str,
    *,
    error: BaseException | None = None,
    **fields: object,
) -> None:
    values = {"event": event, **fields}
    safe = [
        f"{key}={values[key]}"
        for key in sorted(values)
        if key in _SAFE_FIELDS and values[key] is not None
    ]
    if error is not None:
        safe.append(f"error_type={type(error).__name__}")
    logger.info(" ".join(safe))

