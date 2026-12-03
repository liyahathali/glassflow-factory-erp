"use client";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3, Bell, ClipboardList, Factory, FileText, LayoutDashboard, LogOut, Menu, Moon, MoreHorizontal,
  PanelLeftClose, PanelLeftOpen, Settings, ShieldAlert, Sun, Truck, UserCircle, UserCog, Users, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";
import { can, ROLE_LABEL, type Permission } from "@/lib/rbac";
import { useFactory } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { Badge, Button, Skeleton, StatusDot } from "../ui";
import { Logo } from "./logo";
import { VideoButton } from "./video-button";
import { DeveloperCredit, LanguageToggle } from "@/lib/i18n";
import { tr } from "@/lib/i18n";

interface NavItem { href: string; label: string; icon: typeof Truck; perm: Permission }
export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard:view" },
  { href: "/trucks", label: "Trucks", icon: Truck, perm: "trucks:view" },
  { href: "/production", label: "Production", icon: Factory, perm: "production:view" },
  { href: "/employees", label: "Employees", icon: Users, perm: "employees:view" },
  { href: "/orders", label: "Orders", icon: ClipboardList, perm: "orders:view" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, perm: "analytics:view" },
  { href: "/reports", label: "Reports", icon: FileText, perm: "reports:view" },
  { href: "/notifications", label: "Alerts", icon: Bell, perm: "notifications:view" },
  { href: "/me", label: "My work", icon: UserCircle, perm: "self:view" },
  { href: "/users", label: "Users", icon: UserCog, perm: "settings:admin" },
  { href: "/settings", label: "Settings", icon: Settings, perm: "self:view" },
];

