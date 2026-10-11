import { createClientUuid } from "@/features/planner/calendar-format";
import type {
  PlannerDayDetailEntry,
  PlannerWorkUnit,
} from "@/features/planner/calendar-surface.types";
import {
  draftCommandEntryKey,
  type PlannerDraftCommand,
} from "@/lib/planner/draft-commands";

export interface DraftMoveSource {
  entry: PlannerDayDetailEntry;
  unit: PlannerWorkUnit;
}

export interface DraftCommandState {
  /** Presentation metadata for pending moves whose saved source leaves the loaded window. */
  moveSources: Record<string, DraftMoveSource>;
  commands: PlannerDraftCommand[];
  nextSequence: number;
}

export type DraftCommandAction =
  | {
      type: "upsert_move";
      goalId: string;
      unitKey: string;
      scheduledDate: string | null;
      sourceDate: string;
      source?: DraftMoveSource;
    }
  | {
      type: "upsert_time_override";
      goalId: string;
      unitKey: string;
      localTime: string;
    }
  | {
      type: "clear_time_override";
      goalId: string;
      unitKey: string;
    }
  | {
      type: "remove_kind";
      kind:
        | "move_item"
        | "set_item_time_override"
        | "clear_item_time_override";
      goalId: string;
      unitKey: string;
    }
  | {
      type: "remove_entries";
      entries: Array<{ goalId: string; unitKey: string }>;
    }
  | { type: "clear" };

export const initialDraftCommandState: DraftCommandState = {
  commands: [],
  moveSources: {},
  nextSequence: 0,
};

function commandTargetsEntry(
  command: PlannerDraftCommand,
  goalId: string,
  unitKey: string
) {
  return command.goalId === goalId && command.unitKey === unitKey;
}

function retainMoveSources(
  sources: DraftCommandState["moveSources"],
  commands: PlannerDraftCommand[]
) {
  const keys = new Set(
    commands
      .filter((command) => command.kind === "move_item")
      .map(draftCommandEntryKey)
  );
  return Object.fromEntries(
    Object.entries(sources).filter(([key]) => keys.has(key))
  );
}

export function draftCommandReducer(
  state: DraftCommandState,
  action: DraftCommandAction
): DraftCommandState {
  if (action.type === "clear") {
    return initialDraftCommandState;
  }

  if (action.type === "remove_kind") {
    const commands = state.commands.filter(
      (command) =>
        !(
          command.kind === action.kind &&
          commandTargetsEntry(command, action.goalId, action.unitKey)
        )
    );
    return {
      ...state,
      commands,
      moveSources: retainMoveSources(state.moveSources, commands),
    };
  }
  if (action.type === "remove_entries") {
    const keys = new Set(
      action.entries.map((entry) => `${entry.goalId}:${entry.unitKey}`)
    );
    if (keys.size === 0) {
      return state;
    }
    const commands = state.commands.filter(
      (command) => !keys.has(draftCommandEntryKey(command))
    );
    return {
      ...state,
      commands,
      moveSources: retainMoveSources(state.moveSources, commands),
    };
  }

  const key = draftCommandEntryKey(action);
  const moveSources =
    action.type === "upsert_move" && action.source
      ? { ...state.moveSources, [key]: state.moveSources[key] ?? action.source }
      : state.moveSources;

  const actionKind =
    action.type === "upsert_move"
      ? "move_item"
      : action.type === "upsert_time_override"
        ? "set_item_time_override"
        : "clear_item_time_override";

  const existingIndex = state.commands.findIndex(
    (command) =>
      command.kind === actionKind &&
      commandTargetsEntry(command, action.goalId, action.unitKey)
  );

  if (existingIndex >= 0) {
    const existingCommand = state.commands[existingIndex];
    const identity = {
      id: existingCommand.id,
      sequence: existingCommand.sequence,
      goalId: existingCommand.goalId,
      unitKey: action.unitKey,
    };
    const nextCommand: PlannerDraftCommand =
      action.type === "upsert_move"
        ? {
            ...identity,
            kind: "move_item",
            scheduledDate: action.scheduledDate,
            sourceDate:
              existingCommand.kind === "move_item"
                ? existingCommand.sourceDate
                : action.sourceDate,
          }
        : action.type === "upsert_time_override"
          ? {
              ...identity,
              kind: "set_item_time_override",
              localTime: action.localTime,
            }
          : {
              ...identity,
              kind: "clear_item_time_override",
            };
    const nextCommands = [...state.commands];
    nextCommands[existingIndex] = nextCommand;
    return {
      ...state,
      commands: nextCommands,
      moveSources,
    };
  }

  const nextSequence = state.nextSequence + 1;
  const nextCommand: PlannerDraftCommand =
    action.type === "upsert_move"
      ? {
          id: createClientUuid(),
          sequence: nextSequence,
          kind: "move_item",
          goalId: action.goalId,
          unitKey: action.unitKey,
          scheduledDate: action.scheduledDate,
          sourceDate: action.sourceDate,
        }
      : action.type === "upsert_time_override"
        ? {
            id: createClientUuid(),
            sequence: nextSequence,
            kind: "set_item_time_override",
            goalId: action.goalId,
            unitKey: action.unitKey,
            localTime: action.localTime,
          }
        : {
            id: createClientUuid(),
            sequence: nextSequence,
            kind: "clear_item_time_override",
            goalId: action.goalId,
            unitKey: action.unitKey,
          };

  return {
    commands: [...state.commands, nextCommand],
    moveSources,
    nextSequence,
  };
}

export function selectDraftCommands(state: DraftCommandState) {
  return state.commands;
}

export function selectDraftEntries(state: DraftCommandState) {
  const entriesByKey = new Map<string, { goalId: string; unitKey: string }>();
  for (const command of state.commands) {
    const entryKey = draftCommandEntryKey(command);
    if (!entriesByKey.has(entryKey)) {
      entriesByKey.set(entryKey, {
        goalId: command.goalId,
        unitKey: command.unitKey,
      });
    }
  }
  return Array.from(entriesByKey.values());
}
