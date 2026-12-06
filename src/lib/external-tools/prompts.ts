import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

interface PromptSpec {
  name: string;
  title: string;
  description: string;
  argsSchema?: Record<string, z.ZodType<string | undefined>>;
  buildText: (args: Record<string, string | undefined>) => string;
}

const PROMPTS: readonly PromptSpec[] = [
  {
    name: "daily_checkin_and_plan",
    title: "Daily check-in & plan",
    description: "Run a daily morning review and plan today using your assistant's own AI tokens.",
    argsSchema: {
      asOfDate: z.string().optional().describe("Optional YYYY-MM-DD local date override."),
    },
    buildText: ({ asOfDate }) => [
      "Run a Goalmaxxing daily check-in and today plan using deterministic tools (do not call any Goalmaxxing AI).",
      asOfDate ? `Use asOfDate=${asOfDate}.` : "1. Call get_account first to get the user's timezone and today.",
      "2. Call list_coach_memories to load any saved user scheduling constraints and preferences.",
      "3. Call get_briefing with kind=\"daily\" (and asOfDate if specified) to read yesterday's recap, today's placed sessions, recoverable misses, unscheduled live goals, and calendar tasks.",
      "4. Call get_goal_forecast with default horizons [1, 7, 30, 90] to spot urgent deadlines and near-term workload.",
      "5. Present a calm, concise summary respecting saved coach memories: what landed yesterday, what is scheduled today (sessions + tasks), any overdue tasks or recoverable misses, and any urgent goals.",
      "6. Ask before mutating anything. Apply approved edits with set_completion, create_task, set_task_schedule, create_coach_memory, or preview_plan -> publish_plan.",
    ].join("\n"),
  },
  {
    name: "weekly_recap_and_plan",
    title: "Weekly recap & plan",
    description: "Review last week's progress, insights, and missed sessions, then shape the week ahead.",
    argsSchema: {
      asOfDate: z.string().optional().describe("Optional YYYY-MM-DD date inside the target week."),
    },
    buildText: ({ asOfDate }) => [
      "Run a Goalmaxxing weekly recap and week-planning session.",
      "1. Call get_account to confirm timezone, today, and weekStartsOn.",
      "2. Call list_coach_memories and list_coach_topics to carry forward saved coaching preferences, intentions, and topic context.",
      `3. Call get_briefing with kind="weekly"${asOfDate ? ` and asOfDate="${asOfDate}"` : ""} for last week's recap and this week's placed work.`,
      "4. Call get_insights for weekday/category completion patterns and get_goal_forecast for [1, 7, 30, 90]-day horizon commitments.",
      "5. If recoverItems > 0, call get_recovery_plan (rebalance=true to see even-spread options alongside squeeze options).",
      "6. Summarize how last week landed, highlight unscheduled or behind goals, propose concrete schedule changes, and use preview_plan (solveIntent=\"stable\") -> show diff -> publish_plan only after user approval.",
    ].join("\n"),
  },
  {
    name: "goal_horizon_forecast",
    title: "Goal horizon forecast",
    description: "Analyze near-term, medium-term, and long-term goals based on end dates, pace, and workload.",
    argsSchema: {
      horizonsDays: z.string().optional().describe("Comma-separated day horizons, e.g. \"1,7,30,90\"."),
      category: z.string().optional().describe("Optional goal category filter."),
    },
    buildText: ({ horizonsDays, category }) => {
      const parsedHorizons = horizonsDays
        ? horizonsDays
            .replace(/[\[\]\s]/g, "")
            .split(",")
            .map(Number)
            .filter((days) => Number.isInteger(days) && days > 0)
        : [];
      const horizonsArg = JSON.stringify(parsedHorizons.length > 0 ? parsedHorizons : [1, 7, 30, 90]);
      return [
        "Forecast the user's Goalmaxxing goals across configurable time horizons.",
        "1. Call get_account for timezone and today.",
        `2. Call get_goal_forecast with horizonsDays=${horizonsArg}${category ? ` and category=${JSON.stringify(category)}` : ""}.`,
        "3. Group findings cleanly into near-term, medium-term, and longer-term/ongoing goals using endingWithinHorizons, remainingRequiredUnits, requiredPacePerWeek, estimatedMinutesPerSession, and riskStatus.",
        "4. Call out any at_risk, behind, or unplaceable goals and suggest concrete remedies (reschedule via preview_plan, run prepare_plan for unplaced open sessions, or adjust goal target/end date via update_goal after approval).",
      ].join("\n");
    },
  },
  {
    name: "missed_session_recovery",
    title: "Missed-session recovery",
    description: "Triage slipped sessions still inside their credit window and stage approved moves or let-gos.",
    argsSchema: {
      rebalance: z.string().optional().describe("\"true\" to spread future sessions evenly, \"false\" (default) to move only missed sessions."),
    },
    buildText: ({ rebalance }) => [
      "Run Goalmaxxing missed-session recovery triage.",
      "1. Call get_account for timezone and today.",
      `2. Call get_recovery_plan with rebalance=${rebalance === "true" ? "true" : "false"}.`,
      "3. For each recoverable missed session, present its goal, missedDate, windowEnd, suggested date, reason, and alternative open dayOptions.",
      "4. For user-approved moves, construct move_item draftCommands, call preview_plan (solveIntent=\"stable\"), show the exact diff, and call publish_plan on confirmation.",
      "5. For sessions the user chooses to let go, call dismiss_recovery.",
    ].join("\n"),
  },
  {
    name: "partner_checkin",
    title: "Duo partner check-in",
    description: "Read-only summary of your active Duo accountability partner's progress, goals, and team feed.",
    buildText: () => [
      "Prepare a supportive read-only Goalmaxxing Duo partner check-in.",
      "1. Call get_team to find the active Duo partner's partnerId and shared teamXp.",
      "2. Pass that partnerId as subjectUserId to get_progress, get_insights, list_goals, and get_goal_forecast (note: partner forecasts intentionally omit private planner schedules).",
      "3. Call get_social_feed with scope=\"team\" for recent shared activity.",
      "4. Summarize shared momentum, upcoming partner deadlines, and encouragement ideas. Never attempt to write to a partner's goals or completions.",
    ].join("\n"),
  },
  {
    name: "coach_memory_sync",
    title: "Coach memory & context sync",
    description: "Review coaching topics, saved memories, and recent coach actions, or save new durable preferences.",
    buildText: () => [
      "Sync Goalmaxxing coaching memory and context with the user.",
      "1. Call list_coach_topics to see the user's active coaching topics, intentions, and summaries.",
      "2. Call list_coach_memories to read saved preferences and observations (both global and topic-scoped).",
      "3. Optionally call list_coach_actions and get_coach_context for recent change history and live coaching facts.",
      "4. Summarize active coaching context and ask if the user wants to save (create_coach_memory), refine (update_coach_memory), or forget (delete_coach_memory) any preference.",
    ].join("\n"),
  },
];

export function registerAccountPrompts(server: McpServer) {
  for (const prompt of PROMPTS) {
    server.registerPrompt(
      prompt.name,
      {
        title: prompt.title,
        description: prompt.description,
        ...(prompt.argsSchema ? { argsSchema: prompt.argsSchema } : {}),
      },
      async (args: Record<string, string | undefined>) => ({
        description: prompt.description,
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: prompt.buildText(args ?? {}),
            },
          },
        ],
      })
    );
  }
}

export const ACCOUNT_PROMPT_NAMES = PROMPTS.map((prompt) => prompt.name);
