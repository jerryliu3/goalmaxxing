import { describe, expect, it } from "vitest";
import {
  challenges,
  checkInRecap,
  goalById,
  goalLifetime,
  goalProfile,
  heatmapWeeks,
  INITIAL_STUDY_STATE,
  nextSession,
  questProgress,
  scoreSeries,
  slippedSessions,
  studyReducer,
  teamProgress,
  todayProgress,
  todaySessions,
  weekProgress,
  weekSessions,
  type StudyAction,
} from "@/features/ux-mobile/model";

function apply(...actions: StudyAction[]) {
  return actions.reduce(studyReducer, INITIAL_STUDY_STATE);
}

function challenge(state: ReturnType<typeof apply>, id: string) {
  return challenges(state).find((item) => item.id === id)!;
}

describe("mobile study model", () => {
  it("seeds the shared Thursday every concept starts from", () => {
    expect(todayProgress(INITIAL_STUDY_STATE)).toEqual({ done: 1, planned: 4 });
    expect(weekProgress(INITIAL_STUDY_STATE)).toEqual({ done: 7, planned: 17 });
    expect(slippedSessions(INITIAL_STUDY_STATE).map((session) => session.id)).toEqual(["strength-tue"]);
    expect(nextSession(INITIAL_STUDY_STATE)?.id).toBe("tempo-thu");
    const scores = scoreSeries(INITIAL_STUDY_STATE);
    expect(scores[scores.length - 1] - scores[scores.length - 2]).toBe(16);
    expect(scores[scores.length - 1]).toBe(412);
  });

  it("keeps a completed session in place and moves every derived number", () => {
    const state = apply({ type: "toggle-complete", id: "tempo-thu" });

    expect(todaySessions(state).map((session) => session.id)).toEqual([
      "deep-thu",
      "tempo-thu",
      "launch-thu",
      "read-thu",
    ]);
    expect(todayProgress(state)).toEqual({ done: 2, planned: 4 });
    expect(nextSession(state)?.id).toBe("launch-thu");
    expect(scoreSeries(state)[11]).toBe(414);
    expect(questProgress(state).total).toBe(17);
    expect(challenge(state, "run12").progress).toBe(10);

    const undone = studyReducer(state, { type: "toggle-complete", id: "tempo-thu" });
    expect(todayProgress(undone)).toEqual({ done: 1, planned: 4 });
  });

  it("stages a move until Save and drops it on Cancel", () => {
    const placement = { date: "2026-10-25", time: "10:00" };
    const staged = apply({ type: "stage-move", id: "strength-tue", placement });

    expect(weekSessions(staged).find((session) => session.id === "strength-tue")).toMatchObject({
      date: "2026-10-25",
      draft: "move",
      status: "upcoming",
      movedFrom: { date: "2026-10-20", time: "18:00" },
    });
    expect(slippedSessions(staged)).toEqual([]);
    expect(studyReducer(staged, { type: "discard" })).toEqual(INITIAL_STUDY_STATE);

    const saved = studyReducer(staged, { type: "save" });
    expect(saved.draft).toEqual({});
    expect(weekSessions(saved).find((session) => session.id === "strength-tue")).toMatchObject({
      date: "2026-10-25",
      draft: null,
    });
  });

  it("previews a let-go and removes the session once saved", () => {
    const staged = apply({ type: "stage-let-go", id: "strength-tue" });
    expect(weekSessions(staged).find((session) => session.id === "strength-tue")?.draft).toBe("let-go");
    expect(weekProgress(staged)).toEqual({ done: 7, planned: 16 });

    const saved = studyReducer(staged, { type: "save" });
    expect(weekSessions(saved).some((session) => session.id === "strength-tue")).toBe(false);
    expect(weekProgress(saved)).toEqual({ done: 7, planned: 16 });
  });

  it("derives partner, team and challenge progress from the same completions", () => {
    expect(questProgress(INITIAL_STUDY_STATE)).toMatchObject({ you: 7, partner: 9, total: 16, target: 20 });
    expect(teamProgress(INITIAL_STUDY_STATE)).toEqual({ you: 7, total: 39, target: 60 });
    expect(challenge(INITIAL_STUDY_STATE, "run12").progress).toBe(9);

    expect(challenge(INITIAL_STUDY_STATE, "deep-sprint")).toMatchObject({ joined: false, progress: 0 });
    expect(challenge(apply({ type: "toggle-join", id: "deep-sprint" }), "deep-sprint")).toMatchObject({
      joined: true,
      progress: 20,
    });
  });

  it("builds thirteen Monday-first heatmap weeks ending this week", () => {
    const weeks = heatmapWeeks(INITIAL_STUDY_STATE);
    expect(weeks).toHaveLength(13);
    expect(weeks.every((week) => week.length === 7)).toBe(true);

    const current = weeks[weeks.length - 1];
    expect(current[0].date).toBe("2026-10-19");
    expect(current[3]).toMatchObject({ date: "2026-10-22", count: 1, future: false });
    expect(current[4].future).toBe(true);
  });

  it("climbs a goal's profile week by week to its lifetime total", () => {
    const tempo = goalById("tempo");
    const profile = goalProfile(INITIAL_STUDY_STATE, tempo);
    expect(profile[0].weekStart).toBe("2026-07-27");
    expect(profile[profile.length - 1]).toEqual({
      weekStart: "2026-10-19",
      total: goalLifetime(INITIAL_STUDY_STATE, "tempo"),
    });
    expect(profile.every((point, index) => index === 0 || point.total >= profile[index - 1].total)).toBe(true);

    const after = goalProfile(apply({ type: "toggle-complete", id: "tempo-thu" }), tempo);
    expect(after[after.length - 1].total).toBe(profile[profile.length - 1].total + 1);
  });

  it("recaps the days since the last check-in", () => {
    const recap = checkInRecap(INITIAL_STUDY_STATE);
    expect(recap.sessions.map((session) => session.id)).toEqual(["deep-tue", "strength-tue", "read-tue", "deep-wed"]);
    expect(recap).toMatchObject({ done: 3, planned: 4 });
  });
});