/** Which permission each route needs */
const ROUTE_PERM: [string, Permission][] = NAV.filter((n) => n.href !== "/").map((n) => [n.href, n.perm]);
const permFor = (path: string): Permission =>
  path === "/" ? "dashboard:view" : ROUTE_PERM.find(([p]) => path.startsWith(p))?.[1] ?? "self:view";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, ready, signOut } = useAuth();
  const { mode, hasDemoData, loading, notificationsFor, error } = useFactory();
  const { theme, toggle } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMore, setMobileMore] = useState(false);

  useEffect(() => { if (ready && !user) router.replace("/login"); }, [ready, user, router]);
  useEffect(() => setMobileMore(false), [pathname]);
  useEffect(() => { setCollapsed(localStorage.getItem("glassflow.sidebar") === "1"); }, []);

  if (!ready || !user) {
    return <div className="grid min-h-dvh place-items-center"><Skeleton className="h-10 w-40" /></div>;
  }

  const items = NAV.filter((n) => can(user.role, n.perm) && (n.href !== "/me" || user.role === "employee" || !!user.employee_id));
  const unread = notificationsFor(user.role).filter((n) => !n.read).length;
  const allowed = can(user.role, permFor(pathname));
  const bottom = items.slice(0, 4);
  const more = items.slice(4);

  const toggleCollapsed = () => {
    setCollapsed((c) => { localStorage.setItem("glassflow.sidebar", c ? "0" : "1"); return !c; });
  };

  const NavLink = ({ item, compact }: { item: NavItem; compact?: boolean }) => {
    const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
    return (
      <Link href={item.href} title={compact ? tr(item.label) : undefined}
        className={cn("group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
          active ? "text-white" : "text-steel-500 hover:bg-steel-100 hover:text-steel-900 dark:text-steel-400 dark:hover:bg-white/5 dark:hover:text-steel-100",
          compact && "justify-center px-0")}>
        {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-gradient-to-r from-glass-600 to-glass-500 shadow-lg shadow-glass-600/25" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
        <item.icon className="relative h-[18px] w-[18px] shrink-0" />
        {!compact && <span className="relative">{tr(item.label)}</span>}
        {item.href === "/notifications" && unread > 0 && (
          <span className={cn("relative ml-auto rounded-full bg-rose-500 px-1.5 text-[10px] font-semibold text-white", compact && "absolute right-1 top-0.5 ml-0")}>{unread > 99 ? "99+" : unread}</span>
        )}
      </Link>
    );
  };

  return (
    <div className="min-h-dvh lg:flex">
      {/* Sidebar (desktop) */}
      <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-steel-200/70 bg-white/70 p-3 backdrop-blur-xl transition-[width] dark:border-white/5 dark:bg-steel-950/70 lg:flex", collapsed ? "w-[76px]" : "w-64")}>
        <div className={cn("mb-6 flex items-center px-2 pt-1", collapsed ? "justify-center" : "justify-between")}>
          <Logo compact={collapsed} />
        </div>
        <nav className="flex-1 space-y-1" aria-label={tr("Main")}>
          {items.map((it) => <NavLink key={it.href} item={it} compact={collapsed} />)}
        </nav>
        <div className="space-y-2 border-t border-steel-200/70 pt-3 dark:border-white/5">
          {!collapsed && <DeveloperCredit className="px-2" />}
          {!collapsed && (
            <div className="rounded-xl bg-steel-100/80 p-3 text-xs dark:bg-white/[0.03]">
              <div className="truncate font-medium">{user.name}</div>
              <div className="muted mt-0.5 flex items-center gap-1.5"><StatusDot pulse /> {tr(ROLE_LABEL[user.role])}</div>
            </div>
          )}
          <Button variant="ghost" className={cn("w-full", collapsed ? "px-0" : "justify-start")} onClick={toggleCollapsed}
            icon={collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />} aria-label={tr("Toggle sidebar")}>
            {!collapsed && tr("Collapse")}
          </Button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-steel-200/70 bg-steel-50/80 backdrop-blur-xl dark:border-white/5 dark:bg-steel-950/70">
          <div className="flex h-14 items-center gap-3 px-4 pt-[env(safe-area-inset-top)] sm:px-6">
            <div className="lg:hidden"><Logo compact /></div>
            <div className="flex min-w-0 items-center gap-2">
              {mode === "live" ? (
                <Badge tone="success"><StatusDot pulse /> {tr("Live")}</Badge>
              ) : (
                <Badge tone="warning">{tr("Demo mode")}</Badge>
              )}
              {hasDemoData && mode === "live" && <Badge tone="warning">{tr("Contains demo data")}</Badge>}
              {loading && <span className="muted text-xs">{tr("Syncing…")}</span>}
            </div>
            <div className="ml-auto flex items-center gap-1">
              <VideoButton />
              <LanguageToggle className="mr-1" />
              <Button variant="ghost" size="icon" onClick={toggle} aria-label={tr("Toggle dark mode")}>
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              {can(user.role, "notifications:view") && (
                <Link href="/notifications" className="relative grid h-9 w-9 place-items-center rounded-xl hover:bg-steel-100 dark:hover:bg-white/5" aria-label={`Notifications (${unread} unread)`}>
                  <Bell className="h-4 w-4" />
                  {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-steel-50 dark:ring-steel-950" />}
                </Link>
              )}
              <Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label={tr("Sign out")}><LogOut className="h-4 w-4" /></Button>
            </div>
          </div>
          {mode === "demo" && (
            <div className="border-t border-amber-500/20 bg-amber-500/10 px-4 py-1.5 text-center text-[11px] text-amber-700 dark:text-amber-300 sm:px-6">
              {tr("Showing sample / demo data stored only in this browser. Connect Supabase (see README) to record real factory data.")}
            </div>
          )}
          {error && <div className="bg-rose-500/10 px-4 py-1.5 text-center text-xs text-rose-600">{tr("Could not load data")}: {error}</div>}
        </header>

        {/* Re-keyed on route change: each page fades in. No exit animation — with the
            App Router, AnimatePresence "wait" could leave the new page stuck invisible. */}
          <motion.main key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="mx-auto w-full max-w-[1500px] px-4 pb-28 pt-5 sm:px-6 lg:pb-10">
            {allowed ? children : (
              <div className="card mx-auto mt-10 max-w-md p-8 text-center">
                <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-amber-500" />
                <h1 className="font-semibold">{tr("You don’t have access to this page")}</h1>
                <p className="muted mt-1 text-sm">{tr("Your role ({role}) can’t view this module. Ask an admin if you need access.", { role: tr(ROLE_LABEL[user.role]) })}</p>
              </div>
            )}
          </motion.main>
      </div>

      {/* Bottom navigation (mobile) */}
      <nav aria-label={tr("Mobile")} className="fixed inset-x-0 bottom-0 z-40 border-t border-steel-200/70 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/5 dark:bg-steel-950/90 lg:hidden">
        <div className="grid grid-cols-5">
          {bottom.map((it) => {
            const active = it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
            return (
              <Link key={it.href} href={it.href} className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium", active ? "text-glass-500" : "text-steel-500")}>
                {active && <motion.span layoutId="bottom-active" className="absolute top-0 h-0.5 w-8 rounded-full bg-glass-500" />}
                <it.icon className="h-5 w-5" />
                {tr(it.label)}
              </Link>
            );
          })}
          {more.length > 0 && (
            <button onClick={() => setMobileMore(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium text-steel-500">
              <span className="relative"><MoreHorizontal className="h-5 w-5" />{unread > 0 && <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-rose-500" />}</span>
              {tr("More")}
            </button>
          )}
        </div>
      </nav>

      <AnimatePresence>
        {mobileMore && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-steel-950/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileMore(false)} />
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 36 }}
              className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-white/10 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] dark:bg-steel-900">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold"><Menu className="h-4 w-4" /> {tr("More")}</span>
                <Button variant="ghost" size="icon" onClick={() => setMobileMore(false)} aria-label={tr("Close")}><X className="h-4 w-4" /></Button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {more.map((it) => (
                  <Link key={it.href} href={it.href} className="flex flex-col items-center gap-1.5 rounded-2xl bg-steel-100 p-4 text-xs font-medium dark:bg-white/5">
                    <it.icon className="h-5 w-5 text-glass-500" />{tr(it.label)}
                  </Link>
                ))}
              </div>
              <DeveloperCredit className="mt-4 text-center" />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
