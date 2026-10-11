"use client";

import { useEffect, useId, useState } from "react";
import { format } from "date-fns";
import { ChevronRight } from "lucide-react";
import { DEFAULT_GOAL_CATEGORIES, getCategoryLabel, getCategorySelectionFromValue } from "@/lib/goals/category";
import type { Goal } from "@/lib/goals/types";
import type { FolioEntry } from "./folio-model";
import styles from "./folio.module.css";

export const GOALS_ARCHIVE_OPEN_KEY = "goals-archive-open";

function readArchiveOpen() {
  try {
    return sessionStorage.getItem(GOALS_ARCHIVE_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

function writeArchiveOpen(open: boolean) {
  try {
    if (open) sessionStorage.setItem(GOALS_ARCHIVE_OPEN_KEY, "1");
    else sessionStorage.removeItem(GOALS_ARCHIVE_OPEN_KEY);
  } catch {
    // Private mode can block storage. The section still toggles for this view.
  }
}

function archiveRowMeta(goal: Goal) {
  const day = goal.archived_at?.slice(0, 10);
  const parts = day?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (parts) return format(new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])), "MMM d, yyyy");
  const selection = getCategorySelectionFromValue(goal.category, DEFAULT_GOAL_CATEGORIES, goal.category_key);
  return getCategoryLabel(selection.selection, selection.customValue);
}

/**
 * Archived goals stay out of the current-card grid. The section is collapsed
 * until opened, and each row only names the goal. Restore lives on the goal
 * itself, so scanning the list cannot put one back.
 */
export function ArchivedGoals({
  entries,
  headingId,
  anchorId,
  onOpen,
}: {
  entries: FolioEntry[];
  headingId: string;
  anchorId?: string;
  onOpen?: (goalId: string) => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(readArchiveOpen());
  }, []);

  const toggle = () => {
    setOpen((current) => {
      const next = !current;
      writeArchiveOpen(next);
      return next;
    });
  };

  return (
    <section id={anchorId} aria-labelledby={headingId}>
      <h2 id={headingId} className="type-title text-2xl">
        <button
          type="button"
          className={styles.archiveToggle}
          aria-expanded={open}
          aria-controls={listId}
          onClick={toggle}
        >
          <span className={styles.archiveLabel}>
            <ChevronRight aria-hidden className={open ? styles.archiveChevronOpen : styles.archiveChevron} />
            Archived goals
          </span>
          <span className={styles.archiveCount}>{entries.length}</span>
        </button>
      </h2>
      {open ? (
        <ul id={listId} className={styles.archiveList}>
          {entries.map((entry) => {
            const meta = archiveRowMeta(entry.goal);
            const body = (
              <>
                <span className={styles.archiveName}>{entry.goal.title}</span>
                <span className={styles.archiveMeta}>{meta}</span>
              </>
            );
            return (
              <li key={entry.goal.id}>
                {onOpen ? (
                  <button type="button" className={styles.archiveRow} onClick={() => onOpen(entry.goal.id)}>
                    {body}
                  </button>
                ) : (
                  <div className={styles.archiveRow}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
