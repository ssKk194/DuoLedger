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
  Shield,
  ChevronDown,
  User,
} from "lucide-react";
import { NAV_ITEMS, NAV_GROUPS } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/actions/auth";
import { Badge } from "@/components/ui/badge";
import { RealtimeSyncStatus } from "@/components/layout/realtime-sync";
import { MobileMercuryDock } from "@/components/layout/mobile-mercury-dock";
import { UniversalSearch } from "@/components/layout/universal-search";
import { FloatingAgent } from "@/components/layout/floating-agent";

interface AppShellProps {
  workspaceId?: string;
  workspaceName: string;
  userDisplayName: string;
  userEmail: string;
  partnerDisplayName: string | null;
  children: React.ReactNode;
}

export function AppShell({
  workspaceId = "",
  workspaceName,
  userDisplayName,
  userEmail,
  partnerDisplayName,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [othersOpen, setOthersOpen] = useState(() =>
    NAV_ITEMS.some(
      (i) =>
        i.group === "modules" &&
        (pathname === i.href || pathname.startsWith(`${i.href}/`))
    )
  );
  const [importExportOpen, setImportExportOpen] = useState(() =>
    NAV_ITEMS.some(
      (i) =>
        i.group === "tools" &&
        (pathname === i.href || pathname.startsWith(`${i.href}/`))
    )
  );
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPendingHref(null);
    setAccountMenuOpen(false);
    if (
      NAV_ITEMS.some(
        (i) =>
          i.group === "modules" &&
          (pathname === i.href || pathname.startsWith(`${i.href}/`))
      )
    ) {
      setOthersOpen(true);
    }
    if (
      NAV_ITEMS.some(
        (i) =>
          i.group === "tools" &&
          (pathname === i.href || pathname.startsWith(`${i.href}/`))
      )
    ) {
      setImportExportOpen(true);
    }
  }, [pathname]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    }
    if (accountMenuOpen) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [accountMenuOpen]);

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
    effectivePath === "/settings" || effectivePath.startsWith("/settings/")
      ? { title: "Settings & Security" }
      : (NAV_ITEMS.find(
          (item) =>
            effectivePath === item.href ||
            effectivePath.startsWith(`${item.href}/`)
        ) ?? NAV_ITEMS[0]);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-950">
      <div className="flex h-14 items-center justify-between border-b border-slate-200/80 px-3.5 dark:border-slate-800/80">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#ffa98a] text-slate-950 lg:bg-[#D9A870] lg:text-slate-950">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <span className="block text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              DuoLedger
            </span>
            <span className="block max-w-[140px] truncate text-[10.5px] text-slate-500 dark:text-slate-400">
              {workspaceName}
            </span>
          </div>
        </Link>
        <button
          type="button"
          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="border-b border-slate-100 px-3.5 py-2 dark:border-slate-800/80">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400">
            <Users className="h-3 w-3" />
            {partnerDisplayName ? "2 / 2 Members" : "1 / 2 Members"}
          </span>
          <Badge variant={partnerDisplayName ? "shared" : "warning"} className="px-1.5 py-0 text-[10px]">
            {partnerDisplayName ? "Connected" : "Pending"}
          </Badge>
        </div>
      </div>

      <nav className="flex-1 space-y-3.5 overflow-y-auto px-2.5 py-3">
        {NAV_GROUPS.map((group, groupIdx) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.key);
          const isDropdownGroup =
            group.key === "modules" || group.key === "tools";
          const isOpen =
            group.key === "modules"
              ? othersOpen
              : group.key === "tools"
                ? importExportOpen
                : true;
          const toggleGroup = () => {
            if (group.key === "modules") {
              setOthersOpen((prev) => !prev);
            } else if (group.key === "tools") {
              setImportExportOpen((prev) => !prev);
            }
          };

          return (
            <div
              key={group.key}
              className={
                groupIdx > 0
                  ? "border-t border-slate-100 pt-3 dark:border-slate-800/70"
                  : ""
              }
            >
              {isDropdownGroup ? (
                <button
                  type="button"
                  onClick={toggleGroup}
                  className="mb-1 flex w-full items-center justify-between rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500 transition-colors hover:bg-slate-100/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-900/60 dark:hover:text-slate-200"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 transition-transform duration-200",
                      isOpen ? "rotate-180" : ""
                    )}
                  />
                </button>
              ) : (
                <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  {group.label}
                </p>
              )}

              {isOpen && (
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
                          title={item.subtitle}
                          onClick={() => {
                            if (item.href !== pathname) {
                              setPendingHref(item.href);
                            }
                            setMobileOpen(false);
                          }}
                          className={cn(
                            "group flex touch-manipulation items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors",
                            isActive
                              ? "bg-[#ffa98a]/22 font-semibold text-slate-950 ring-1 ring-[#ffa98a]/40 lg:bg-[#D9A870]/22 lg:ring-[#D9A870]/45 dark:text-slate-100"
                              : "font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900/70 dark:hover:text-slate-100"
                          )}
                        >
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0 transition-colors",
                              isActive
                                ? "text-slate-950 dark:text-[#D9A870]"
                                : "text-slate-400 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-300"
                            )}
                          />
                          <span className="truncate">{item.title}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-slate-200/80 lg:block dark:border-slate-800/80">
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
            <UniversalSearch
              onNavigate={(href) => {
                if (href !== pathname) {
                  setPendingHref(href);
                }
              }}
            />
            <RealtimeSyncStatus workspaceId={workspaceId} />
            <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 sm:inline-block dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              INR (₹) · IST
            </span>

            {/* Top-Right Account Menu */}
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-label="Account menu"
                aria-expanded={accountMenuOpen}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-[#ffa98a]/25 text-slate-900 transition-colors hover:bg-[#ffa98a]/40 lg:bg-[#D9A870]/25 lg:hover:bg-[#D9A870]/40 dark:border-slate-700 dark:text-slate-100"
                title={userDisplayName}
              >
                <User className="h-4 w-4" />
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 origin-top-right animate-spring-pop rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-2.5 py-2 dark:border-slate-800">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {userDisplayName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {userEmail}
                    </p>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    <Link
                      href="/settings"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        if (pathname !== "/settings") {
                          setPendingHref("/settings");
                        }
                      }}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Shield className="h-3.5 w-3.5 text-slate-500" />
                      Settings &amp; Security
                    </Link>
                    <form action={signOutAction.bind(null, "local")}>
                      <button
                        type="submit"
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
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

        <MobileMercuryDock
          pathname={pathname}
          effectivePath={effectivePath}
          onSelectHref={(href) => setPendingHref(href)}
        />
        <FloatingAgent />
      </div>
    </div>
  );
}
