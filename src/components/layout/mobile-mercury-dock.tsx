"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Users,
  Landmark,
  HandCoins,
  Layers,
  FileSpreadsheet,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { NAV_ITEMS } from "@/config/navigation";
import { cn } from "@/lib/utils";

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

interface DockTab {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  groupKey?: "modules" | "tools";
  groupTitle?: string;
}

const DOCK_TABS: DockTab[] = [
  { id: "/dashboard", label: "Home", icon: LayoutDashboard, href: "/dashboard" },
  { id: "/transactions", label: "Txns", icon: ArrowLeftRight, href: "/transactions" },
  { id: "/shared-ledger", label: "Shared", icon: Users, href: "/shared-ledger" },
  { id: "/accounts", label: "Accounts", icon: Landmark, href: "/accounts" },
  { id: "/loans", label: "Long-Term", icon: HandCoins, href: "/loans" },
  {
    id: "__more__",
    label: "More",
    icon: Layers,
    groupKey: "modules",
    groupTitle: "More & Others",
  },
  {
    id: "__import_export__",
    label: "Files",
    icon: FileSpreadsheet,
    groupKey: "tools",
    groupTitle: "Import & Export",
  },
];

export function MobileMercuryDock({
  pathname,
  effectivePath,
  onSelectHref,
}: {
  pathname: string;
  effectivePath: string;
  onSelectHref: (href: string) => void;
}) {
  const router = useRouter();
  const dockWrapperRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLElement | null>>({});
  const targetRef = useRef<{ left: number; width: number }>({
    left: 0,
    width: 0,
  });

  const [openGroup, setOpenGroup] = useState<"modules" | "tools" | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const dragRef = useRef<{
    active: boolean;
    hasMoved: boolean;
    pointerId: number | null;
    startClientX: number;
    clientX: number;
    lastX: number;
    lastTime: number;
    dragX: number;
    dragVel: number;
    hoveredId: string | null;
  }>({
    active: false,
    hasMoved: false,
    pointerId: null,
    startClientX: 0,
    clientX: 0,
    lastX: 0,
    lastTime: 0,
    dragX: 0,
    dragVel: 0,
    hoveredId: null,
  });

  const springRef = useRef({
    x: 0,
    vx: 0,
    w: 0,
    vw: 0,
    initialized: false,
  });

  const [pillStyle, setPillStyle] = useState<{
    x: number;
    w: number;
    squash: number;
  } | null>(null);

  // Determine which of the 7 dock tabs corresponds to the current route
  const activeTabId = (() => {
    const direct = DOCK_TABS.find(
      (t) =>
        t.href &&
        (effectivePath === t.href || effectivePath.startsWith(`${t.href}/`))
    );
    if (direct) return direct.id;

    const matchedItem = NAV_ITEMS.find(
      (item) =>
        effectivePath === item.href || effectivePath.startsWith(`${item.href}/`)
    );
    if (matchedItem?.group === "modules") return "__more__";
    if (matchedItem?.group === "tools") return "__import_export__";
    return "/dashboard";
  })();

  useEffect(() => {
    setOpenGroup(null);
  }, [pathname]);

  useEffect(() => {
    function handleOutside(e: PointerEvent) {
      if (
        dockWrapperRef.current &&
        !dockWrapperRef.current.contains(e.target as Node)
      ) {
        setOpenGroup(null);
      }
    }
    if (openGroup) {
      document.addEventListener("pointerdown", handleOutside);
    }
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [openGroup]);

  function findClosestTabId(centerX: number): string {
    let bestId = activeTabId;
    let bestDist = Infinity;
    for (const tab of DOCK_TABS) {
      const el = tabRefs.current[tab.id];
      if (!el) continue;
      const elCenter = el.offsetLeft + el.offsetWidth / 2;
      const dist = Math.abs(centerX - elCenter);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = tab.id;
      }
    }
    return bestId;
  }

  useEffect(() => {
    const el = tabRefs.current[activeTabId];
    if (!el) return;

    const nextTarget = { left: el.offsetLeft, width: el.offsetWidth };
    targetRef.current = nextTarget;

    if (!springRef.current.initialized) {
      springRef.current = {
        x: nextTarget.left,
        vx: 0,
        w: nextTarget.width,
        vw: 0,
        initialized: true,
      };
      setPillStyle({
        x: nextTarget.left,
        w: nextTarget.width,
        squash: 1,
      });
    }
  }, [activeTabId]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const stiffness = 420;
    const damping = 30;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.032);
      lastTime = now;

      const s = springRef.current;
      const t = targetRef.current;
      const d = dragRef.current;
      const container = scrollContainerRef.current;

      if (d.active && d.hasMoved && container) {
        const rect = container.getBoundingClientRect();
        const maxTrackX = Math.max(0, container.scrollWidth - s.w);
        const pointerInTrack = d.clientX - rect.left + container.scrollLeft;
        const targetDragX = clamp(pointerInTrack - s.w / 2, 0, maxTrackX);

        d.dragX += (targetDragX - d.dragX) * 0.45;
        d.dragVel *= 0.82;

        const closest = findClosestTabId(d.dragX + s.w / 2);
        if (closest !== d.hoveredId) {
          d.hoveredId = closest;
          setHoveredId(closest);
        }

        const hoveredEl = d.hoveredId ? tabRefs.current[d.hoveredId] : null;
        const targetW = hoveredEl ? hoveredEl.offsetWidth : s.w;
        s.w += (targetW - s.w) * 0.35;
        s.x = d.dragX;
        s.vx = d.dragVel;

        const speed = Math.abs(d.dragVel);
        const squash = clamp(1 - speed * 0.00018, 0.9, 1);

        setPillStyle({
          x: s.x,
          w: s.w,
          squash,
        });
      } else if (s.initialized) {
        const ax = (t.left - s.x) * stiffness - s.vx * damping;
        s.vx += ax * dt;
        s.x += s.vx * dt;

        const aw = (t.width - s.w) * stiffness - s.vw * damping;
        s.vw += aw * dt;
        s.w += s.vw * dt;

        const speed = Math.abs(s.vx);
        const stretch = clamp(speed * 0.015, 0, 10);
        const squash = clamp(1 - speed * 0.00018, 0.9, 1);

        const settled =
          speed < 0.5 &&
          Math.abs(s.x - t.left) < 0.25 &&
          Math.abs(s.w - t.width) < 0.25;

        if (settled) {
          s.x = t.left;
          s.vx = 0;
          s.w = t.width;
          s.vw = 0;
          setPillStyle({ x: t.left, w: t.width, squash: 1 });
        } else {
          setPillStyle({
            x: s.x - stretch / 2,
            w: s.w + stretch,
            squash,
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function activateTab(tab: DockTab) {
    if (tab.groupKey) {
      setOpenGroup((prev) => (prev === tab.groupKey ? null : tab.groupKey!));
      return;
    }
    setOpenGroup(null);
    if (tab.href && tab.href !== pathname) {
      onSelectHref(tab.href);
      router.push(tab.href);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const container = scrollContainerRef.current;
    if (!container) return;

    dragRef.current = {
      active: true,
      hasMoved: false,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      clientX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      dragX: springRef.current.x,
      dragVel: 0,
      hoveredId: activeTabId,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d.active) return;

    const now = performance.now();
    const dt = Math.max((now - d.lastTime) / 1000, 0.004);
    const dx = e.clientX - d.lastX;

    if (!d.hasMoved && Math.abs(e.clientX - d.startClientX) > 8) {
      d.hasMoved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    if (d.hasMoved) {
      const instantVel = dx / dt;
      d.dragVel = clamp(d.dragVel * 0.55 + instantVel * 0.45, -1400, 1400);
    }

    d.clientX = e.clientX;
    d.lastX = e.clientX;
    d.lastTime = now;
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d.active) return;

    const wasDrag = d.hasMoved;
    const targetId = d.hoveredId ?? activeTabId;

    d.active = false;
    d.hasMoved = false;
    d.hoveredId = null;
    setHoveredId(null);

    if (
      d.pointerId !== null &&
      e.currentTarget.hasPointerCapture(d.pointerId)
    ) {
      e.currentTarget.releasePointerCapture(d.pointerId);
    }

    if (wasDrag) {
      const tab = DOCK_TABS.find((t) => t.id === targetId);
      if (tab) {
        activateTab(tab);
      }
    }
  }

  const highlightedId = hoveredId ?? activeTabId;
  const subItems = openGroup
    ? NAV_ITEMS.filter((item) => item.group === openGroup)
    : [];
  const openGroupTitle =
    DOCK_TABS.find((t) => t.groupKey === openGroup)?.groupTitle ?? "";

  return (
    <nav
      ref={dockWrapperRef}
      aria-label="Mobile mercury glass navigation dock"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      {/* Subheading Chooser Popover for More & Import/Export */}
      {openGroup && subItems.length > 0 && (
        <div className="pointer-events-auto mx-auto mb-2 max-w-md rounded-2xl border border-white/15 bg-slate-950/92 p-2 shadow-2xl backdrop-blur-2xl">
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#ffa98a]">
            {openGroupTitle} — Choose a section
          </p>
          <div className="grid grid-cols-1 gap-1">
            {subItems.map((item) => {
              const Icon = item.icon;
              const isSubActive =
                effectivePath === item.href ||
                effectivePath.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onClick={() => {
                    setOpenGroup(null);
                    if (item.href !== pathname) {
                      onSelectHref(item.href);
                    }
                  }}
                  className={cn(
                    "flex items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors",
                    isSubActive
                      ? "bg-[#ffa98a]/20 font-semibold text-[#ffa98a]"
                      : "text-slate-200 hover:bg-white/10"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>
                      <span className="block font-medium">{item.title}</span>
                      <span className="block text-[10.5px] text-slate-400">
                        {item.subtitle}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact 7-Option Mercury Glass Dock */}
      <div className="pointer-events-auto mx-auto max-w-md overflow-hidden rounded-full border border-white/15 bg-slate-950/88 p-1 shadow-[0_14px_40px_rgba(2,6,23,0.45),inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl saturate-150">
        <div
          ref={scrollContainerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="relative grid touch-pan-y select-none grid-cols-7 items-center"
        >
          {/* Velocity-Stretched Mercury Drop Glass Slab */}
          {pillStyle && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 rounded-full border border-[#ffa98a]/45 bg-linear-to-b from-[#ffa98a]/28 via-[#ffa98a]/14 to-white/8 shadow-[0_4px_18px_rgba(255,169,138,0.22),inset_0_1px_1px_rgba(255,220,205,0.55)] will-change-transform"
              style={{
                width: `${pillStyle.w}px`,
                transform: `translate3d(${pillStyle.x}px, 0, 0) scaleY(${pillStyle.squash})`,
              }}
            >
              <div className="mx-auto mt-0.5 h-[1.5px] w-1/2 rounded-full bg-[#ffa98a]/70 blur-[0.3px]" />
            </div>
          )}

          {DOCK_TABS.map((tab) => {
            const Icon = tab.icon;
            const isTabActive =
              highlightedId === tab.id ||
              (tab.groupKey && openGroup === tab.groupKey);

            if (tab.href) {
              return (
                <Link
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  href={tab.href}
                  prefetch={true}
                  draggable={false}
                  onClick={(e) => {
                    if (dragRef.current.hasMoved) {
                      e.preventDefault();
                      return;
                    }
                    setOpenGroup(null);
                    if (tab.href && tab.href !== pathname) {
                      onSelectHref(tab.href);
                    }
                  }}
                  className={cn(
                    "relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-medium tracking-tight transition-transform duration-150 active:scale-95",
                    isTabActive
                      ? "font-semibold text-[#ffa98a]"
                      : "text-slate-400 hover:text-slate-200"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate max-w-full px-0.5">{tab.label}</span>
                </Link>
              );
            }

            return (
              <button
                key={tab.id}
                type="button"
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                onClick={() => {
                  if (dragRef.current.hasMoved) return;
                  activateTab(tab);
                }}
                className={cn(
                  "relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-medium tracking-tight transition-transform duration-150 active:scale-95",
                  isTabActive
                    ? "font-semibold text-[#ffa98a]"
                    : "text-slate-400 hover:text-slate-200"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate max-w-full px-0.5">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
