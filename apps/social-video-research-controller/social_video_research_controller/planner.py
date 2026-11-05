from __future__ import annotations

import random
import uuid
from collections.abc import Iterable, Mapping
from typing import Protocol

from social_video_research_controller.config import AppConfig
from social_video_research_controller.models import (
    PlannedJob,
    Platform,
    PlatformTarget,
    RunPlan,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.urls import (
    DnsResolver,
    RedirectResolver,
    parse_video_url,
    resolve_host_addresses,
    resolve_redirect_once,
)


class RandomSource(Protocol):
    def randint(self, a: int, b: int) -> int: ...

    def sample(self, population: list[str], k: int) -> list[str]: ...


RunInputs = Mapping[Platform, str] | Iterable[tuple[Platform, str]]


class RunPlanner:
    def __init__(
        self,
        database: Database,
        config: AppConfig,
        random_source: RandomSource | None = None,
        redirect_resolver: RedirectResolver = resolve_redirect_once,
        dns_resolver: DnsResolver = resolve_host_addresses,
    ) -> None:
        self._database = database
        self._config = config
        self._random = random_source or random.SystemRandom()
        self._redirect_resolver = redirect_resolver
        self._dns_resolver = dns_resolver

    def create_run(self, inputs: RunInputs) -> RunPlan:
        entries = list(inputs.items()) if isinstance(inputs, Mapping) else list(inputs)
        normalized: list[tuple[Platform, str]] = []
        seen: set[Platform] = set()
        for raw_platform, value in entries:
            platform = Platform(raw_platform)
            if platform in seen:
                raise ValueError(f"only one URL is allowed for {platform.value}")
            seen.add(platform)
            normalized.append((platform, value))

        run_id = str(uuid.uuid4())
        created_at = self._database.timestamp()
        targets: list[PlatformTarget] = []
        jobs: list[PlannedJob] = []
        next_position = 0
        for platform, value in normalized:
            parsed = parse_video_url(
                value,
                platform,
                redirect_resolver=self._redirect_resolver,
                dns_resolver=self._dns_resolver,
            )
            eligible = self._database.eligible_accounts(platform)
            desired = self._random.randint(
                self._config.selection.minimum,
                self._config.selection.maximum,
            )
            selected_count = min(desired, len(eligible))
            selected_ids = self._random.sample(
                [account.id for account in eligible],
                selected_count,
            )
            targets.append(
                PlatformTarget(
                    platform=platform,
                    source_url=parsed.original,
                    canonical_url=parsed.canonical,
                    eligible_count=len(eligible),
                    desired_count=desired,
                    selected_count=selected_count,
                )
            )
            for account_id in selected_ids:
                jobs.append(
                    PlannedJob(
                        id=str(uuid.uuid4()),
                        run_id=run_id,
                        account_id=account_id,
                        platform=platform,
                        source_url=parsed.original,
                        canonical_url=parsed.canonical,
                        position=next_position,
                        created_at=created_at,
                    )
                )
                next_position += 1

        plan = RunPlan(
            id=run_id,
            created_at=created_at,
            targets=tuple(targets),
            jobs=tuple(jobs),
        )
        self._database.save_run(plan)
        return plan

    def load_run(self, run_id: str) -> RunPlan:
        return self._database.load_run(run_id)
