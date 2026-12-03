"use client";
import { useId } from "react";
import { tr } from "@/lib/i18n";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  const gid = `gf-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" /><stop offset="1" stopColor="#0891b2" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="#11141b" />
      <path d="M17 7h6v5c0 1.2 1 2 2 3 1.8 1.6 3 3.6 3 6.5V31a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3v-9.5c0-2.9 1.2-4.9 3-6.5 1-1 2-1.8 2-3V7Z" fill={`url(#${gid})`} />
      <path d="M12 24h16v4H12z" fill="#f59e0b" opacity=".95" />
      <path d="M16.5 18.5c.6-1 1.4-1.7 2.2-2.3" stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight">GlassFlow</div>
          <div className="text-[10px] uppercase tracking-[0.14em] text-steel-500">{tr("Factory ERP")}</div>
        </div>
      )}
    </div>
  );
}
