"use client";

import { useEffect, useRef } from "react";

interface DynamicBridgeCanvasProps {
  /** Normalized pointer X (-1 left .. 1 right) */
  pointerX: number;
  /** Normalized pointer Y (-1 top .. 1 bottom) */
  pointerY: number;
  /** Whether ambient rain streaks are enabled */
  ambientRain: boolean;
}

/**
 * Interactive 3D perspective suspension bridge canvas.
 * Moving the pointer shifts the vanishing point and camera angle dynamically
 * from left, right, up, and down, while rendering atmospheric foliage silhouettes,
 * bridge cables, wooden planks, and drifting mist/embers in black, white, and red.
 */
export function DynamicBridgeCanvas({
  pointerX,
  pointerY,
  ambientRain,
}: DynamicBridgeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef({ x: pointerX, y: pointerY });
  const rainRef = useRef(ambientRain);

  useEffect(() => {
    targetRef.current = { x: pointerX, y: pointerY };
  }, [pointerX, pointerY]);

  useEffect(() => {
    rainRef.current = ambientRain;
  }, [ambientRain]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const onResize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    // Smooth camera state
    const cam = { x: 0, y: 0, t: 0 };

    // Atmospheric embers & rain
    const embers = Array.from({ length: 48 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.9 + Math.random() * 1.9,
      speedY: 0.0004 + Math.random() * 0.0009,
      speedX: (Math.random() - 0.5) * 0.0004,
      red: i % 3 === 0,
      alpha: 0.2 + Math.random() * 0.5,
    }));

    const drops = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      len: 14 + Math.random() * 24,
      speed: 0.006 + Math.random() * 0.008,
      alpha: 0.07 + Math.random() * 0.14,
    }));

    const project = (
      worldX: number,
      worldY: number,
      z: number,
      vpX: number,
      vpY: number
    ) => {
      const fov = Math.min(w, h) * 0.9;
      const scale = fov / Math.max(0.2, z);
      return {
        x: vpX + (worldX - cam.x * 1.45) * scale,
        y: vpY + (worldY - cam.y * 0.85) * scale,
        scale,
      };
    };

    const drawFoliageSide = (
      side: -1 | 1,
      vpX: number,
      vpY: number,
      camShiftX: number,
      camShiftY: number
    ) => {
      // Multi-layered dark canopy silhouettes framing the bridge like the Amazonia scene
      const layers = [
        { depth: 0.35, color: "rgba(6, 7, 10, 0.92)", reach: 0.36 },
        { depth: 0.7, color: "rgba(12, 10, 14, 0.85)", reach: 0.42 },
      ];

      for (const layer of layers) {
        ctx.fillStyle = layer.color;
        ctx.beginPath();
        const edgeX = side === -1 ? 0 : w;
        ctx.moveTo(edgeX, 0);
        const steps = 11;
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const y = frac * h;
          const inward =
            w *
            layer.reach *
            (0.45 + 0.55 * Math.sin(frac * Math.PI * 0.85 + 0.3)) *
            (1 - Math.abs(frac - 0.52) * 0.35);
          const jagged =
            Math.sin(i * 2.4 + cam.t * 0.4 + side) * 22 +
            Math.cos(i * 4.1) * 12;
          const px =
            side === -1
              ? Math.max(0, inward + jagged - camShiftX * layer.depth * 48)
              : Math.min(w, w - inward - jagged - camShiftX * layer.depth * 48);
          const py = y - camShiftY * layer.depth * 22;
          ctx.lineTo(px, py);
        }
        ctx.lineTo(edgeX, h);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle crimson moonlight rim on inner canopy leaves
      const rimGrad = ctx.createRadialGradient(
        vpX + side * w * 0.28,
        vpY,
        10,
        vpX + side * w * 0.28,
        vpY,
        w * 0.35
      );
      rimGrad.addColorStop(0, "rgba(244, 63, 94, 0.10)");
      rimGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = rimGrad;
      ctx.fillRect(0, 0, w, h);
    };

    const render = () => {
      cam.t += 0.016;
      // Gentle idle sway + smooth pointer tracking
      const idleX = Math.sin(cam.t * 0.45) * 0.08;
      const idleY = Math.cos(cam.t * 0.35) * 0.05;
      const targetX = targetRef.current.x + idleX;
      const targetY = targetRef.current.y + idleY;

      cam.x += (targetX - cam.x) * 0.08;
      cam.y += (targetY - cam.y) * 0.08;

      ctx.clearRect(0, 0, w, h);

      // Deep black-crimson-mist sky gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#030305");
      bg.addColorStop(0.45, "#09070b");
      bg.addColorStop(1, "#020203");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Vanishing point shifts dynamically with pointer direction
      const vpX = w * 0.5 + cam.x * w * 0.14;
      const vpY = h * 0.34 + cam.y * h * 0.11;

      // Glowing atmospheric portal at the far end of the bridge
      const portal = ctx.createRadialGradient(vpX, vpY, 6, vpX, vpY, w * 0.42);
      portal.addColorStop(0, "rgba(255, 255, 255, 0.22)");
      portal.addColorStop(0.22, "rgba(244, 63, 94, 0.22)");
      portal.addColorStop(0.55, "rgba(190, 18, 60, 0.08)");
      portal.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = portal;
      ctx.fillRect(0, 0, w, h);

      // Draw far-to-near suspension bridge
      const zMin = 0.72;
      const zMax = 9.5;
      const plankCount = 46;
      const bridgeHalfWidth = 0.62;
      const deckBaseY = 0.72;
      const railHeight = 0.48;

      // Suspension sag curve
      const getSag = (tNorm: number) =>
        Math.sin(tNorm * Math.PI) * 0.28;

      // Collect points along the bridge
      const leftDeck: { x: number; y: number }[] = [];
      const rightDeck: { x: number; y: number }[] = [];
      const leftRail: { x: number; y: number }[] = [];
      const rightRail: { x: number; y: number }[] = [];

      for (let i = 0; i <= plankCount; i++) {
        const tNorm = i / plankCount; // 0 = near, 1 = far
        const z = zMin + Math.pow(tNorm, 1.45) * (zMax - zMin);
        const sag = getSag(tNorm);

        const pLD = project(-bridgeHalfWidth, deckBaseY + sag, z, vpX, vpY);
        const pRD = project(bridgeHalfWidth, deckBaseY + sag, z, vpX, vpY);
        const pLR = project(
          -bridgeHalfWidth * 1.16,
          deckBaseY + sag - railHeight,
          z,
          vpX,
          vpY
        );
        const pRR = project(
          bridgeHalfWidth * 1.16,
          deckBaseY + sag - railHeight,
          z,
          vpX,
          vpY
        );

        leftDeck.push(pLD);
        rightDeck.push(pRD);
        leftRail.push(pLR);
        rightRail.push(pRR);
      }

      // Bridge shadow abyss below deck
      ctx.beginPath();
      ctx.moveTo(leftDeck[0].x, leftDeck[0].y);
      for (let i = 1; i < leftDeck.length; i++) {
        ctx.lineTo(leftDeck[i].x, leftDeck[i].y);
      }
      for (let i = rightDeck.length - 1; i >= 0; i--) {
        ctx.lineTo(rightDeck[i].x, rightDeck[i].y);
      }
      ctx.closePath();
      const deckBed = ctx.createLinearGradient(0, vpY, 0, h);
      deckBed.addColorStop(0, "rgba(15, 10, 14, 0.9)");
      deckBed.addColorStop(1, "rgba(25, 22, 26, 0.98)");
      ctx.fillStyle = deckBed;
      ctx.fill();

      // Draw planks from far to near
      for (let i = plankCount - 1; i >= 0; i--) {
        const depthFade = 1 - i / plankCount;
        const ld0 = leftDeck[i];
        const rd0 = rightDeck[i];
        const ld1 = leftDeck[i + 1];
        const rd1 = rightDeck[i + 1];

        ctx.beginPath();
        ctx.moveTo(ld0.x, ld0.y);
        ctx.lineTo(rd0.x, rd0.y);
        ctx.lineTo(rd1.x, rd1.y);
        ctx.lineTo(ld1.x, ld1.y);
        ctx.closePath();

        const tone = Math.round(32 + depthFade * 68);
        ctx.fillStyle = `rgba(${tone + 10}, ${tone}, ${tone + 4}, ${0.35 + depthFade * 0.62})`;
        ctx.fill();

        ctx.strokeStyle = `rgba(255, 255, 255, ${0.06 + depthFade * 0.24})`;
        ctx.lineWidth = Math.max(0.6, depthFade * 1.8);
        ctx.stroke();

        // Vertical side net/suspender lines every 2 planks
        if (i % 2 === 0) {
          ctx.beginPath();
          ctx.moveTo(ld0.x, ld0.y);
          ctx.lineTo(leftRail[i].x, leftRail[i].y);
          ctx.moveTo(rd0.x, rd0.y);
          ctx.lineTo(rightRail[i].x, rightRail[i].y);
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.07 + depthFade * 0.22})`;
          ctx.lineWidth = Math.max(0.5, depthFade * 1.4);
          ctx.stroke();
        }
      }

      // Main left & right suspension handrail cables with subtle red glow
      const drawCable = (pts: { x: number; y: number }[], glow: boolean) => {
        ctx.beginPath();
        pts.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        if (glow) {
          ctx.strokeStyle = "rgba(244, 63, 94, 0.32)";
          ctx.lineWidth = 5;
          ctx.stroke();
        }
        ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      };

      drawCable(leftRail, true);
      drawCable(rightRail, true);

      // Framing dark canopy silhouettes on left & right
      drawFoliageSide(-1, vpX, vpY, cam.x, cam.y);
      drawFoliageSide(1, vpX, vpY, cam.x, cam.y);

      // Drifting embers
      for (const e of embers) {
        e.y -= e.speedY;
        e.x += e.speedX;
        if (e.y < 0) {
          e.y = 1;
          e.x = Math.random();
        }
        if (e.x < 0) e.x = 1;
        if (e.x > 1) e.x = 0;

        ctx.beginPath();
        ctx.arc(e.x * w, e.y * h, e.r, 0, Math.PI * 2);
        ctx.fillStyle = e.red
          ? `rgba(244, 63, 94, ${e.alpha})`
          : `rgba(255, 255, 255, ${e.alpha * 0.75})`;
        ctx.fill();
      }

      // Optional atmospheric rain streaks
      if (rainRef.current) {
        for (const d of drops) {
          d.y += d.speed;
          d.x -= 0.0005;
          if (d.y > 1.05) {
            d.y = -0.05;
            d.x = Math.random();
          }
          ctx.beginPath();
          ctx.moveTo(d.x * w, d.y * h);
          ctx.lineTo(d.x * w - 2.5, d.y * h + d.len);
          ctx.strokeStyle = `rgba(255, 255, 255, ${d.alpha})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
