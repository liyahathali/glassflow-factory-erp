"use client";
/**
 * Authentication.
 *  • Live mode: Supabase Auth (email + password). Role comes from public.profiles,
 *    which only admins can change — RLS stops self-promotion.
 *  • Demo mode: pick one of the demo accounts below (no password, browser-only).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isLiveMode, supabase } from "./supabase";
import type { Role, SessionUser } from "./types";

export const DEMO_ACCOUNTS: SessionUser[] = [
  { id: "demo-admin", name: "Demo Admin", email: "admin@demo.glassflow", role: "admin", employee_id: null },
  { id: "demo-manager", name: "Demo Plant Manager", email: "manager@demo.glassflow", role: "manager", employee_id: null },
  { id: "demo-supervisor", name: "Demo Shift Supervisor", email: "supervisor@demo.glassflow", role: "supervisor", employee_id: "emp-3" },
  { id: "demo-security", name: "Demo Gate Security", email: "security@demo.glassflow", role: "security", employee_id: null },
  { id: "demo-employee", name: "Demo Employee", email: "employee@demo.glassflow", role: "employee", employee_id: "emp-2" },
];

interface AuthContext {
  user: SessionUser | null;
  ready: boolean;
  /** Shown on the login page, e.g. when an admin has deactivated the account */
  notice: string | null;
  signIn: (email: string, password?: string) => Promise<void>;
  /** Live mode only. Returns true when the user must confirm their email first. */
  signUp: (name: string, email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthContext | null>(null);
const DEMO_KEY = "glassflow.demo.user";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadProfile = useCallback(async (id: string, email: string) => {
    const { data } = await supabase().from("profiles").select("full_name, role, employee_id, is_active").eq("id", id).single();
    if (data && data.is_active === false) {
      setNotice("Your access has been switched off. Please contact your factory admin.");
      await supabase().auth.signOut();
      setUser(null);
      return;
    }
    setNotice(null);
    setUser({
      id, email, name: (data?.full_name as string) ?? email,
      role: ((data?.role as Role) ?? "employee"), employee_id: (data?.employee_id as string) ?? null,
    });
  }, []);

  useEffect(() => {
    if (!isLiveMode) {
      const saved = localStorage.getItem(DEMO_KEY);
      setUser(DEMO_ACCOUNTS.find((a) => a.id === saved) ?? null);
      setReady(true);
      return;
    }
    const sb = supabase();
    sb.auth.getSession().then(async ({ data }) => {
      if (data.session) await loadProfile(data.session.user.id, data.session.user.email ?? "");
      setReady(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => {
      if (session) void loadProfile(session.user.id, session.user.email ?? "");
      else setUser(null);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password?: string) => {
    if (!isLiveMode) {
      const acct = DEMO_ACCOUNTS.find((a) => a.email === email);
      if (!acct) throw new Error("Unknown demo account");
      localStorage.setItem(DEMO_KEY, acct.id);
      setUser(acct);
      return;
    }
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password: password ?? "" });
    if (error) throw new Error(error.message === "Invalid login credentials" ? "Incorrect email or password." : error.message);
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const { data, error } = await supabase().auth.signUp({
      email: email.trim(), password,
      options: { data: { full_name: name.trim() }, emailRedirectTo: `${window.location.origin}${base}/login/` },
    });
    if (error) throw new Error(error.message);
    return !data.session;
  }, []);

  const signOut = useCallback(async () => {
    if (isLiveMode) await supabase().auth.signOut();
    else localStorage.removeItem(DEMO_KEY);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, ready, notice, signIn, signUp, signOut }), [user, ready, notice, signIn, signUp, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside <AuthProvider>");
  return c;
}
