"use client";

import L from "leaflet";
import { useEffect, useRef, type RefObject } from "react";
import {
  interpolateRegionalWind,
  projectDestinationLatLng,
  type RegionalWindPoint,
} from "@/lib/plume/windDisplay";

export interface PlumeCenterlineOverlay {
  readonly originLat: number;
  readonly originLng: number;
  readonly plumeBearingDeg: number;
  readonly coneDistKm: number;
  readonly color: string;
}

export interface UseLeafletWindFlowOptions {
  readonly mapRef: RefObject<L.Map | null>;
  readonly enabled: boolean;
  readonly uniformWind: { readonly speedKmh: number; readonly plumeBearingDeg: number } | null;
  readonly regionalGrid?: readonly RegionalWindPoint[];
  readonly plumeOverlay?: PlumeCenterlineOverlay | null;
  readonly calmCenter?: { readonly lat: number; readonly lng: number } | null;
  readonly isCalm: boolean;
  readonly mapReadyVersion: number;
}

interface FlowParticle {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

const PARTICLE_COUNT = 56;

function spawnParticle(width: number, height: number, randomAge = false): FlowParticle {
  const maxAge = 1.4 + Math.random() * 1.4;
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    age: randomAge ? Math.random() * maxAge : 0,
    maxAge,
  };
}

function drawChevron(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.translate(x, y);
  // 0° North points upward (-y) in canvas coordinates
  ctx.rotate(angleRad);

  const drawShape = () => {
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.lineTo(0, -5);
    ctx.lineTo(6, 4);
  };

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = alpha * 0.85;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = 4.2;
  drawShape();
  ctx.stroke();

  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  drawShape();
  ctx.stroke();

  ctx.restore();
}

