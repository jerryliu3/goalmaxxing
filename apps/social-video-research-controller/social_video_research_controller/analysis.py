from __future__ import annotations

from collections.abc import Mapping

from social_video_research_controller.models import Account


def analyze_video(metadata: Mapping[str, object], account: Account) -> None:
    raise NotImplementedError("AI analysis is not implemented")
