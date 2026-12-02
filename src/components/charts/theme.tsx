"use client";
import type { ReactNode } from "react";
import { ResponsiveContainer } from "recharts";
import { useTheme } from "@/lib/theme";

export const SERIES = ["#06b6d4", "#f59e0b", "#10b981", "#8b5cf6", "#f43f5e", "#64748b", "#0ea5e9"];

export function useChartTheme() {
  const { theme } = useTheme();
  const dark = theme === "dark";
  return {
    grid: dark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.07)",
    axis: dark ? "#8591aa" : "#66728f",
    tooltip: {
      contentStyle: {
        background: dark ? "#1b1f2a" : "#ffffff", border: `1px solid ${dark ? "rgba(255,255,255,.08)" : "#d5d9e2"}`,
        borderRadius: 12, fontSize: 12, boxShadow: "0 8px 24px -8px rgba(0,0,0,.25)",
      },
      labelStyle: { color: dark ? "#eceef2" : "#1b1f2a", fontWeight: 600, marginBottom: 4 },
      itemStyle: { padding: 0 },
      cursor: { fill: dark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.04)" },
    },
    tick: { fontSize: 11, fill: dark ? "#8591aa" : "#66728f" },
  };
}

export function ChartBox({ height = 260, children }: { height?: number; children: ReactNode }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer>
    </div>
  );
}
