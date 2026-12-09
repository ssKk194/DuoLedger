"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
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
  const tabRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const targetRef = useRef<{ left: number; width: number }>({
    left: 0,
    width: 0,
  });

  // Spring physics state (x, width, and horizontal velocity)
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
    stretch: number;
    squash: number;
  } | null>(null);

  const activeItem =
    NAV_ITEMS.find(
      (item) =>
        effectivePath === item.href ||
        effectivePath.startsWith(`${item.href}/`)
    ) ?? NAV_ITEMS[0];

  useEffect(() => {
    const el = tabRefs.current[activeItem.href];
    if (!el) return;

    const nextTarget = { left: el.offsetLeft, width: el.offsetWidth };
    targetRef.current = nextTarget;

    el.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });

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
        stretch: 0,
        squash: 1,
      });
    }
  }, [activeItem.href]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const stiffness = 360;
    const damping = 26;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.032);
      lastTime = now;

      const s = springRef.current;
      const t = targetRef.current;

      if (s.initialized && dt > 0) {
        const ax = (t.left - s.x) * stiffness - s.vx * damping;
        s.vx += ax * dt;
        s.x += s.vx * dt;

        const aw = (t.width - s.w) * stiffness - s.vw * damping;
        s.vw += aw * dt;
        s.w += s.vw * dt;

        const speed = Math.abs(s.vx);
        const stretch = clamp(speed * 0.025, 0, 20);
        const squash = 1 - clamp(speed * 0.00018, 0, 0.07);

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
          setPillStyle({ x: t.left, w: t.width, stretch: 0, squash: 1 });
        } else {
          setPillStyle({
            x: s.x - (s.vx > 0 ? stretch * 0.25 : stretch * 0.75),
            w: s.w + stretch,
            stretch,
            squash,
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <nav
      aria-label="Mobile mercury glass navigation dock"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="pointer-events-auto mx-auto max-w-xl overflow-hidden rounded-full border border-white/15 bg-slate-950/85 p-1.5 shadow-[0_14px_40px_rgba(2,6,23,0.45),inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl saturate-150">
        <div className="no-scrollbar relative flex items-center gap-1 overflow-x-auto scroll-smooth">
          {/* Velocity-Stretched Mercury Drop Capsule */}
          {pillStyle && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 rounded-full border border-white/25 bg-gradient-to-b from-white/22 via-white/12 to-white/8 shadow-[0_4px_18px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.45)] will-change-transform"
              style={{
                width: `${pillStyle.w}px`,
                transform: `translate3d(${pillStyle.x}px, 0, 0) scaleY(${pillStyle.squash})`,
              }}
            >
              {/* Top Specular Rim Highlight */}
              <div className="mx-auto mt-1 h-[1.5px] w-1/2 rounded-full bg-white/45 blur-[0.3px]" />
            </div>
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
                  tabRefs.current[item.href] = el;
                }}
                href={item.href}
                prefetch={true}
                onClick={() => {
                  if (item.href !== pathname) {
                    onSelectHref(item.href);
                  }
                }}
                className={cn(
                  "relative z-10 flex shrink-0 touch-manipulation items-center gap-1.5 rounded-full px-3.5 py-2.5 text-xs font-semibold tracking-tight transition-colors duration-200 active:scale-95",
                  isTabActive
                    ? "text-white"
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
