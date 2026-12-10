"use client";

import L from "leaflet";
import { Wind } from "lucide-react";
import { useEffect, useRef, type RefObject } from "react";
import {
  blendWindSampleWithLocalAnchor,
  interpolateRegionalWind,
  projectDestinationLatLng,
  sampleRegularWindGrid,
  WIND_SPEED_BUCKETS,
  windSpeedMsToBucketIndex,
  type LocalWindAnchor,
  type RegionalWindPoint,
  type RegularWindGrid,
  type WindVectorSample,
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
  readonly windGrid?: RegularWindGrid | null;
  readonly regionalGrid?: readonly RegionalWindPoint[];
  readonly localWindAnchor?: LocalWindAnchor | null;
  readonly plumeOverlay?: PlumeCenterlineOverlay | null;
  readonly calmCenter?: { readonly lat: number; readonly lng: number } | null;
  readonly isCalm: boolean;
  readonly mapReadyVersion: number;
}

interface StreamParticle {
  xs: number[];
  ys: number[];
  cs: number[];
  age: number;
  life: number;
}

const CELL_SIZE = 8;
const MAX_TRAIL = 32;
const ALPHA_BUCKETS = 4;
const COLOR_BUCKETS = WIND_SPEED_BUCKETS.length;
const FRAME_INTERVAL_MS = 33;

export function WindSpeedLegend() {
  return (
    <div
      aria-label="คำอธิบายความเร็วลม"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-ground px-3 py-2 text-[11px] text-ink-muted"
    >
      <div className="flex items-center gap-1.5 font-semibold text-ink shrink-0">
        <Wind className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
        <span>ความเร็วลม (กม./ชม.)</span>
      </div>

      <div className="flex items-center gap-1.5 flex-1 min-w-[180px] max-w-[300px]">
        {WIND_SPEED_BUCKETS.map((bucket) => (
          <div key={bucket.labelKmh} className="flex-1 text-center min-w-0">
            <div
              className="h-2 rounded-full border border-ink/25"
              style={{ backgroundColor: bucket.color }}
            />
            <span className="block mt-0.5 tabular-nums leading-none text-[10px]">
              {bucket.labelKmh}
            </span>
          </div>
        ))}
      </div>

      <span className="text-[10px] text-ink-muted shrink-0">Open-Meteo</span>
    </div>
  );
}

