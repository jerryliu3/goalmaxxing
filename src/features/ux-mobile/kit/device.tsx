import type { ReactNode } from "react";
import { ChartNoAxesColumnIncreasing, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";
import "@/features/ux-mobile/ux-mobile.css";

/**
 * A phone: full-bleed on a real phone, a 393×852 device on wider screens.
 * `fixed` keeps the device chrome at every width, for scaled comparisons.
 */
export function PhoneFrame({
  children,
  fixed = false,
  label,
  className,
}: {
  children: ReactNode;
  fixed?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("mx-device", fixed && "mx-device--fixed", className)} aria-label={label}>
      <div className="mx-screen">
        <div className="mx-status" aria-hidden>
          <span className="mx-status-time">7:10</span>
          <span className="mx-island" />
          <span className="mx-status-icons">
            <ChartNoAxesColumnIncreasing className="size-4" strokeWidth={2.5} />
            <Wifi className="size-4" strokeWidth={2.5} />
            <span className="mx-battery" />
          </span>
        </div>
        {children}
        <span className="mx-home-indicator" aria-hidden />
      </div>
    </div>
  );
}