export function useLeafletWindFlowLayer(options: UseLeafletWindFlowOptions): void {
  const latestRef = useRef(options);
  latestRef.current = options;
  const staticRedrawRef = useRef<(() => void) | null>(null);

  const hasData =
    options.isCalm ||
    options.uniformWind !== null ||
    (options.regionalGrid !== undefined && options.regionalGrid.length > 0);

  useEffect(() => {
    const map = latestRef.current.mapRef.current;
    if (!map || !options.enabled || !hasData) return;

    const pane = map.getPane("windPane") ?? map.createPane("windPane");
    pane.style.zIndex = "450";
    pane.style.pointerEvents = "none";

    const canvas = document.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.top = "0";
    canvas.style.left = "0";
    canvas.style.pointerEvents = "none";
    canvas.setAttribute("aria-hidden", "true");
    pane.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.remove();
      return;
    }

    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles: FlowParticle[] = [];

    const syncCanvasTransform = () => {
      const size = map.getSize();
      if (size.x <= 0 || size.y <= 0) return;
      const topLeft = map.containerPointToLayerPoint([0, 0]);
      L.DomUtil.setPosition(canvas, topLeft);

      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (size.x !== width || size.y !== height || nextDpr !== dpr) {
        width = size.x;
        height = size.y;
        dpr = nextDpr;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        particles = Array.from({ length: PARTICLE_COUNT }, () => spawnParticle(width, height, true));
      }
    };

    syncCanvasTransform();

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const sampleWindAtPoint = (
      x: number,
      y: number
    ): { speedKmh: number; plumeBearingDeg: number } | null => {
      const curr = latestRef.current;
      if (curr.uniformWind) return curr.uniformWind;
      if (curr.regionalGrid && curr.regionalGrid.length > 0) {
        const ll = map.containerPointToLatLng([x, y]);
        return interpolateRegionalWind(ll.lat, ll.lng, curr.regionalGrid);
      }
      return null;
    };

    const drawPlumeChevrons = (phase: number) => {
      const plume = latestRef.current.plumeOverlay;
      if (!plume || latestRef.current.isCalm) return;

      const startPt = map.latLngToContainerPoint([plume.originLat, plume.originLng]);
      const endLatLng = projectDestinationLatLng(
        plume.originLat,
        plume.originLng,
        plume.plumeBearingDeg,
        plume.coneDistKm
      );
      const endPt = map.latLngToContainerPoint(endLatLng);

      const dx = endPt.x - startPt.x;
      const dy = endPt.y - startPt.y;
      const totalPx = Math.hypot(dx, dy);
      if (totalPx < 24) return;

      const angleRad = Math.atan2(dx, -dy);
      const chevronCount = 5;
      for (let i = 0; i < chevronCount; i += 1) {
        const t = (i / chevronCount + phase) % 1;
        // Skip very first 6% (inside fire pin) and outer 4%
        const clampedT = 0.08 + t * 0.86;
        const cx = startPt.x + dx * clampedT;
        const cy = startPt.y + dy * clampedT;
        const edgeAlpha = Math.sin(t * Math.PI) * 0.9 + 0.1;
        drawChevron(ctx, cx, cy, angleRad, plume.color, Math.min(1, edgeAlpha));
      }
    };

    const drawCalmRings = (elapsedSec: number, staticFrame: boolean) => {
      const center = latestRef.current.calmCenter;
      const pt = center
        ? map.latLngToContainerPoint([center.lat, center.lng])
        : L.point(width / 2, height / 2);

      for (let i = 0; i < 3; i += 1) {
        const phase = staticFrame ? (i + 1) / 3 : (elapsedSec * 0.28 + i / 3) % 1;
        const radius = 16 + phase * 48;
        const alpha = (1 - phase) * 0.42;
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(180, 83, 9, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawStaticFrame = () => {
      syncCanvasTransform();
      if (width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      if (latestRef.current.isCalm) {
        drawCalmRings(0, true);
        return;
      }

      const cols = 6;
      const rows = 5;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const x = ((c + 0.5) / cols) * width;
          const y = ((r + 0.5) / rows) * height;
          const sample = sampleWindAtPoint(x, y);
          if (!sample || sample.speedKmh < 1) continue;
          const rad = (sample.plumeBearingDeg * Math.PI) / 180;
          const len = Math.min(26, 12 + sample.speedKmh * 0.45);
          const x2 = x + Math.sin(rad) * len;
          const y2 = y - Math.cos(rad) * len;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = "rgba(3, 105, 161, 0.38)";
          ctx.lineWidth = 1.6;
          ctx.lineCap = "round";
          ctx.stroke();
          ctx.restore();
        }
      }
      drawPlumeChevrons(0.45);
    };

    let rafId: number | null = null;
    let lastTime = performance.now();
    const startTime = lastTime;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsedSec = (now - startTime) / 1000;

      syncCanvasTransform();
      if (width > 0 && height > 0) {
        ctx.clearRect(0, 0, width, height);

        if (latestRef.current.isCalm) {
          drawCalmRings(elapsedSec, false);
        } else {
          ctx.lineCap = "round";
          for (let i = 0; i < particles.length; i += 1) {
            const p = particles[i];
            p.age += dt;
            if (p.age >= p.maxAge || p.x < -20 || p.x > width + 20 || p.y < -20 || p.y > height + 20) {
              particles[i] = spawnParticle(width, height, false);
              continue;
            }

            const sample = sampleWindAtPoint(p.x, p.y);
            if (!sample || sample.speedKmh < 1) {
              continue;
            }

            const speedPx = Math.max(22, Math.min(78, 16 + sample.speedKmh * 2.2));
            const rad = (sample.plumeBearingDeg * Math.PI) / 180;
            const vx = Math.sin(rad) * speedPx;
            const vy = -Math.cos(rad) * speedPx;

            const prevX = p.x;
            const prevY = p.y;
            p.x += vx * dt;
            p.y += vy * dt;

            const lifeRatio = p.age / p.maxAge;
            const fade = Math.sin(lifeRatio * Math.PI);
            const alpha = Math.max(0.08, Math.min(0.56, fade * 0.56));

            const tailLen = Math.min(26, 11 + sample.speedKmh * 0.55);
            const tailX = p.x - Math.sin(rad) * tailLen;
            const tailY = p.y + Math.cos(rad) * tailLen;

            // Only draw if particle stayed within canvas jump bounds
            if (Math.hypot(p.x - prevX, p.y - prevY) < 40) {
              const grad = ctx.createLinearGradient(tailX, tailY, p.x, p.y);
              grad.addColorStop(0, "rgba(3, 105, 161, 0)");
              grad.addColorStop(1, `rgba(3, 105, 161, ${alpha.toFixed(3)})`);
              ctx.beginPath();
              ctx.moveTo(tailX, tailY);
              ctx.lineTo(p.x, p.y);
              ctx.strokeStyle = grad;
              ctx.lineWidth = 1.8;
              ctx.stroke();
            }
          }

          const chevronSpeed = latestRef.current.uniformWind
            ? Math.max(0.22, Math.min(0.65, latestRef.current.uniformWind.speedKmh * 0.022))
            : 0.3;
          drawPlumeChevrons((elapsedSec * chevronSpeed) % 1);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const handleViewportChange = () => {
      if (reducedMotion) {
        drawStaticFrame();
      } else {
        syncCanvasTransform();
      }
    };

    map.on("move zoom moveend zoomend resize", handleViewportChange);

    if (reducedMotion) {
      staticRedrawRef.current = drawStaticFrame;
      drawStaticFrame();
    } else {
      staticRedrawRef.current = null;
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      staticRedrawRef.current = null;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      map.off("move zoom moveend zoomend resize", handleViewportChange);
      canvas.remove();
    };
  }, [options.enabled, options.mapReadyVersion, hasData, options.isCalm]);

  useEffect(() => {
    staticRedrawRef.current?.();
  }, [options.uniformWind, options.regionalGrid, options.plumeOverlay, options.calmCenter]);
}
