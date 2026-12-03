"use client";
import { motion } from "framer-motion";
import { ArrowRight, KeyRound, Mail, ShieldCheck, User, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/layout/logo";
import { Badge, Button, Field, Input, Tabs } from "@/components/ui";
import { DEMO_ACCOUNTS, useAuth } from "@/lib/auth";
import { HOME_FOR, ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/rbac";
import { isLiveMode } from "@/lib/supabase";
import { DeveloperCredit, LanguageToggle, tr } from "@/lib/i18n";
import { VideoButton } from "@/components/layout/video-button";

export default function LoginPage() {
  const { user, signIn, signUp, notice } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (user) router.replace(HOME_FOR[user.role]); }, [user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr(tr("Enter a valid email address."));
    if (mode === "signup") {
      if (name.trim().length < 2) return setErr(tr("Enter your full name."));
      if (password.length < 8 || !/\d/.test(password) || !/[A-Za-z]/.test(password))
        return setErr(tr("Use at least 8 characters with letters and numbers."));
    } else if (password.length < 6) return setErr(tr("Password must be at least 6 characters."));
    setBusy("form");
    try {
      if (mode === "signup") {
        const needsConfirm = await signUp(name, email, password);
        setDone(needsConfirm
          ? "Account created. Open the confirmation email we sent you, then sign in. Your admin will give you access to the right modules."
          : "Account created. Your admin will give you access to the right modules.");
        setMode("signin");
      } else await signIn(email, password);
    } catch (x) { setErr(x instanceof Error ? x.message : "Something went wrong"); } finally { setBusy(null); }
  }

  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(rgba(148,163,184,.12)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,.12)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="absolute right-4 top-4 flex items-center gap-2 pt-[env(safe-area-inset-top)]"><VideoButton /><LanguageToggle /></div>
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="relative w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <LogoMark className="h-14 w-14" />
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">{tr("GlassFlow Factory ERP")}</h1>
          <p className="muted mt-1 text-sm">{tr("Production · Trucks · Workforce · Analytics")}</p>
        </div>

        <div className="card p-6">
          {isLiveMode ? (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <Tabs className="w-full [&>button]:flex-1" value={mode} onChange={(m) => { setMode(m); setErr(null); }}
                items={[{ value: "signin", label: "Sign in" }, { value: "signup", label: "Create account" }]} />
              {notice && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300" role="alert">{notice}</p>}
              {done && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300" role="status">{done}</p>}
              {mode === "signup" && <Field label={tr("Full name")}>{(id) => (
                <div className="relative"><User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400" />
                  <Input id={id} autoComplete="name" className="pl-9" value={name} onChange={(e) => setName(e.target.value)} required /></div>
              )}</Field>}
              <Field label={tr("Work email")}>{(id) => (
                <div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400" />
                  <Input id={id} type="email" autoComplete="username" className="pl-9" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              )}</Field>
              <Field label={tr("Password")}>{(id) => (
                <div className="relative"><KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400" />
                  <Input id={id} type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} className="pl-9" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
              )}</Field>
              {err && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-600 dark:text-rose-400" role="alert">{err}</p>}
              <Button type="submit" className="w-full" loading={busy === "form"} icon={mode === "signup" ? <UserPlus className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}>{mode === "signup" ? "Create account" : "Sign in"}</Button>
              <p className="muted flex items-center justify-center gap-1.5 text-xs"><ShieldCheck className="h-3.5 w-3.5" /> {mode === "signup" ? "New accounts start with no factory access until an admin assigns a role" : "Access is controlled by your assigned role"}</p>
            </form>
          ) : (
            <div>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold">{tr("Choose a demo account")}</h2>
                <Badge tone="warning">{tr("Demo mode")}</Badge>
              </div>
              <div className="space-y-2">
                {DEMO_ACCOUNTS.map((a) => (
                  <button key={a.id} disabled={!!busy}
                    onClick={async () => { setBusy(a.id); await signIn(a.email); }}
                    className="group flex w-full items-center gap-3 rounded-xl border border-steel-200 p-3 text-left transition hover:border-glass-500/50 hover:bg-glass-500/5 dark:border-white/10">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-steel-100 text-xs font-bold text-glass-600 dark:bg-white/5 dark:text-glass-400">{ROLE_LABEL[a.role].slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{tr(ROLE_LABEL[a.role])}</span>
                      <span className="muted block truncate text-xs">{tr(ROLE_DESCRIPTION[a.role])}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-steel-400 transition group-hover:translate-x-0.5 group-hover:text-glass-500" />
                  </button>
                ))}
              </div>
              <p className="muted mt-4 text-center text-xs">{tr("Demo mode uses clearly-labelled sample data saved only in this browser. Add Supabase keys to enable real accounts.")}</p>
            </div>
          )}
        </div>
        <DeveloperCredit className="mt-6 text-center" />
      </motion.div>
    </div>
  );
}
