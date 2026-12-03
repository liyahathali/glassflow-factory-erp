"use client";
import { CalendarDays } from "lucide-react";
import { presetRange, type DateRange, type RangePreset } from "@/lib/dates";
import { useFactory } from "@/lib/store";
import { Select } from ".";
import { tr } from "@/lib/i18n";

const PRESETS: { value: RangePreset; label: string }[] = [
  { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" }, { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" }, { value: "month", label: "This month" }, { value: "custom", label: "Custom…" },
];

export interface Filters { preset: RangePreset; range: DateRange; department: string }
export const defaultFilters = (preset: RangePreset = "7d"): Filters => ({ preset, range: presetRange(preset), department: "all" });

export function FilterBar({ value, onChange, showDepartment = true }: { value: Filters; onChange: (f: Filters) => void; showDepartment?: boolean }) {
  const { data } = useFactory();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400" />
        <Select aria-label={tr("Date range")} className="w-48 pl-9" value={value.preset}
          onChange={(e) => {
            const preset = e.target.value as RangePreset;
            onChange({ ...value, preset, range: preset === "custom" ? value.range : presetRange(preset) });
          }}>
          {PRESETS.map((p) => <option key={p.value} value={p.value}>{tr(p.label)}</option>)}
        </Select>
      </div>
      {value.preset === "custom" && (
        <>
          <input type="date" aria-label={tr("From date")} className="input w-40" value={value.range.from} max={value.range.to}
            onChange={(e) => e.target.value && onChange({ ...value, range: { ...value.range, from: e.target.value } })} />
          <input type="date" aria-label={tr("To date")} className="input w-40" value={value.range.to} min={value.range.from}
            onChange={(e) => e.target.value && onChange({ ...value, range: { ...value.range, to: e.target.value } })} />
        </>
      )}
      {showDepartment && (
        <Select aria-label={tr("Department")} className="w-56" value={value.department} onChange={(e) => onChange({ ...value, department: e.target.value })}>
          <option value="all">{tr("All departments")}</option>
          {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      )}
    </div>
  );
}
