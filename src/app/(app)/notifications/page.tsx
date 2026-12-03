"use client";
import { AlertTriangle, BellOff, CheckCheck, CheckCircle2, Clock, Factory, Info, Truck, UserX, Wrench } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";
import { useFactory } from "@/lib/store";
import { tr } from "@/lib/i18n";

const ICON: Record<string, typeof Info> = {
  truck_arrival: Truck, truck_waiting: Clock, loading_completed: CheckCircle2, target_achieved: CheckCircle2,
  below_target: Factory, high_rejection: AlertTriangle, attendance: UserX, downtime: Wrench,
};
const COLOR = { info: "text-sky-500 bg-sky-500/10", success: "text-emerald-500 bg-emerald-500/10", warning: "text-amber-500 bg-amber-500/10", critical: "text-rose-500 bg-rose-500/10" };

export default function NotificationsPage() {
  const { user } = useAuth();
  const { notificationsFor, markRead } = useFactory();
  const [filter, setFilter] = useState<"all" | "unread" | "critical">("all");
  const all = notificationsFor(user?.role);
  const list = all.filter((n) => filter === "all" || (filter === "unread" ? !n.read : n.severity === "critical" || n.severity === "warning"));
  const unread = all.filter((n) => !n.read);

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Smart notifications")} subtitle={tr("Truck arrivals & waits, loading completion, targets, rejection, attendance and downtime")}
        actions={<Button variant="secondary" icon={<CheckCheck className="h-4 w-4" />} disabled={!unread.length} onClick={() => markRead(unread.map((n) => n.id))}>{tr("Mark all read")}</Button>} />
      <Tabs value={filter} onChange={setFilter} items={[{ value: "all", label: tr("All ({n})", { n: all.length }) }, { value: "unread", label: tr("Unread ({n})", { n: unread.length }) }, { value: "critical", label: "Needs attention" }]} />
      <Card>
        {list.length === 0 ? <EmptyState icon={<BellOff className="h-5 w-5" />} title={tr("Nothing here")} text={tr("New alerts appear automatically as data is entered.")} /> : (
          <ul className="divide-y divide-steel-100 dark:divide-white/[0.04]">
            {list.map((n) => {
              const Icon = ICON[n.kind] ?? Info;
              return (
                <li key={n.id} className={cn("flex gap-3 py-3", !n.read && "")} onClick={() => !n.read && markRead([n.id])}>
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", COLOR[n.severity])}><Icon className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("text-sm", !n.read ? "font-semibold" : "font-medium")}>{tr(n.title)}</span>
                      {!n.read && <span className="h-2 w-2 rounded-full bg-glass-500" aria-label={tr("unread")} />}
                      {n.id.startsWith("live-") && <Badge tone="critical">{tr("active")}</Badge>}
                    </div>
                    <p className="muted text-sm">{n.message}</p>
                  </div>
                  <span className="muted shrink-0 text-xs">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
