"use client";

import { createContext, useContext, useMemo, useReducer, type Dispatch, type ReactNode } from "react";
import {
  INITIAL_STUDY_STATE,
  studyReducer,
  type StudyAction,
  type StudyState,
} from "@/features/ux-mobile/model";

const StudyContext = createContext<{ state: StudyState; dispatch: Dispatch<StudyAction> } | null>(null);

/** One seeded week per concept: completions, staged moves, and kudos stay local to the prototype. */
export function StudyProvider({
  children,
  initialState = INITIAL_STUDY_STATE,
}: {
  children: ReactNode;
  initialState?: StudyState;
}) {
  const [state, dispatch] = useReducer(studyReducer, initialState);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudy() {
  const value = useContext(StudyContext);
  if (!value) throw new Error("useStudy must be used inside StudyProvider");
  return value;
}
