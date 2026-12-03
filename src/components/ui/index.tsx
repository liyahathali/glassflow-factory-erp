"use client";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "framer-motion";
import { X, Inbox, Loader2 } from "lucide-react";
import {
  forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/format";
import { tr } from "@/lib/i18n";

/** Translate plain-string props; leave rich content alone */
const ts = <T,>(x: T): T => (typeof x === "string" ? (tr(x) as unknown as T) : x);

// ── Card ────────────────────────────────────────────────────────────────
export function Card({ className, children, title, action, subtitle }: {
  className?: string; children: ReactNode; title?: ReactNode; subtitle?: ReactNode; action?: ReactNode;
}) {
  return (
    <section className={cn("card p-4 sm:p-5", className)}>
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-tight">{ts(title)}</h2>}
            {subtitle && <p className="muted mt-0.5 text-xs">{ts(subtitle)}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

// ── Animated counter ────────────────────────────────────────────────────
export function Counter({ value, format = (n) => Math.round(n).toLocaleString("en-IN"), className }: {
  value: number; format?: (n: number) => string; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [value, mv]);
  return <motion.span ref={ref} className={cn("kpi-num", className)}>{text}</motion.span>;
}

// ── Stat card ───────────────────────────────────────────────────────────
const TONES = {
  glass: "from-glass-500/20 text-glass-500",
  molten: "from-molten-500/20 text-molten-500",
  emerald: "from-emerald-500/20 text-emerald-500",
  rose: "from-rose-500/20 text-rose-500",
  violet: "from-violet-500/20 text-violet-500",
  steel: "from-steel-400/20 text-steel-500 dark:text-steel-300",
} as const;
export type Tone = keyof typeof TONES;

export function StatCard({ label, value, icon, tone = "glass", format, hint, live, onClick }: {
  label: string; value: number; icon: ReactNode; tone?: Tone; format?: (n: number) => string;
  hint?: ReactNode; live?: boolean; onClick?: () => void;
}) {
  const Comp = onClick ? motion.button : motion.div;
  return (
    <Comp
      onClick={onClick}
      whileHover={{ y: -2 }}
      transition={{ type: "spring", stiffness: 400, damping: 30 }}
      className={cn("card group relative overflow-hidden p-4 text-left", onClick && "cursor-pointer")}
    >
      <div className={cn("pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gradient-to-br to-transparent blur-xl", TONES[tone])} />
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-steel-500 dark:text-steel-400">{ts(label)}</span>
        <span className={cn("grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br to-transparent", TONES[tone])}>{icon}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <Counter value={value} format={format} className="text-2xl font-semibold sm:text-[1.7rem]" />
        {live && <StatusDot tone="emerald" pulse />}
      </div>
      {hint && <div className="muted mt-1 text-xs">{ts(hint)}</div>}
    </Comp>
  );
}

// ── Status dot / badge ──────────────────────────────────────────────────
const DOT = { emerald: "bg-emerald-500", amber: "bg-amber-500", rose: "bg-rose-500", sky: "bg-sky-500", steel: "bg-steel-400", violet: "bg-violet-500" };
export function StatusDot({ tone = "emerald", pulse }: { tone?: keyof typeof DOT; pulse?: boolean }) {
  return (
    <span className="relative inline-flex h-2 w-2" aria-hidden>
      {pulse && <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-60", DOT[tone])} />}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", DOT[tone])} />
    </span>
  );
}

const BADGE = {
  neutral: "bg-steel-100 text-steel-700 dark:bg-white/5 dark:text-steel-300",
  info: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  critical: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  glass: "bg-glass-500/10 text-glass-600 dark:text-glass-400",
};
export type BadgeTone = keyof typeof BADGE;
export function Badge({ tone = "neutral", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", BADGE[tone], className)}>{children}</span>;
}

// ── Button ──────────────────────────────────────────────────────────────
const BTN = {
  primary: "bg-glass-600 text-white hover:bg-glass-500 shadow-sm shadow-glass-600/20",
  secondary: "border border-steel-200 bg-white hover:bg-steel-50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10",
  ghost: "hover:bg-steel-100 dark:hover:bg-white/5",
  danger: "bg-rose-600 text-white hover:bg-rose-500",
  amber: "bg-molten-500 text-steel-950 hover:bg-molten-400",
};
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BTN; size?: "sm" | "md" | "icon"; loading?: boolean; icon?: ReactNode;
}>(function Button({ variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-50",
        size === "sm" ? "h-8 px-3 text-xs" : size === "icon" ? "h-9 w-9" : "h-10 px-4 text-sm",
        BTN[variant], className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

// ── Form fields ─────────────────────────────────────────────────────────
export function Field({ label, error, hint, children, className }: {
  label: string; error?: string; hint?: string; children: (id: string) => ReactNode; className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{ts(label)}</label>
      {children(id)}
      {error ? <p className="mt-1 text-xs text-rose-500" role="alert">{ts(error)}</p> : hint ? <p className="muted mt-1 text-xs">{ts(hint)}</p> : null}
    </div>
  );
}
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn("input", className)} {...p} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return <select ref={ref} className={cn("input pr-8", className)} {...p}>{children}</select>;
});
export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("input h-auto min-h-[72px] py-2", className)} {...p} />;
}

// ── Progress ────────────────────────────────────────────────────────────
export function Progress({ value, max = 100, tone, className, label }: {
  value: number; max?: number; tone?: "auto" | "glass" | "molten" | "emerald" | "rose"; className?: string; label?: string;
}) {
  const p = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  const t = tone === "auto" || !tone ? (p >= 95 ? "emerald" : p >= 80 ? "glass" : p >= 60 ? "molten" : "rose") : tone;
  const bg = { glass: "bg-glass-500", molten: "bg-molten-500", emerald: "bg-emerald-500", rose: "bg-rose-500" }[t];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-steel-200 dark:bg-white/[0.06]", className)}
      role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <motion.div className={cn("h-full rounded-full", bg)} initial={{ width: 0 }} animate={{ width: `${p}%` }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} />
    </div>
  );
}

