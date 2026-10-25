"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ListGroup, ListRow } from "@/features/ux-mobile/kit/primitives";
import { dayLabel, formatTime } from "@/features/ux-mobile/format";
import { STATUS_LABEL, type SessionView } from "@/features/ux-mobile/model";

/** A goal's sessions this week as plain stops; the page's bottom bar owns the action. */
export function WeekStops({ sessions, currentId }: { sessions: SessionView[]; currentId?: string }) {
  return (
    <ListGroup>
      {sessions.map((session) => (
        <ListRow
          key={session.id}
          title={dayLabel(session.date)}
          titleClassName={cn(session.id === currentId && "font-semibold")}
          subtitle={formatTime(session.time)}
          chevron={false}
          trailing={
            <span className="text-[14px] text-muted-foreground">
              {session.draft ? "Not saved" : STATUS_LABEL[session.status]}
            </span>
          }
        />
      ))}
    </ListGroup>
  );
}

/** What and when on the left, the page's one action on the right. */
export function BottomBar({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-border pt-3">
      <div className="min-w-0 flex-1">
        <div className="type-item truncate text-[16px]">{title}</div>
        <div className="truncate text-[13px] text-muted-foreground">{detail}</div>
      </div>
      {children}
    </div>
  );
}
