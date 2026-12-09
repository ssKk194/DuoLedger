"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NAV_ITEMS } from "@/config/navigation";
import { cn } from "@/lib/utils";

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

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
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const targetRef = useRef<{ left: number; width: number }>({
    left: 0,
    width: 0,
  });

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
    hoveredHref: string | null;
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
    hoveredHref: null,
  });

  const [hoveredHref, setHoveredHref] = useState<string | null>(null);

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

  const activeItem =
    NAV_ITEMS.find(
      (item) =>
        effectivePath === item.href ||
        effectivePath.startsWith(`${item.href}/`)
    ) ?? NAV_ITEMS[0];

  function findClosestTabHref(centerX: number): string {
    let bestHref = activeItem.href;
    let bestDist = Infinity;
    for (const item of NAV_ITEMS) {
      const el = tabRefs.current[item.href];
      if (!el) continue;
      const elCenter = el.offsetLeft + el.offsetWidth / 2;
      const dist = Math.abs(centerX - elCenter);
      if (dist < bestDist) {
        bestDist = dist;
        bestHref = item.href;
      }
    }
    return bestHref;
  }

  useEffect(() => {
    const el = tabRefs.current[activeItem.href];
    if (!el) return;

    const nextTarget = { left: el.offsetLeft, width: el.offsetWidth };
    targetRef.current = nextTarget;

    if (!dragRef.current.active) {
      el.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }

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
  }, [activeItem.href]);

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
        // Continuous 60fps edge auto-scroll when finger is near or past dock edges
        const rect = container.getBoundingClientRect();
        const edgeZone = 48;
        let scrollDelta = 0;
        if (d.clientX > rect.right - edgeZone) {
          const ratio = clamp((d.clientX - (rect.right - edgeZone)) / edgeZone, 0, 1.5);
          scrollDelta = ratio * 520 * dt;
        } else if (d.clientX < rect.left + edgeZone) {
          const ratio = clamp(((rect.left + edgeZone) - d.clientX) / edgeZone, 0, 1.5);
          scrollDelta = -ratio * 520 * dt;
        }

        if (scrollDelta !== 0) {
          container.scrollLeft += scrollDelta;
        }

        const maxTrackX = Math.max(0, container.scrollWidth - s.w);
        const pointerInTrack = d.clientX - rect.left + container.scrollLeft;
        const targetDragX = clamp(pointerInTrack - s.w / 2, 0, maxTrackX);

        // Smoothly track finger with subtle velocity stretch (no over-stretching)
        d.dragX += (targetDragX - d.dragX) * 0.45;
        d.dragVel *= 0.82;

        const closest = findClosestTabHref(d.dragX + s.w / 2);
        if (closest !== d.hoveredHref) {
          d.hoveredHref = closest;
          setHoveredHref(closest);
        }

        const hoveredEl = d.hoveredHref ? tabRefs.current[d.hoveredHref] : null;
        const targetW = hoveredEl ? hoveredEl.offsetWidth : s.w;
        s.w += (targetW - s.w) * 0.35;
        s.x = d.dragX;
        s.vx = d.dragVel;

        const speed = Math.abs(d.dragVel);
        const stretch = clamp(speed * 0.008, 0, 10);
        const squash = 1 - clamp(speed * 0.00008, 0, 0.04);

        setPillStyle({
          x: s.x - (d.dragVel > 0 ? stretch * 0.3 : stretch * 0.7),
          w: s.w + stretch,
          squash,
        });
      } else if (s.initialized && dt > 0) {
        const ax = (t.left - s.x) * stiffness - s.vx * damping;
        s.vx += ax * dt;
        s.x += s.vx * dt;

        const aw = (t.width - s.w) * stiffness - s.vw * damping;
        s.vw += aw * dt;
        s.w += s.vw * dt;

        const speed = Math.abs(s.vx);
        const stretch = clamp(speed * 0.012, 0, 12);
        const squash = 1 - clamp(speed * 0.0001, 0, 0.04);

        const settled =
          Math.abs(t.left - s.x) < 0.15 &&
          Math.abs(s.vx) < 0.5 &&
          Math.abs(t.width - s.w) < 0.15 &&
          Math.abs(s.vw) < 0.5;

        if (settled) {
          s.x = t.left;
          s.vx = 0;
          s.w = t.width;
          s.vw = 0;
          setPillStyle({ x: t.left, w: t.width, squash: 1 });
        } else {
          setPillStyle({
            x: s.x - (s.vx > 0 ? stretch * 0.3 : stretch * 0.7),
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
      hoveredHref: activeItem.href,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    const container = scrollContainerRef.current;
    if (!d.active || !container) return;

    d.clientX = e.clientX;
    const deltaFromStart = e.clientX - d.startClientX;
    if (!d.hasMoved && Math.abs(deltaFromStart) < 6) {
      return;
    }

    if (!d.hasMoved) {
      d.hasMoved = true;
      try {
        container.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    const now = performance.now();
    const dt = Math.max((now - d.lastTime) / 1000, 0.008);
    const dx = e.clientX - d.lastX;
    const instantVel = clamp(dx / dt, -900, 900);
    d.dragVel = d.dragVel * 0.65 + instantVel * 0.35;
    d.lastX = e.clientX;
    d.lastTime = now;
  }

  function handlePointerEnd() {
    const d = dragRef.current;
    if (!d.active) return;

    const wasDrag = d.hasMoved;
    const targetHref = d.hoveredHref;
    d.active = false;
    d.hasMoved = false;
    setHoveredHref(null);

    if (wasDrag && targetHref) {
      const el = tabRefs.current[targetHref];
      if (el) {
        targetRef.current = { left: el.offsetLeft, width: el.offsetWidth };
        el.scrollIntoView({
          behavior: "smooth",
          inline: "center",
          block: "nearest",
        });
      }
      if (targetHref !== pathname) {
        onSelectHref(targetHref);
        router.push(targetHref);
      }
    }
  }

  const highlightedHref = hoveredHref ?? activeItem.href;

  return (
    <nav
      aria-label="Mobile mercury glass navigation dock"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="pointer-events-auto mx-auto max-w-xl overflow-hidden rounded-full border border-white/15 bg-slate-950/85 p-1.5 shadow-[0_14px_40px_rgba(2,6,23,0.45),inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl saturate-150">
        <div
          ref={scrollContainerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="no-scrollbar relative flex touch-pan-y select-none items-center gap-1 overflow-x-auto"
        >
          {/* Velocity-Stretched Mercury Drop Glass Slab */}
          {pillStyle && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 rounded-full border border-[#ffa98a]/45 bg-gradient-to-b from-[#ffa98a]/28 via-[#ffa98a]/14 to-white/8 shadow-[0_4px_18px_rgba(255,169,138,0.22),inset_0_1px_1px_rgba(255,220,205,0.55)] will-change-transform"
              style={{
                width: `${pillStyle.w}px`,
                transform: `translate3d(${pillStyle.x}px, 0, 0) scaleY(${pillStyle.squash})`,
              }}
            >
              <div className="mx-auto mt-1 h-[1.5px] w-1/2 rounded-full bg-[#ffa98a]/70 blur-[0.3px]" />
            </div>
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isTabActive = highlightedHref === item.href;
            return (
              <Link
                key={item.href}
                ref={(el) => {
                  tabRefs.current[item.href] = el;
                }}
                href={item.href}
                prefetch={true}
                draggable={false}
                onClick={(e) => {
                  if (dragRef.current.hasMoved) {
                    e.preventDefault();
                    return;
                  }
                  if (item.href !== pathname) {
                    onSelectHref(item.href);
                  }
                }}
                className={cn(
                  "relative z-10 flex shrink-0 touch-manipulation items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold tracking-tight transition-transform duration-150 active:scale-95",
                  isTabActive
                    ? "scale-[1.04] text-[#ffa98a]"
                    : "text-slate-400 hover:text-slate-200"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{item.title}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
