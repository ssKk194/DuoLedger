"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  X,
  ShieldCheck,
  LogOut,
  Users,
  Lock,
} from "lucide-react";
import { NAV_ITEMS, NAV_GROUPS } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RealtimeSyncStatus } from "@/components/layout/realtime-sync";
import { BiometricLockGate } from "@/components/security/biometric-lock-gate";
import { getBiometricConfig } from "@/lib/security/biometric-lock";

interface AppShellProps {
  workspaceName: string;
  userId: string;
  userDisplayName: string;
  userEmail: string;
  partnerDisplayName: string | null;
  children: React.ReactNode;
}

export function AppShell({
  workspaceName,
  userId,
  userDisplayName,
  userEmail,
  partnerDisplayName,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const mobileTabRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pillRect, setPillRect] = useState<{ left: number; width: number } | null>(
    null
  );
  const [hasBio, setHasBio] = useState(false);

  useEffect(() => {
    setHasBio(Boolean(getBiometricConfig(userId)));
  }, [userId, pathname]);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  // Eagerly prefetch all routes in the background so tab switches are instant on phone & laptop
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const item of NAV_ITEMS) {
        if (item.href !== pathname) {
          router.prefetch(item.href);
        }
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [router, pathname]);

  const effectivePath = pendingHref ?? pathname;
  const activeItem =
    NAV_ITEMS.find(
      (item) =>
        effectivePath === item.href ||
        effectivePath.startsWith(`${item.href}/`)
    ) ?? NAV_ITEMS[0];

  useEffect(() => {
    const activeEl = mobileTabRefs.current[activeItem.href];
    if (activeEl) {
      setPillRect({
        left: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
      });
      activeEl.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [activeItem.href]);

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
      <BiometricLockGate userId={userId} userDisplayName={userDisplayName} />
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
        {pendingHref && (
          <div
            aria-hidden="true"
            className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-slate-200/50 dark:bg-slate-800/50"
          >
            <div className="h-full w-1/2 animate-pulse rounded-full bg-slate-900 dark:bg-slate-100" />
          </div>
        )}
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
            {hasBio && (
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(new Event("duoledger:lock-now"))
                }
                className="inline-flex touch-manipulation items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                title="Lock DuoLedger"
              >
                <Lock className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lock</span>
              </button>
            )}
            <RealtimeSyncStatus />
            <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 sm:inline-block dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              INR (₹) · IST
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 pb-28 sm:p-6 sm:pb-28 lg:p-8 lg:pb-8">
          <div
            key={pathname}
            className={cn(
              "mx-auto max-w-6xl animate-tab-enter transition-opacity duration-150",
              pendingHref && "opacity-75"
            )}
          >
            {children}
          </div>
        </main>

        {/* Floating Apple Liquid Glass Scrollable Dock (All 12 Options on Phone/Tablet; hidden on Laptop/Desktop lg+) */}
        <nav
          aria-label="Mobile navigation dock"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
        >
          <div className="pointer-events-auto mx-auto max-w-xl overflow-hidden rounded-2xl border border-white/70 bg-white/70 p-1.5 shadow-[0_10px_36px_rgba(15,23,42,0.14),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl saturate-150 dark:border-white/15 dark:bg-slate-900/75 dark:shadow-[0_10px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.12)]">
            <div className="no-scrollbar relative flex items-center gap-1 overflow-x-auto scroll-smooth">
              {/* True Spring-Physics Sliding Liquid Glass Pill */}
              {pillRect && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 rounded-xl bg-white/95 shadow-[0_2px_12px_rgba(15,23,42,0.12),inset_0_1px_1px_rgba(255,255,255,1)] ring-1 ring-slate-900/5 transition-[transform,width] duration-450 ease-[cubic-bezier(0.34,1.56,0.64,1)] will-change-transform dark:bg-white/15 dark:shadow-[0_2px_12px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.2)] dark:ring-white/15"
                  style={{
                    width: `${pillRect.width}px`,
                    transform: `translate3d(${pillRect.left}px, 0, 0)`,
                  }}
                />
              )}
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isTabActive =
                  effectivePath === item.href ||
                  effectivePath.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    ref={(el) => {
                      mobileTabRefs.current[item.href] = el;
                    }}
                    href={item.href}
                    prefetch={true}
                    onClick={() => {
                      if (item.href !== pathname) {
                        setPendingHref(item.href);
                      }
                    }}
                    className={cn(
                      "relative z-10 flex min-w-[74px] shrink-0 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-2 text-[11px] font-medium transition-colors duration-200 active:scale-95",
                      isTabActive
                        ? "text-slate-950 dark:text-white"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 transition-transform duration-400 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
                        isTabActive && "scale-110 -translate-y-0.5"
                      )}
                    />
                    <span className="max-w-[70px] truncate">{item.title}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>
      </div>
    </div>
  );
}