// ── Gauge (ring) ────────────────────────────────────────────────────────
export function Gauge({ value, label, size = 132, color = "#06b6d4" }: { value: number; label: string; size?: number; color?: string }) {
  const r = 52, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="-rotate-90" width={size} height={size} aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-steel-200 dark:stroke-white/[0.06]" />
        <motion.circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" strokeLinecap="round" stroke={color}
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <Counter value={value} format={(n) => `${n.toFixed(1)}%`} className="text-xl font-semibold" />
          <div className="muted text-[11px]">{ts(label)}</div>
        </div>
      </div>
    </div>
  );
}

// ── Skeleton / empty ────────────────────────────────────────────────────
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}
export function EmptyState({ title, text, action, icon }: { title: string; text?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-steel-100 text-steel-400 dark:bg-white/5">{icon ?? <Inbox className="h-5 w-5" />}</div>
      <p className="text-sm font-medium">{ts(title)}</p>
      {text && <p className="muted max-w-sm text-xs">{ts(text)}</p>}
      {action}
    </div>
  );
}

// ── Modal (bottom sheet on mobile) ──────────────────────────────────────
export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal aria-label={title}>
          <motion.div className="absolute inset-0 bg-steel-950/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className={cn("card relative flex max-h-[92dvh] w-full flex-col rounded-b-none bg-white dark:bg-steel-900 sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}
          >
            <div className="flex items-center justify-between border-b border-steel-200/80 px-5 py-4 dark:border-white/5">
              <h3 className="text-base font-semibold">{ts(title)}</h3>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label={tr("Close")}><X className="h-4 w-4" /></Button>
            </div>
            <div className="scrollbar-thin overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-steel-200/80 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/5">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// ── Tabs ────────────────────────────────────────────────────────────────
export function Tabs<T extends string>({ value, onChange, items, className }: {
  value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; className?: string;
}) {
  const group = useId();
  return (
    <div role="tablist" className={cn("inline-flex rounded-xl border border-steel-200 bg-white p-1 dark:border-white/10 dark:bg-white/[0.03]", className)}>
      {items.map((it) => (
        <button key={it.value} role="tab" aria-selected={value === it.value} onClick={() => onChange(it.value)}
          className={cn("relative rounded-lg px-3 py-1.5 text-xs font-medium transition", value === it.value ? "text-white" : "text-steel-500 hover:text-steel-800 dark:hover:text-steel-200")}>
          {value === it.value && <motion.span layoutId={`tab-${group}`} className="absolute inset-0 rounded-lg bg-steel-800 dark:bg-glass-600" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          <span className="relative">{ts(it.label)}</span>
        </button>
      ))}
    </div>
  );
}

// ── Page header ─────────────────────────────────────────────────────────
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{ts(title)}</h1>
        {subtitle && <p className="muted mt-1 text-sm">{ts(subtitle)}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
