"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  X,
  ShieldCheck,
  LogOut,
  Users,
  Lock,
  LayoutDashboard,
  ArrowLeftRight,
  Landmark,
  MoreHorizontal,
} from "lucide-react";
import { NAV_ITEMS, NAV_GROUPS } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RealtimeSyncStatus } from "@/components/layout/realtime-sync";

interface AppShellProps {
  workspaceName: string;
  userDisplayName: string;
  userEmail: string;
  partnerDisplayName: string | null;
  children: React.ReactNode;
}

export function AppShell({
  workspaceName,
  userDisplayName,
  userEmail,
  partnerDisplayName,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const effectivePath = pendingHref ?? pathname;
  const activeItem =
    NAV_ITEMS.find(
      (item) =>
        effectivePath === item.href ||
        effectivePath.startsWith(`${item.href}/`)
    ) ?? NAV_ITEMS[0];

  const mobileTabs = [
    { title: "Home", href: "/dashboard", icon: LayoutDashboard },
    { title: "Txns", href: "/transactions", icon: ArrowLeftRight },
    { title: "Shared", href: "/shared-ledger", icon: Users },
    { title: "Accounts", href: "/accounts", icon: Landmark },
  ];

  const matchedTabIndex = mobileTabs.findIndex(
    (t) => effectivePath === t.href || effectivePath.startsWith(`${t.href}/`)
  );
  // Index 4 highlights "More" when drawer is open or user is on another module
  const activeTabIndex = mobileOpen
    ? 4
    : matchedTabIndex >= 0
      ? matchedTabIndex
      : 4;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-950">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              DuoLedger
            </span>
            <span className="block max-w-[140px] truncate text-[11px] text-slate-500 dark:text-slate-400">
              {workspaceName}
            </span>
          </div>
        </Link>
        <button
          type="button"
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800/80">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <Users className="h-3.5 w-3.5" />
            {partnerDisplayName ? "2 / 2 Members" : "1 / 2 Members"}
          </span>
          <Badge variant={partnerDisplayName ? "shared" : "warning"}>
            {partnerDisplayName ? "Connected" : "Invite pending"}
          </Badge>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.key);
          return (
            <div key={group.key}>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    effectivePath === item.href ||
                    effectivePath.startsWith(`${item.href}/`);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        prefetch={true}
                        onClick={() => {
                          if (item.href !== pathname) {
                            setPendingHref(item.href);
                          }
                          setMobileOpen(false);
                        }}
                        className={cn(
                          "flex touch-manipulation items-center justify-between rounded-lg px-2.5 py-2.5 text-sm font-medium transition-colors lg:py-2",
                          isActive
                            ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
                        )}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{item.title}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="mb-2 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-900">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
              {userDisplayName}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {userEmail}
            </p>
          </div>
          <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </div>
        <form action={signOutAction.bind(null, "local")}>
          <Button
            variant="ghost"
            size="sm"
            type="submit"
            className="w-full justify-start text-slate-600 dark:text-slate-400"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-slate-200 dark:border-slate-800">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/70 bg-white/80 px-4 backdrop-blur-xl sm:px-6 lg:h-16 dark:border-slate-800/80 dark:bg-slate-950/80">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100">
                {activeItem.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <RealtimeSyncStatus />
            <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 sm:inline-block dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              INR (₹) · IST
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 pb-28 sm:p-6 sm:pb-28 lg:p-8 lg:pb-8">
          <div key={pathname} className="mx-auto max-w-6xl animate-tab-enter">
            {pendingHref ? (
              <div className="space-y-6 animate-pulse">
                <div className="h-20 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-28 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950"
                    />
                  ))}
                </div>
                <div className="h-64 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950" />
              </div>
            ) : (
              children
            )}
          </div>
        </main>

        {/* Floating Apple Liquid Glass Bottom Navigation Bar (Mobile / Tablet) */}
        <nav
          aria-label="Mobile quick navigation"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
        >
          <div className="pointer-events-auto relative mx-auto max-w-md overflow-hidden rounded-2xl border border-white/70 bg-white/70 p-1.5 shadow-[0_10px_36px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl saturate-150 dark:border-white/15 dark:bg-slate-900/75 dark:shadow-[0_10px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.12)]">
            {/* Sliding Liquid Glass Pill */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/5)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
            >
              <div className="h-full w-full rounded-xl bg-white/90 shadow-[0_2px_10px_rgba(15,23,42,0.1),inset_0_1px_1px_rgba(255,255,255,1)] ring-1 ring-slate-900/5 dark:bg-white/15 dark:shadow-[0_2px_10px_rgba(0,0,0,0.35),inset_0_1px_1px_rgba(255,255,255,0.2)] dark:ring-white/15" />
            </div>

            <div className="relative z-10 grid h-13 grid-cols-5 items-center">
              {mobileTabs.map((tab, idx) => {
                const Icon = tab.icon;
                const isTabActive = activeTabIndex === idx;
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    prefetch={true}
                    onClick={() => {
                      if (tab.href !== pathname) {
                        setPendingHref(tab.href);
                      }
                    }}
                    className={cn(
                      "flex h-full touch-manipulation flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-transform duration-200 active:scale-95",
                      isTabActive
                        ? "text-slate-950 dark:text-white"
                        : "text-slate-500 dark:text-slate-400"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-5 w-5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                        isTabActive && "scale-110"
                      )}
                    />
                    <span>{tab.title}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className={cn(
                  "flex h-full touch-manipulation flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-transform duration-200 active:scale-95",
                  activeTabIndex === 4
                    ? "text-slate-950 dark:text-white"
                    : "text-slate-500 dark:text-slate-400"
                )}
              >
                <MoreHorizontal
                  className={cn(
                    "h-5 w-5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    activeTabIndex === 4 && "scale-110"
                  )}
                />
                <span>More</span>
              </button>
            </div>
          </div>
        </nav>
      </div>
    </div>
  );
}
