from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterator

from social_video_research_controller.models import (
    Account,
    ApiAction,
    AuthState,
    JobState,
    PlannedJob,
    Platform,
    PlatformTarget,
    ReviewJob,
    RunPlan,
    RunState,
    RunSummary,
    YoutubeOAuthRecord,
)


Clock = Callable[[], datetime]
_UNSET = object()
CURRENT_SCHEMA_VERSION = 6
REQUIRED_TABLES = frozenset(
    {
        "accounts",
        "api_actions",
        "jobs",
        "runs",
        "saved_videos",
        "youtube_oauth",
    }
)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Database:
    def __init__(self, path: Path, clock: Clock = utc_now) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(
            path,
            isolation_level=None,
            timeout=5.0,
        )
        self.connection.row_factory = sqlite3.Row
        self.connection.execute("PRAGMA busy_timeout = 5000")
        self.connection.execute("PRAGMA foreign_keys = ON")
        os.chmod(path, 0o600)
        self._clock = clock
        self._migrate()

    @classmethod
    def open_read_only(cls, path: Path, clock: Clock = utc_now) -> Database:
        database = cls.__new__(cls)
        connection = sqlite3.connect(
            f"file:{path.expanduser().resolve()}?mode=ro",
            uri=True,
            isolation_level=None,
            timeout=5.0,
        )
        try:
            database.connection = connection
            database.connection.row_factory = sqlite3.Row
            database.connection.execute("PRAGMA busy_timeout = 5000")
            database.connection.execute("PRAGMA foreign_keys = ON")
            database._clock = clock
            if database.schema_version > CURRENT_SCHEMA_VERSION:
                raise RuntimeError(
                    "database schema is newer than this application"
                )
            return database
        except BaseException:
            connection.close()
            raise

    def close(self) -> None:
        self.connection.close()

    @property
    def schema_version(self) -> int:
        row = self.connection.execute("PRAGMA user_version").fetchone()
        return int(row[0])

    def table_names(self) -> tuple[str, ...]:
        rows = self.connection.execute(
            """
            SELECT name
            FROM sqlite_schema
            WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
            ORDER BY name
            """
        ).fetchall()
        return tuple(str(row["name"]) for row in rows)

    def integrity_check(self) -> tuple[str, ...]:
        return tuple(
            str(row[0])
            for row in self.connection.execute("PRAGMA integrity_check").fetchall()
        )

    def timestamp(self) -> str:
        value = self._clock()
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("clock must return a timezone-aware datetime")
        return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

    @contextmanager
    def transaction(self) -> Iterator[None]:
        if self.connection.in_transaction:
            savepoint = f"nested_{id(object())}"
            self.connection.execute(f"SAVEPOINT {savepoint}")
            try:
                yield
            except BaseException:
                self.connection.execute(f"ROLLBACK TO {savepoint}")
                self.connection.execute(f"RELEASE {savepoint}")
                raise
            else:
                self.connection.execute(f"RELEASE {savepoint}")
            return
        self.connection.execute("BEGIN")
        try:
            yield
        except BaseException:
            self.connection.execute("ROLLBACK")
            raise
        else:
            self.connection.execute("COMMIT")

    def _migrate(self) -> None:
        if self.schema_version > CURRENT_SCHEMA_VERSION:
            raise RuntimeError("database schema is newer than this application")
        if self.schema_version == CURRENT_SCHEMA_VERSION:
            return
        if self.schema_version == 5:
            with self.transaction():
                self.connection.execute(
                    "ALTER TABLE api_actions ADD COLUMN observation_notes TEXT"
                )
                self.connection.execute(
                    f"PRAGMA user_version = {CURRENT_SCHEMA_VERSION}"
                )
            return
        if self.schema_version == 4:
            with self.transaction():
                self.connection.execute(
                    """
                    CREATE TABLE youtube_oauth (
                        account_id TEXT PRIMARY KEY
                            REFERENCES accounts(id) ON DELETE RESTRICT,
                        oauth_ref TEXT NOT NULL UNIQUE,
                        scopes_json TEXT NOT NULL,
                        channel_id TEXT NOT NULL,
                        status TEXT NOT NULL,
                        authorized_at TEXT NOT NULL,
                        verified_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    """
                )
                self.connection.execute(
                    "ALTER TABLE api_actions RENAME TO api_actions_v4"
                )
                self.connection.execute(self._api_actions_schema())
                self.connection.execute(
                    """
                    INSERT INTO api_actions (
                        request_id, account_id, platform, action, target,
                        approval_at, status, unknown, created_at, updated_at
                    )
                    SELECT id, account_id, platform, action_key, action_key,
                           created_at, 'succeeded', 0, created_at, created_at
                    FROM api_actions_v4
                    """
                )
                self.connection.execute("DROP TABLE api_actions_v4")
                self.connection.execute(
                    f"PRAGMA user_version = {CURRENT_SCHEMA_VERSION}"
                )
            return
        if self.schema_version == 3:
            with self.transaction():
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN confirmed_original_url TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN confirmed_canonical_url TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN confirmed_source TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN confirmed_at TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE saved_videos RENAME TO saved_videos_v3"
                )
                self.connection.execute(
                    """
                    CREATE TABLE saved_videos (
                        id TEXT PRIMARY KEY,
                        account_id TEXT NOT NULL
                            REFERENCES accounts(id) ON DELETE RESTRICT,
                        platform TEXT NOT NULL,
                        original_url TEXT NOT NULL,
                        canonical_url TEXT NOT NULL,
                        run_id TEXT REFERENCES runs(id) ON DELETE RESTRICT,
                        job_id TEXT REFERENCES jobs(id) ON DELETE RESTRICT,
                        origin TEXT NOT NULL DEFAULT 'seed',
                        source TEXT NOT NULL DEFAULT 'seed_confirmed',
                        note TEXT,
                        ordinal INTEGER NOT NULL,
                        created_at TEXT NOT NULL,
                        UNIQUE (job_id, canonical_url),
                        UNIQUE (job_id, ordinal)
                    )
                    """
                )
                self.connection.execute(
                    """
                    INSERT INTO saved_videos (
                        id, account_id, platform, original_url, canonical_url,
                        run_id, job_id, origin, source, note, ordinal, created_at
                    )
                    SELECT
                        legacy.id,
                        legacy.account_id,
                        legacy.platform,
                        legacy.original_url,
                        legacy.canonical_url,
                        legacy.run_id,
                        legacy.job_id,
                        legacy.origin,
                        legacy.source,
                        legacy.note,
                        CASE
                            WHEN legacy.job_id IS NULL THEN 1
                            ELSE (
                                SELECT COUNT(*)
                                FROM saved_videos_v3 AS earlier
                                WHERE earlier.job_id = legacy.job_id
                                  AND (
                                      earlier.created_at < legacy.created_at
                                      OR (
                                          earlier.created_at = legacy.created_at
                                          AND earlier.id <= legacy.id
                                      )
                                  )
                            )
                        END,
                        legacy.created_at
                    FROM saved_videos_v3 AS legacy
                    """
                )
                self.connection.execute("DROP TABLE saved_videos_v3")
                self.connection.execute("PRAGMA user_version = 4")
            self._migrate()
            return
        if self.schema_version == 2:
            with self.transaction():
                self.connection.execute(
                    "ALTER TABLE runs ADD COLUMN state TEXT NOT NULL DEFAULT 'pending'"
                )
                self.connection.execute(
                    "ALTER TABLE runs ADD COLUMN updated_at TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN state TEXT NOT NULL DEFAULT 'pending'"
                )
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN completed_at TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN skip_reason TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE jobs ADD COLUMN interrupted INTEGER NOT NULL DEFAULT 0"
                )
                self.connection.execute("ALTER TABLE jobs ADD COLUMN error TEXT")
                self.connection.execute(
                    "ALTER TABLE saved_videos ADD COLUMN run_id TEXT REFERENCES runs(id) ON DELETE RESTRICT"
                )
                self.connection.execute(
                    "ALTER TABLE saved_videos ADD COLUMN job_id TEXT REFERENCES jobs(id) ON DELETE RESTRICT"
                )
                self.connection.execute(
                    "ALTER TABLE saved_videos ADD COLUMN origin TEXT NOT NULL DEFAULT 'seed'"
                )
                self.connection.execute(
                    "ALTER TABLE saved_videos ADD COLUMN source TEXT NOT NULL DEFAULT 'seed_confirmed'"
                )
                self.connection.execute(
                    "ALTER TABLE saved_videos ADD COLUMN note TEXT"
                )
                self.connection.execute("PRAGMA user_version = 3")
            self._migrate()
            return
        if self.schema_version == 1:
            with self.transaction():
                self.connection.execute("ALTER TABLE accounts ADD COLUMN label TEXT")
                self.connection.execute(
                    "ALTER TABLE accounts ADD COLUMN visible_identity TEXT"
                )
                self.connection.execute(
                    "ALTER TABLE accounts ADD COLUMN onboarded_at TEXT"
                )
                self.connection.execute("PRAGMA user_version = 2")
            self._migrate()
            return
        statements = (
            """
            CREATE TABLE accounts (
                id TEXT PRIMARY KEY,
                platform TEXT NOT NULL,
                profile_ref TEXT NOT NULL UNIQUE,
                enabled INTEGER NOT NULL,
                onboarded INTEGER NOT NULL,
                auth_state TEXT NOT NULL,
                label TEXT,
                visible_identity TEXT,
                onboarded_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE runs (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                targets_json TEXT NOT NULL,
                state TEXT NOT NULL DEFAULT 'pending',
                updated_at TEXT
            )
            """,
            """
            CREATE TABLE jobs (
                id TEXT PRIMARY KEY,
                -- Jobs have no meaning outside their owning run.
                run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
                platform TEXT NOT NULL,
                source_url TEXT NOT NULL,
                canonical_url TEXT NOT NULL,
                position INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                state TEXT NOT NULL DEFAULT 'pending',
                completed_at TEXT,
                skip_reason TEXT,
                interrupted INTEGER NOT NULL DEFAULT 0,
                error TEXT,
                confirmed_original_url TEXT,
                confirmed_canonical_url TEXT,
                confirmed_source TEXT,
                confirmed_at TEXT,
                UNIQUE (run_id, platform, account_id),
                UNIQUE (run_id, platform, position)
            )
            """,
            """
            CREATE TABLE saved_videos (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
                platform TEXT NOT NULL,
                original_url TEXT NOT NULL,
                canonical_url TEXT NOT NULL,
                run_id TEXT REFERENCES runs(id) ON DELETE RESTRICT,
                job_id TEXT REFERENCES jobs(id) ON DELETE RESTRICT,
                origin TEXT NOT NULL DEFAULT 'seed',
                source TEXT NOT NULL DEFAULT 'seed_confirmed',
                note TEXT,
                ordinal INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE (job_id, canonical_url),
                UNIQUE (job_id, ordinal)
            )
            """,
            """
            CREATE TABLE youtube_oauth (
                account_id TEXT PRIMARY KEY
                    REFERENCES accounts(id) ON DELETE RESTRICT,
                oauth_ref TEXT NOT NULL UNIQUE,
                scopes_json TEXT NOT NULL,
                channel_id TEXT NOT NULL,
                status TEXT NOT NULL,
                authorized_at TEXT NOT NULL,
                verified_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            self._api_actions_schema(),
            f"PRAGMA user_version = {CURRENT_SCHEMA_VERSION}",
        )
        with self.transaction():
            for statement in statements:
                self.connection.execute(statement)

    @staticmethod
    def _api_actions_schema() -> str:
        return """
            CREATE TABLE api_actions (
                request_id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
                platform TEXT NOT NULL,
                action TEXT NOT NULL,
                target TEXT NOT NULL,
                text TEXT,
                rating TEXT,
                baseline_rating TEXT,
                approval_at TEXT NOT NULL,
                status TEXT NOT NULL,
                remote_id TEXT,
                result_rating TEXT,
                observation_notes TEXT,
                error TEXT,
                unknown INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """

    def add_account(self, account: Account) -> None:
        timestamp = self.timestamp()
        with self.transaction():
            self.connection.execute(
                """
                INSERT INTO accounts (
                    id, platform, profile_ref, enabled, onboarded, auth_state,
                    label, visible_identity, onboarded_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    account.id,
                    account.platform.value,
                    account.profile_ref,
                    account.enabled,
                    account.onboarded,
                    account.auth_state.value,
                    account.label,
                    account.visible_identity,
                    account.onboarded_at,
                    timestamp,
                    timestamp,
                ),
            )

    def synchronize_accounts(self, accounts: tuple[Account, ...]) -> None:
        timestamp = self.timestamp()
        account_ids = [account.id for account in accounts]
        with self.transaction():
            for account in accounts:
                existing = self.connection.execute(
                    "SELECT platform, profile_ref FROM accounts WHERE id = ?",
                    (account.id,),
                ).fetchone()
                if existing is not None and (
                    str(existing["platform"]) != account.platform.value
                    or str(existing["profile_ref"]) != account.profile_ref
                ):
                    raise ValueError(
                        f"account {account.id} cannot change platform or profile"
                    )
            if account_ids:
                placeholders = ", ".join("?" for _ in account_ids)
                self.connection.execute(
                    f"""
                    UPDATE accounts
                    SET enabled = 0, updated_at = ?
                    WHERE id NOT IN ({placeholders})
                    """,
                    (timestamp, *account_ids),
                )
            else:
                self.connection.execute(
                    "UPDATE accounts SET enabled = 0, updated_at = ?",
                    (timestamp,),
                )
            self.connection.executemany(
                """
                INSERT INTO accounts (
                    id, platform, profile_ref, enabled, onboarded, auth_state,
                    label, visible_identity, onboarded_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET
                    enabled = excluded.enabled,
                    onboarded = excluded.onboarded,
                    auth_state = excluded.auth_state,
                    label = excluded.label,
                    visible_identity = excluded.visible_identity,
                    onboarded_at = excluded.onboarded_at,
                    updated_at = excluded.updated_at
                """,
                (
                    (
                        account.id,
                        account.platform.value,
                        account.profile_ref,
                        account.enabled,
                        account.onboarded,
                        account.auth_state.value,
                        account.label,
                        account.visible_identity,
                        account.onboarded_at,
                        timestamp,
                        timestamp,
                    )
                    for account in accounts
                ),
            )

    def eligible_accounts(self, platform: Platform) -> tuple[Account, ...]:
        rows = self.connection.execute(
            """
            SELECT id, platform, profile_ref, enabled, onboarded, auth_state,
                   label, visible_identity, onboarded_at
            FROM accounts
            WHERE platform = ?
              AND enabled = 1
              AND onboarded = 1
              AND auth_state = ?
            ORDER BY id
            """,
            (platform.value, AuthState.READY.value),
        ).fetchall()
        return tuple(
            Account(
                id=str(row["id"]),
                platform=Platform(str(row["platform"])),
                profile_ref=str(row["profile_ref"]),
                label=row["label"],
                visible_identity=row["visible_identity"],
                enabled=bool(row["enabled"]),
                onboarded=bool(row["onboarded"]),
                auth_state=AuthState(str(row["auth_state"])),
                onboarded_at=row["onboarded_at"],
            )
            for row in rows
        )

    def get_account(self, account_id: str) -> Account:
        row = self.connection.execute(
            """
            SELECT id, platform, profile_ref, enabled, onboarded, auth_state,
                   label, visible_identity, onboarded_at
            FROM accounts
            WHERE id = ?
            """,
            (account_id,),
        ).fetchone()
        if row is None:
            raise KeyError(account_id)
        return Account(
            id=str(row["id"]),
            platform=Platform(str(row["platform"])),
            profile_ref=str(row["profile_ref"]),
            label=row["label"],
            visible_identity=row["visible_identity"],
            enabled=bool(row["enabled"]),
            onboarded=bool(row["onboarded"]),
            auth_state=AuthState(str(row["auth_state"])),
            onboarded_at=row["onboarded_at"],
        )

    def save_run(self, plan: RunPlan) -> None:
        targets_json = json.dumps(
            [
                {
                    "platform": target.platform.value,
                    "source_url": target.source_url,
                    "canonical_url": target.canonical_url,
                    "eligible_count": target.eligible_count,
                    "desired_count": target.desired_count,
                    "selected_count": target.selected_count,
                }
                for target in plan.targets
            ],
            separators=(",", ":"),
            sort_keys=True,
        )
        with self.transaction():
            self.connection.execute(
                """
                INSERT INTO runs (id, created_at, targets_json, state, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    plan.id,
                    plan.created_at,
                    targets_json,
                    RunState.PENDING.value,
                    plan.created_at,
                ),
            )
            self.connection.executemany(
                """
                INSERT INTO jobs (
                    id, run_id, account_id, platform, source_url,
                    canonical_url, position, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    (
                        job.id,
                        job.run_id,
                        job.account_id,
                        job.platform.value,
                        job.source_url,
                        job.canonical_url,
                        job.position,
                        job.created_at,
                    )
                    for job in plan.jobs
                ),
            )

    def load_run(self, run_id: str) -> RunPlan:
        run = self.connection.execute(
            "SELECT id, created_at, targets_json FROM runs WHERE id = ?",
            (run_id,),
        ).fetchone()
        if run is None:
            raise KeyError(run_id)
        raw_targets = json.loads(str(run["targets_json"]))
        targets = tuple(
            PlatformTarget(
                platform=Platform(value["platform"]),
                source_url=value["source_url"],
                canonical_url=value["canonical_url"],
                eligible_count=int(value["eligible_count"]),
                desired_count=int(value["desired_count"]),
                selected_count=int(value["selected_count"]),
            )
            for value in raw_targets
        )
        rows = self.connection.execute(
            """
            SELECT id, run_id, account_id, platform, source_url, canonical_url,
                   position, created_at
            FROM jobs
            WHERE run_id = ?
            ORDER BY position
            """,
            (run_id,),
        ).fetchall()
        jobs = tuple(
            PlannedJob(
                id=str(row["id"]),
                run_id=str(row["run_id"]),
                account_id=str(row["account_id"]),
                platform=Platform(str(row["platform"])),
                source_url=str(row["source_url"]),
                canonical_url=str(row["canonical_url"]),
                position=int(row["position"]),
                created_at=str(row["created_at"]),
            )
            for row in rows
        )
        return RunPlan(
            id=str(run["id"]),
            created_at=str(run["created_at"]),
            targets=targets,
            jobs=jobs,
        )

    def latest_run_id(self) -> str:
        row = self.connection.execute(
            "SELECT id FROM runs ORDER BY created_at DESC, rowid DESC LIMIT 1"
        ).fetchone()
        if row is None:
            raise KeyError("no saved runs")
        return str(row["id"])

    def run_state(self, run_id: str) -> RunState:
        row = self.connection.execute(
            "SELECT state FROM runs WHERE id = ?", (run_id,)
        ).fetchone()
        if row is None:
            raise KeyError(run_id)
        return RunState(str(row["state"]))

    def set_run_state(self, run_id: str, state: RunState) -> None:
        result = self.connection.execute(
            "UPDATE runs SET state = ?, updated_at = ? WHERE id = ?",
            (state.value, self.timestamp(), run_id),
        )
        if result.rowcount != 1:
            raise KeyError(run_id)

    def list_jobs(self, run_id: str) -> tuple[ReviewJob, ...]:
        rows = self.connection.execute(
            """
            SELECT id, run_id, account_id, platform, source_url, canonical_url,
                   position, state, created_at, completed_at, skip_reason,
                   interrupted, error, confirmed_original_url,
                   confirmed_canonical_url, confirmed_source, confirmed_at
            FROM jobs
            WHERE run_id = ?
            ORDER BY position
            """,
            (run_id,),
        ).fetchall()
        return tuple(self._review_job(row) for row in rows)

    def get_job(self, job_id: str) -> ReviewJob:
        row = self.connection.execute(
            """
            SELECT id, run_id, account_id, platform, source_url, canonical_url,
                   position, state, created_at, completed_at, skip_reason,
                   interrupted, error, confirmed_original_url,
                   confirmed_canonical_url, confirmed_source, confirmed_at
            FROM jobs WHERE id = ?
            """,
            (job_id,),
        ).fetchone()
        if row is None:
            raise KeyError(job_id)
        return self._review_job(row)

    @staticmethod
    def _review_job(row: sqlite3.Row) -> ReviewJob:
        return ReviewJob(
            id=str(row["id"]),
            run_id=str(row["run_id"]),
            account_id=str(row["account_id"]),
            platform=Platform(str(row["platform"])),
            source_url=str(row["source_url"]),
            canonical_url=str(row["canonical_url"]),
            position=int(row["position"]),
            state=JobState(str(row["state"])),
            created_at=str(row["created_at"]),
            completed_at=row["completed_at"],
            skip_reason=row["skip_reason"],
            interrupted=bool(row["interrupted"]),
            error=row["error"],
            confirmed_original_url=row["confirmed_original_url"],
            confirmed_canonical_url=row["confirmed_canonical_url"],
            confirmed_source=row["confirmed_source"],
            confirmed_at=row["confirmed_at"],
        )

    def first_unfinished_job(self, run_id: str) -> ReviewJob | None:
        row = self.connection.execute(
            """
            SELECT id
            FROM jobs
            WHERE run_id = ?
              AND state = ?
            ORDER BY position
            LIMIT 1
            """,
            (
                run_id,
                JobState.PENDING.value,
            ),
        ).fetchone()
        return None if row is None else self.get_job(str(row["id"]))

    def transition_job(
        self,
        job_id: str,
        expected: tuple[JobState, ...],
        state: JobState,
        *,
        completed_at: str | None | object = _UNSET,
        skip_reason: str | None | object = _UNSET,
        interrupted: bool | None = None,
        error: str | None | object = _UNSET,
    ) -> bool:
        placeholders = ", ".join("?" for _ in expected)
        assignments = ["state = ?"]
        values: list[object] = [state.value]
        for column, value in (
            ("completed_at", completed_at),
            ("skip_reason", skip_reason),
            ("error", error),
        ):
            if value is not _UNSET:
                assignments.append(f"{column} = ?")
                values.append(value)
        if interrupted is not None:
            assignments.append("interrupted = ?")
            values.append(interrupted)
        values.extend((job_id, *(item.value for item in expected)))
        result = self.connection.execute(
            f"""
            UPDATE jobs
            SET {", ".join(assignments)}
            WHERE id = ? AND state IN ({placeholders})
            """,
            values,
        )
        return result.rowcount == 1

    def complete_or_skip_job(
        self, job_id: str, state: JobState, reason: str | None = None
    ) -> bool:
        if state not in {JobState.REVIEW_COMPLETED, JobState.SKIPPED}:
            raise ValueError("job must be completed or skipped")
        with self.transaction():
            changed = self.transition_job(
                job_id,
                (JobState.IN_REVIEW,),
                state,
                completed_at=self.timestamp(),
                skip_reason=reason,
            )
            if not changed:
                return False
            job = self.get_job(job_id)
            unfinished = self.first_unfinished_job(job.run_id)
            self.set_run_state(
                job.run_id,
                RunState.COMPLETED if unfinished is None else RunState.ACTIVE,
            )
            return True

    def pause_job(self, job_id: str) -> bool:
        with self.transaction():
            changed = self.transition_job(
                job_id,
                (JobState.OPENING, JobState.IN_REVIEW),
                JobState.PAUSED,
                interrupted=True,
            )
            if changed:
                self.set_run_state(self.get_job(job_id).run_id, RunState.PAUSED)
            return changed

    def reset_job(self, job_id: str) -> bool:
        return self.transition_job(
            job_id,
            (
                JobState.PAUSED,
                JobState.REAUTH_REQUIRED,
                JobState.WRONG_ACCOUNT,
                JobState.FAILED,
            ),
            JobState.PENDING,
        )

    def retry_blocked_jobs(self, run_id: str) -> int:
        result = self.connection.execute(
            """
            UPDATE jobs
            SET state = ?, error = NULL, completed_at = NULL,
                skip_reason = NULL, interrupted = 0
            WHERE run_id = ? AND state IN (?, ?, ?)
            """,
            (
                JobState.PENDING.value,
                run_id,
                JobState.REAUTH_REQUIRED.value,
                JobState.WRONG_ACCOUNT.value,
                JobState.FAILED.value,
            ),
        )
        return result.rowcount

    def retry_blocked_job(self, run_id: str, job_id: str) -> bool:
        result = self.connection.execute(
            """
            UPDATE jobs
            SET state = ?, error = NULL, completed_at = NULL,
                skip_reason = NULL, interrupted = 0
            WHERE run_id = ? AND id = ? AND state IN (?, ?, ?)
            """,
            (
                JobState.PENDING.value,
                run_id,
                job_id,
                JobState.REAUTH_REQUIRED.value,
                JobState.WRONG_ACCOUNT.value,
                JobState.FAILED.value,
            ),
        )
        return result.rowcount == 1

    def reconcile_interrupted(self, run_id: str) -> int:
        with self.transaction():
            result = self.connection.execute(
                """
                UPDATE jobs
                SET state = ?, interrupted = 1, completed_at = NULL,
                    skip_reason = NULL
                WHERE run_id = ? AND state IN (?, ?, ?)
                """,
                (
                    JobState.PENDING.value,
                    run_id,
                    JobState.OPENING.value,
                    JobState.IN_REVIEW.value,
                    JobState.PAUSED.value,
                ),
            )
            self.set_run_state(run_id, RunState.ACTIVE)
            return result.rowcount

    def confirm_current_url(
        self,
        job_id: str,
        *,
        original_url: str,
        canonical_url: str,
        source: str,
    ) -> None:
        result = self.connection.execute(
            """
            UPDATE jobs
            SET confirmed_original_url = ?, confirmed_canonical_url = ?,
                confirmed_source = ?, confirmed_at = ?
            WHERE id = ? AND state = ?
            """,
            (
                original_url,
                canonical_url,
                source,
                self.timestamp(),
                job_id,
                JobState.IN_REVIEW.value,
            ),
        )
        if result.rowcount != 1:
            raise ValueError("URL confirmation requires an active review job")

    def save_confirmed_video(
        self,
        job_id: str,
        *,
        original_url: str,
        canonical_url: str,
        source: str,
        note: str | None,
        maximum: int,
    ) -> bool:
        with self.transaction():
            job = self.get_job(job_id)
            if (
                job.confirmed_original_url != original_url
                or job.confirmed_canonical_url != canonical_url
                or job.confirmed_source != source
            ):
                raise ValueError(
                    "saved URL must match the job's explicitly confirmed URL"
                )
            is_seed = canonical_url == job.canonical_url
            if not is_seed:
                seed = self.connection.execute(
                    """
                    SELECT 1 FROM saved_videos
                    WHERE job_id = ? AND canonical_url = ?
                    """,
                    (job.id, job.canonical_url),
                ).fetchone()
                if seed is None:
                    raise ValueError(
                        "save the seed first; confirm the seed URL, save it, "
                        "then retry the feed video"
                    )
            duplicate = self.connection.execute(
                """
                SELECT 1 FROM saved_videos
                WHERE job_id = ? AND canonical_url = ?
                """,
                (job.id, canonical_url),
            ).fetchone()
            if duplicate is not None:
                return False
            count = int(
                self.connection.execute(
                    "SELECT COUNT(*) FROM saved_videos WHERE job_id = ?",
                    (job.id,),
                ).fetchone()[0]
            )
            if count >= maximum:
                raise ValueError(
                    f"configured save cap of {maximum} videos has been reached"
                )
            ordinal = count + 1
            persisted_source = (
                "seed_confirmed" if is_seed else f"{source}_confirmed"
            )
            self._insert_saved_video(
                job=job,
                original_url=original_url,
                canonical_url=canonical_url,
                origin="seed" if is_seed else "feed",
                source=persisted_source,
                note=note,
                ordinal=ordinal,
            )
            return True

    def _insert_saved_video(
        self,
        *,
        job: ReviewJob,
        original_url: str,
        canonical_url: str,
        origin: str,
        source: str,
        note: str | None,
        ordinal: int,
    ) -> None:
        self.connection.execute(
            """
            INSERT INTO saved_videos (
                id, account_id, platform, original_url, canonical_url,
                run_id, job_id, origin, source, note, ordinal, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"video:{job.id}:{ordinal}",
                job.account_id,
                job.platform.value,
                original_url,
                canonical_url,
                job.run_id,
                job.id,
                origin,
                source,
                note,
                ordinal,
                self.timestamp(),
            ),
        )

    def latest_saved_video(
        self, job_id: str
    ) -> tuple[str, str, str] | None:
        row = self.connection.execute(
            """
            SELECT original_url, canonical_url, source
            FROM saved_videos
            WHERE job_id = ?
            ORDER BY ordinal DESC
            LIMIT 1
            """,
            (job_id,),
        ).fetchone()
        if row is None:
            return None
        return (
            str(row["original_url"]),
            str(row["canonical_url"]),
            str(row["source"]),
        )

    def saved_videos_for_run(self, run_id: str) -> tuple[sqlite3.Row, ...]:
        return tuple(
            self.connection.execute(
                """
                SELECT * FROM saved_videos
                WHERE run_id = ?
                ORDER BY job_id, ordinal
                """,
                (run_id,),
            ).fetchall()
        )

    def save_youtube_oauth(
        self,
        account_id: str,
        *,
        oauth_ref: str,
        scopes: tuple[str, ...],
        channel_id: str,
    ) -> YoutubeOAuthRecord:
        timestamp = self.timestamp()
        self.connection.execute(
            """
            INSERT INTO youtube_oauth (
                account_id, oauth_ref, scopes_json, channel_id, status,
                authorized_at, verified_at, updated_at
            ) VALUES (?, ?, ?, ?, 'ready', ?, ?, ?)
            ON CONFLICT (account_id) DO UPDATE SET
                oauth_ref = excluded.oauth_ref,
                scopes_json = excluded.scopes_json,
                channel_id = excluded.channel_id,
                status = excluded.status,
                authorized_at = excluded.authorized_at,
                verified_at = excluded.verified_at,
                updated_at = excluded.updated_at
            """,
            (
                account_id,
                oauth_ref,
                json.dumps(scopes, separators=(",", ":")),
                channel_id,
                timestamp,
                timestamp,
                timestamp,
            ),
        )
        record = self.youtube_oauth(account_id)
        if record is None:
            raise RuntimeError("OAuth record was not persisted")
        return record

    def youtube_oauth(self, account_id: str) -> YoutubeOAuthRecord | None:
        row = self.connection.execute(
            "SELECT * FROM youtube_oauth WHERE account_id = ?",
            (account_id,),
        ).fetchone()
        if row is None:
            return None
        return YoutubeOAuthRecord(
            account_id=str(row["account_id"]),
            oauth_ref=str(row["oauth_ref"]),
            scopes=tuple(json.loads(str(row["scopes_json"]))),
            channel_id=str(row["channel_id"]),
            status=str(row["status"]),
            authorized_at=str(row["authorized_at"]),
            verified_at=str(row["verified_at"]),
            updated_at=str(row["updated_at"]),
        )

    def set_youtube_oauth_status(self, account_id: str, status: str) -> None:
        result = self.connection.execute(
            """
            UPDATE youtube_oauth SET status = ?, updated_at = ?
            WHERE account_id = ?
            """,
            (status, self.timestamp(), account_id),
        )
        if result.rowcount != 1:
            raise KeyError(account_id)

    def clear_youtube_oauth(self, account_id: str) -> None:
        self.connection.execute(
            "DELETE FROM youtube_oauth WHERE account_id = ?", (account_id,)
        )

    def create_api_action(
        self,
        *,
        request_id: str,
        account_id: str,
        action: str,
        target: str,
        text: str | None = None,
        rating: str | None = None,
        baseline_rating: str | None = None,
    ) -> ApiAction:
        timestamp = self.timestamp()
        self.connection.execute(
            """
            INSERT INTO api_actions (
                request_id, account_id, platform, action, target, text, rating,
                baseline_rating, approval_at, status, unknown, created_at,
                updated_at
            ) VALUES (?, ?, 'youtube', ?, ?, ?, ?, ?, ?, 'intent', 0, ?, ?)
            """,
            (
                request_id,
                account_id,
                action,
                target,
                text,
                rating,
                baseline_rating,
                timestamp,
                timestamp,
                timestamp,
            ),
        )
        return self.api_action(request_id)

    def complete_api_action(
        self,
        request_id: str,
        *,
        status: str,
        remote_id: str | None = None,
        result_rating: str | None = None,
        error: str | None = None,
        unknown: bool = False,
    ) -> ApiAction:
        result = self.connection.execute(
            """
            UPDATE api_actions
            SET status = ?, remote_id = ?, result_rating = ?, error = ?,
                unknown = ?, updated_at = ?
            WHERE request_id = ?
            """,
            (
                status,
                remote_id,
                result_rating,
                error,
                unknown,
                self.timestamp(),
                request_id,
            ),
        )
        if result.rowcount != 1:
            raise KeyError(request_id)
        return self.api_action(request_id)

    def api_action(self, request_id: str) -> ApiAction:
        row = self.connection.execute(
            "SELECT * FROM api_actions WHERE request_id = ?", (request_id,)
        ).fetchone()
        if row is None:
            raise KeyError(request_id)
        return self._api_action(row)

    def record_api_action_observation(
        self, request_id: str, notes: str
    ) -> ApiAction:
        result = self.connection.execute(
            """
            UPDATE api_actions
            SET observation_notes = ?, updated_at = ?
            WHERE request_id = ?
            """,
            (notes, self.timestamp(), request_id),
        )
        if result.rowcount != 1:
            raise KeyError(request_id)
        return self.api_action(request_id)

    def api_actions(self) -> tuple[ApiAction, ...]:
        rows = self.connection.execute(
            "SELECT * FROM api_actions ORDER BY rowid"
        ).fetchall()
        return tuple(self._api_action(row) for row in rows)

    @staticmethod
    def _api_action(row: sqlite3.Row) -> ApiAction:
        return ApiAction(
            request_id=str(row["request_id"]),
            account_id=str(row["account_id"]),
            action=str(row["action"]),
            target=str(row["target"]),
            text=row["text"],
            rating=row["rating"],
            baseline_rating=row["baseline_rating"],
            approval_at=str(row["approval_at"]),
            status=str(row["status"]),
            remote_id=row["remote_id"],
            result_rating=row["result_rating"],
            observation_notes=row["observation_notes"],
            error=row["error"],
            unknown=bool(row["unknown"]),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    def summary(self, run_id: str) -> RunSummary:
        counts = {
            JobState(str(row["state"])): int(row["count"])
            for row in self.connection.execute(
                """
                SELECT state, COUNT(*) AS count
                FROM jobs WHERE run_id = ? GROUP BY state
                """,
                (run_id,),
            ).fetchall()
        }
        pending_states = {
            JobState.PENDING,
            JobState.OPENING,
            JobState.IN_REVIEW,
            JobState.PAUSED,
        }
        return RunSummary(
            selected=sum(counts.values()),
            reviewed=counts.get(JobState.REVIEW_COMPLETED, 0),
            skipped=counts.get(JobState.SKIPPED, 0),
            pending=sum(counts.get(state, 0) for state in pending_states),
            reauth_required=counts.get(JobState.REAUTH_REQUIRED, 0),
            wrong_account=counts.get(JobState.WRONG_ACCOUNT, 0),
            failed=counts.get(JobState.FAILED, 0),
        )