function vectorSampleFromBearing(
  speedKmh: number,
  plumeBearingDeg: number
): WindVectorSample {
  const speedMs = speedKmh / 3.6;
  const rad = (plumeBearingDeg * Math.PI) / 180;
  return {
    u: speedMs * Math.sin(rad),
    v: speedMs * Math.cos(rad),
    speedMs,
    speedKmh,
    plumeBearingDeg,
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
  const rebuildRef = useRef<(() => void) | null>(null);

  const hasSpatialGrid =
    Boolean(options.windGrid) ||
    (options.regionalGrid !== undefined && options.regionalGrid.length > 0);
  const hasData = options.isCalm || options.uniformWind !== null || hasSpatialGrid;

  useEffect(() => {
    const map = latestRef.current.mapRef.current;
    if (!map || !options.enabled || !hasData) return;

    const pane = map.getPane("windPane") ?? map.createPane("windPane");
    pane.style.zIndex = "450";
    pane.style.pointerEvents = "none";

    const canvas = document.createElement("canvas");
    canvas.className = "tf-wind-flow";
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

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cols = 0;
    let rows = 0;
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);
    let sp = new Float32Array(0);
    let particles: StreamParticle[] = [];
    let rafId: number | null = null;
    let lastFrame = 0;
    let startTime = performance.now();
    let moving = false;
    let destroyed = false;

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const clearCanvas = () => {
      if (width > 0 && height > 0) {
        ctx.clearRect(0, 0, width, height);
      }
    };

    const syncCanvasTransform = () => {
      const size = map.getSize();
      if (size.x <= 0 || size.y <= 0) return false;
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
      }
      return true;
    };

    const sampleWindAtLatLng = (lat: number, lng: number): WindVectorSample | null => {
      const curr = latestRef.current;
      const anchor = curr.localWindAnchor ?? null;

      if (curr.windGrid) {
        const regional = sampleRegularWindGrid(lat, lng, curr.windGrid);
        if (!regional) return null;
        return blendWindSampleWithLocalAnchor(lat, lng, regional, anchor);
      }

      if (curr.regionalGrid && curr.regionalGrid.length > 0) {
        const idw = interpolateRegionalWind(lat, lng, curr.regionalGrid);
        if (!idw) return null;
        const regional = vectorSampleFromBearing(idw.speedKmh, idw.plumeBearingDeg);
        return blendWindSampleWithLocalAnchor(lat, lng, regional, anchor);
      }

      if (curr.uniformWind) {
        return vectorSampleFromBearing(curr.uniformWind.speedKmh, curr.uniformWind.plumeBearingDeg);
      }

      return null;
    };

    const cellIndex = (x: number, y: number): number => {
      const col = Math.round(x / CELL_SIZE);
      const row = Math.round(y / CELL_SIZE);
      if (col < 0 || row < 0 || col >= cols || row >= rows) return -1;
      return row * cols + col;
    };

    const spawnParticle = (p: StreamParticle): void => {
      p.xs.length = 0;
      p.ys.length = 0;
      p.cs.length = 0;
      p.age = 0;
      p.life = 75 + Math.floor(Math.random() * 81);
      if (cols <= 0 || rows <= 0 || width <= 0 || height <= 0) return;

      for (let attempt = 0; attempt < 10; attempt += 1) {
        const sx = Math.random() * width;
        const sy = Math.random() * height;
        const idx = cellIndex(sx, sy);
        if (idx >= 0 && !Number.isNaN(vx[idx]) && (vx[idx] !== 0 || vy[idx] !== 0)) {
          p.xs.push(sx);
          p.ys.push(sy);
          return;
        }
      }
    };

    const advanceParticle = (p: StreamParticle): void => {
      const len = p.xs.length;
      if (len === 0) {
        spawnParticle(p);
        return;
      }

      const lastX = p.xs[len - 1];
      const lastY = p.ys[len - 1];
      const idx = p.age >= p.life ? -1 : cellIndex(lastX, lastY);

      if (
        idx < 0 ||
        Number.isNaN(vx[idx]) ||
        (vx[idx] === 0 && vy[idx] === 0)
      ) {
        p.age = Math.max(p.age, p.life);
        p.xs.shift();
        p.ys.shift();
        p.cs.shift();
        return;
      }

      p.age += 1;
      p.xs.push(lastX + vx[idx]);
      p.ys.push(lastY + vy[idx]);
      p.cs.push(windSpeedMsToBucketIndex(sp[idx]));

      if (p.xs.length > MAX_TRAIL) {
        p.xs.shift();
        p.ys.shift();
        p.cs.shift();
      }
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
        // Skip very first 8% (inside fire pin) and outer 6%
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
      const isDark =
        typeof document !== "undefined" && document.documentElement.classList.contains("dark");
      const ringRgb = isDark ? "251, 191, 36" : "180, 83, 9";

      for (let i = 0; i < 3; i += 1) {
        const phase = staticFrame ? (i + 1) / 3 : (elapsedSec * 0.28 + i / 3) % 1;
        const radius = 16 + phase * 48;
        const alpha = (1 - phase) * (isDark ? 0.56 : 0.42);
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${ringRgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawTrailsBatched = (trails: readonly StreamParticle[]) => {
      const isDark =
        typeof document !== "undefined" && document.documentElement.classList.contains("dark");
      const haloStroke = isDark ? "rgba(0, 0, 0, 0.85)" : "rgba(15, 23, 42, 0.72)";

      if (typeof Path2D !== "undefined") {
        const buckets: Path2D[][] = Array.from({ length: ALPHA_BUCKETS }, () =>
          Array.from({ length: COLOR_BUCKETS }, () => new Path2D())
        );

        for (const p of trails) {
          const len = p.xs.length;
          if (len < 2) continue;
          for (let n = 0; n < len - 1; n += 1) {
            const alphaIdx = Math.min(
              ALPHA_BUCKETS - 1,
              Math.floor(((n + 1 + MAX_TRAIL - len) / (MAX_TRAIL - 1)) * ALPHA_BUCKETS)
            );
            const colorIdx = p.cs[n] ?? p.cs[n + 1] ?? 0;
            const path = buckets[alphaIdx]?.[colorIdx];
            if (path) {
              path.moveTo(p.xs[n], p.ys[n]);
              path.lineTo(p.xs[n + 1], p.ys[n + 1]);
            }
          }
        }

        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Pass 1: High-contrast halo for both Voyager light & inverted dark tiles
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = haloStroke;
        for (let a = 0; a < ALPHA_BUCKETS; a += 1) {
          ctx.globalAlpha = ((a + 1) / ALPHA_BUCKETS) * 0.85;
          for (let c = 0; c < COLOR_BUCKETS; c += 1) {
            ctx.stroke(buckets[a][c]);
          }
        }

        // Pass 2: Speed-colored core
        ctx.lineWidth = 1.6;
        for (let a = 0; a < ALPHA_BUCKETS; a += 1) {
          ctx.globalAlpha = (a + 1) / ALPHA_BUCKETS;
          for (let c = 0; c < COLOR_BUCKETS; c += 1) {
            ctx.strokeStyle = WIND_SPEED_BUCKETS[c].color;
            ctx.stroke(buckets[a][c]);
          }
        }

        ctx.globalAlpha = 1;
        return;
      }

      // Fallback when Path2D is unavailable
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const p of trails) {
        const len = p.xs.length;
        if (len < 2) continue;
        for (let n = 0; n < len - 1; n += 1) {
          const alphaFrac = (n + 1) / len;
          const colorIdx = p.cs[n] ?? 0;

          ctx.globalAlpha = alphaFrac * 0.85;
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = haloStroke;
          ctx.beginPath();
          ctx.moveTo(p.xs[n], p.ys[n]);
          ctx.lineTo(p.xs[n + 1], p.ys[n + 1]);
          ctx.stroke();

          ctx.globalAlpha = alphaFrac;
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = WIND_SPEED_BUCKETS[colorIdx]?.color ?? WIND_SPEED_BUCKETS[0].color;
          ctx.beginPath();
          ctx.moveTo(p.xs[n], p.ys[n]);
          ctx.lineTo(p.xs[n + 1], p.ys[n + 1]);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawStaticFrame = () => {
      clearCanvas();
      if (width <= 0 || height <= 0) return;

      const curr = latestRef.current;
      const spatialActive =
        Boolean(curr.windGrid) || Boolean(curr.regionalGrid && curr.regionalGrid.length > 0);
      const shouldDrawStreamlines = spatialActive || !curr.isCalm;

      if (shouldDrawStreamlines && cols > 0 && rows > 0) {
        const staticTrails: StreamParticle[] = [];
        const spacing = 56;
        for (let sy = spacing / 2; sy < height; sy += spacing) {
          for (let sx = spacing / 2; sx < width; sx += spacing) {
            const p: StreamParticle = { xs: [sx], ys: [sy], cs: [], age: 0, life: 16 };
            for (let step = 0; step < 14; step += 1) {
              const curX = p.xs[p.xs.length - 1];
              const curY = p.ys[p.ys.length - 1];
              const idx = cellIndex(curX, curY);
              if (idx < 0 || Number.isNaN(vx[idx]) || (vx[idx] === 0 && vy[idx] === 0)) {
                break;
              }
              p.xs.push(curX + vx[idx] * 2);
              p.ys.push(curY + vy[idx] * 2);
              p.cs.push(windSpeedMsToBucketIndex(sp[idx]));
            }
            if (p.xs.length >= 2) {
              staticTrails.push(p);
            }
          }
        }
        drawTrailsBatched(staticTrails);
      }

      if (curr.isCalm) {
        drawCalmRings(0, true);
      }
      if (curr.plumeOverlay && !curr.isCalm) {
        drawPlumeChevrons(0.45);
      }
    };

    const stepFrame = (now: number) => {
      if (destroyed || moving) return;
      rafId = window.requestAnimationFrame(stepFrame);
      if (lastFrame && now - lastFrame < FRAME_INTERVAL_MS) return;
      lastFrame = now;

      const elapsedSec = (now - startTime) / 1000;
      clearCanvas();
      if (width <= 0 || height <= 0) return;

      const curr = latestRef.current;
      const spatialActive =
        Boolean(curr.windGrid) || Boolean(curr.regionalGrid && curr.regionalGrid.length > 0);
      const shouldDrawStreamlines = spatialActive || !curr.isCalm;

      if (shouldDrawStreamlines) {
        for (let i = 0; i < particles.length; i += 1) {
          advanceParticle(particles[i]);
        }
        drawTrailsBatched(particles);
      }

      if (curr.isCalm) {
        drawCalmRings(elapsedSec, false);
      }

      if (curr.plumeOverlay && !curr.isCalm) {
        const localSpeedKmh = curr.localWindAnchor?.speedKmh ?? curr.uniformWind?.speedKmh;
        const chevronSpeed =
          typeof localSpeedKmh === "number"
            ? Math.max(0.22, Math.min(0.65, localSpeedKmh * 0.022))
            : 0.3;
        drawPlumeChevrons((elapsedSec * chevronSpeed) % 1);
      }
    };

    const startLoop = () => {
      if (rafId !== null || moving || destroyed || reducedMotion || document.hidden) return;
      lastFrame = 0;
      startTime = performance.now();
      rafId = window.requestAnimationFrame(stepFrame);
    };

    const rebuild = () => {
      if (destroyed) return;
      stopLoop();
      if (!syncCanvasTransform()) return;
      clearCanvas();

      const curr = latestRef.current;
      const spatialActive =
        Boolean(curr.windGrid) || Boolean(curr.regionalGrid && curr.regionalGrid.length > 0);
      const shouldComputeField = spatialActive || !curr.isCalm;

      cols = Math.ceil(width / CELL_SIZE) + 1;
      rows = Math.ceil(height / CELL_SIZE) + 1;
      const totalCells = cols * rows;
      vx = new Float32Array(totalCells);
      vy = new Float32Array(totalCells);
      sp = new Float32Array(totalCells);

      if (shouldComputeField) {
        for (let r = 0; r < rows; r += 1) {
          const y = r * CELL_SIZE;
          for (let c = 0; c < cols; c += 1) {
            const x = c * CELL_SIZE;
            const idx = r * cols + c;
            const ll = map.containerPointToLatLng([x, y]);
            const sample = Number.isFinite(ll.lat) && Number.isFinite(ll.lng)
              ? sampleWindAtLatLng(ll.lat, ll.lng)
              : null;

            if (!sample) {
              vx[idx] = Number.NaN;
              vy[idx] = Number.NaN;
              sp[idx] = 0;
              continue;
            }

            if (sample.speedMs < 0.05) {
              vx[idx] = 0;
              vy[idx] = 0;
              sp[idx] = sample.speedMs;
              continue;
            }

            const stepPx = Math.max(0.75, Math.min(3.8, 0.55 + sample.speedMs * 0.34));
            vx[idx] = (sample.u / sample.speedMs) * stepPx;
            vy[idx] = (-sample.v / sample.speedMs) * stepPx;
            sp[idx] = sample.speedMs;
          }
        }
      } else {
        vx.fill(Number.NaN);
        vy.fill(Number.NaN);
      }

      if (reducedMotion) {
        drawStaticFrame();
        return;
      }

      const count = Math.max(110, Math.min(420, Math.round((width * height) / 2200)));
      particles = Array.from({ length: count }, () => {
        const p: StreamParticle = { xs: [], ys: [], cs: [], age: 0, life: 0 };
        spawnParticle(p);
        p.age = Math.floor(Math.random() * p.life * 0.6);
        return p;
      });
      startLoop();
    };

    const handleMoveStart = () => {
      moving = true;
      stopLoop();
      clearCanvas();
    };

    const handleMoveEnd = () => {
      moving = false;
      rebuild();
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    rebuildRef.current = rebuild;
    map.on("movestart zoomstart", handleMoveStart);
    map.on("moveend zoomend resize", handleMoveEnd);
    document.addEventListener("visibilitychange", handleVisibility);

    rebuild();

    return () => {
      destroyed = true;
      rebuildRef.current = null;
      stopLoop();
      map.off("movestart zoomstart", handleMoveStart);
      map.off("moveend zoomend resize", handleMoveEnd);
      document.removeEventListener("visibilitychange", handleVisibility);
      canvas.remove();
    };
  }, [options.enabled, options.mapReadyVersion, hasData, options.isCalm]);

  useEffect(() => {
    rebuildRef.current?.();
  }, [
    options.windGrid,
    options.regionalGrid,
    options.localWindAnchor,
    options.uniformWind,
    options.plumeOverlay,
    options.calmCenter,
  ]);
}
