import { addDays, differenceInCalendarDays, endOfMonth, format, parseISO, startOfMonth, startOfWeek, subDays } from "date-fns";

export type RangePreset = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";
export interface DateRange { from: string; to: string } // inclusive YYYY-MM-DD

export const ymd = (d: Date) => format(d, "yyyy-MM-dd");
export const today = () => ymd(new Date());
/** Local calendar day of an ISO timestamp */
export const dayOf = (iso: string) => ymd(new Date(iso));

export function presetRange(p: RangePreset, now = new Date()): DateRange {
  switch (p) {
    case "today": return { from: ymd(now), to: ymd(now) };
    case "yesterday": { const y = ymd(subDays(now, 1)); return { from: y, to: y }; }
    case "7d": return { from: ymd(subDays(now, 6)), to: ymd(now) };
    case "30d": return { from: ymd(subDays(now, 29)), to: ymd(now) };
    case "month": return { from: ymd(startOfMonth(now)), to: ymd(endOfMonth(now)) };
    default: return { from: ymd(subDays(now, 6)), to: ymd(now) };
  }
}

export const inRange = (day: string, r: DateRange) => day >= r.from && day <= r.to;
export const daysInRange = (r: DateRange) => differenceInCalendarDays(parseISO(r.to), parseISO(r.from)) + 1;
export function eachDay(r: DateRange): string[] {
  const n = Math.min(daysInRange(r), 400);
  return Array.from({ length: n }, (_, i) => ymd(addDays(parseISO(r.from), i)));
}
export const weekKey = (day: string) => ymd(startOfWeek(parseISO(day), { weekStartsOn: 1 }));
export const monthKey = (day: string) => day.slice(0, 7);

export const fmtDay = (day: string) => format(parseISO(day), "dd MMM");
export const fmtTime = (iso: string | null) => (iso ? format(new Date(iso), "HH:mm") : "—");
export const fmtDateTime = (iso: string | null) => (iso ? format(new Date(iso), "dd MMM, HH:mm") : "—");
export const minutesSince = (iso: string, now = new Date()) => Math.max(0, (now.getTime() - new Date(iso).getTime()) / 60000);
export function fmtDuration(min: number | null | undefined) {
  if (min == null || Number.isNaN(min)) return "—";
  const m = Math.round(min);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}
/** <input type="datetime-local"> value from ISO */
export const toLocalInput = (iso: string | null) => (iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "");
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
