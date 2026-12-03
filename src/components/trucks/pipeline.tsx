"use client";
import { LayoutGroup, motion } from "framer-motion";
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Clock, DoorOpen, LogOut, Truck as TruckIcon } from "lucide-react";
import { minutesSince, fmtDuration } from "@/lib/dates";
import { cn } from "@/lib/format";
import { THRESHOLDS } from "@/lib/rules";
import { useFactory, useLookups } from "@/lib/store";
import type { TruckStatus, TruckTransaction } from "@/lib/types";
import { tr } from "@/lib/i18n";

export const STAGES: { status: TruckStatus; label: string; icon: typeof Clock; color: string }[] = [
  { status: "arrived", label: "Arrived", icon: DoorOpen, color: "text-sky-500 bg-sky-500/10 border-sky-500/30" },
  { status: "waiting", label: "Waiting", icon: Clock, color: "text-amber-500 bg-amber-500/10 border-amber-500/30" },
  { status: "in_service", label: "Loading / Unloading", icon: ArrowUpFromLine, color: "text-violet-500 bg-violet-500/10 border-violet-500/30" },
  { status: "completed", label: "Completed", icon: CheckCircle2, color: "text-emerald-500 bg-emerald-500/10 border-emerald-500/30" },
  { status: "exited", label: "Exited", icon: LogOut, color: "text-steel-400 bg-steel-400/10 border-steel-400/30" },
];

export const STATUS_TONE: Record<TruckStatus, "info" | "warning" | "violet" | "success" | "neutral"> = {
  arrived: "info", waiting: "warning", in_service: "violet", completed: "success", exited: "neutral",
};
export const STATUS_LABEL: Record<TruckStatus, string> = {
  arrived: "Arrived", waiting: "Waiting", in_service: "In service", completed: "Completed", exited: "Exited",
};

/**
 * Animated yard view: each truck chip glides to the next column when its status
 * advances (shared layout animation). Exited trucks show only today's latest few.
 */
export function TruckPipeline({ txs, onSelect, compact }: { txs: TruckTransaction[]; onSelect?: (t: TruckTransaction) => void; compact?: boolean }) {
  const { now } = useFactory();
  const lk = useLookups();
  return (
    <LayoutGroup id="truck-yard">
      <div className="relative">
        {/* road */}
        <div className="pointer-events-none absolute left-0 right-0 top-[22px] hidden h-1 rounded-full bg-gradient-to-r from-sky-500/30 via-violet-500/30 to-steel-400/30 md:block" />
        <motion.div className="pointer-events-none absolute top-[17px] hidden h-3 w-3 rounded-full bg-glass-400 shadow-[0_0_12px_#22d3ee] md:block"
          animate={{ left: ["0%", "98%"] }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {STAGES.map((s, i) => {
            const items = txs.filter((t) => t.status === s.status)
              .sort((a, b) => a.arrived_at.localeCompare(b.arrived_at));
            const shown = s.status === "exited" ? items.slice(-(compact ? 2 : 4)) : items.slice(0, compact ? 3 : 8);
            return (
              <div key={s.status} className={cn(i === 4 && "col-span-2 md:col-span-1")}>
                <div className="relative mb-2 flex items-center gap-2">
                  <span className={cn("relative z-10 grid h-11 w-11 place-items-center rounded-2xl border backdrop-blur", s.color)}><s.icon className="h-5 w-5" /></span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{tr(s.label)}</div>
                    <div className="kpi-num text-lg font-semibold leading-none">{items.length}</div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {shown.map((t) => {
                    const waited = minutesSince(t.arrived_at, now);
                    const late = (t.status === "arrived" || t.status === "waiting") && waited > THRESHOLDS.truckWaitMinutes;
                    return (
                      <motion.button layout layoutId={`truck-${t.id}`} key={t.id} onClick={() => onSelect?.(t)}
                        transition={{ type: "spring", stiffness: 260, damping: 28 }}
                        className={cn("flex w-full items-center gap-2 rounded-xl border bg-white/70 px-2.5 py-1.5 text-left text-xs transition hover:border-glass-500/50 dark:bg-white/[0.03]",
                          late ? "border-rose-500/50" : "border-steel-200 dark:border-white/5")}>
                        <motion.span animate={t.status === "in_service" ? { x: [0, 2, 0] } : undefined} transition={{ repeat: Infinity, duration: 1.2 }}>
                          {t.operation === "loading" ? <TruckIcon className="h-3.5 w-3.5 text-glass-500" /> : <ArrowDownToLine className="h-3.5 w-3.5 text-molten-500" />}
                        </motion.span>
                        <span className="min-w-0 flex-1 truncate font-mono">{lk.truck.get(t.truck_id)?.registration_no ?? "—"}</span>
                        {t.status !== "exited" && <span className={cn("kpi-num", late ? "text-rose-500" : "muted")}>{fmtDuration(waited)}</span>}
                      </motion.button>
                    );
                  })}
                  {items.length > shown.length && <div className="muted px-1 text-[11px]">{tr("+{n} more", { n: items.length - shown.length })}</div>}
                  {items.length === 0 && <div className="rounded-xl border border-dashed border-steel-200 px-2 py-2 text-center text-[11px] text-steel-400 dark:border-white/5">{tr("Empty")}</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </LayoutGroup>
  );
}
