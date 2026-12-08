# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 15 (App Router, TypeScript), React 19, Tailwind CSS v4, Leaflet, Lucide React, Vitest — deployed on Vercel (Operate mode, code-first)

## Users

Thai parents and residents living or working near industrial/chemical zones or wildfire/open-burning areas, opening on mobile browsers and LINE In-App WebView in daylight or at night during fire alerts.

## Product Purpose

**ทันไฟ (ThanFai · ไทฟัน)** — Zero-login Thai mobile-first fire situation hub and wind-plume risk checker helping residents determine within 60 seconds whether smoke is blowing toward their home (downwind / upwind / calm-wind pooling), view live anonymized Amphoe-level fire hotspots, screen forwarded LINE messages for rumor and unsafe-advice signals, and act on 1-2-3 DDPM/PCD safety steps.

## Positioning

Combines live Amphoe-grouped anonymized fire hotspot feed (NASA FIRMS) + real-time 10m wind-plume engine (Open-Meteo) + 100% deterministic Zero-LLM, Zero-Echo LINE rumor screening + 1-tap LINE Deep Link sharing so relatives calculate risk for their own district.

## Operating Context

Thai family LINE groups, LINE In-App WebView (iOS/Android), high-stress outdoor daylight and late-night emergency checks; Elemental Hackathon (Fire element, deadline Dec 10, 2026 18:00 ICT).

## Capabilities and Constraints

- **Hard Pass/Fail Disqualification Gate:** ZERO company names, factory names, individuals, or legal cases anywhere in the UI, shared outputs, logs, or test fixtures.
- **Zero-PII Server Footprint:** Home coordinates never leave the browser except 2-decimal-place rounded coordinates sent directly client-side to Open-Meteo; raw pasted LINE messages are immediately cleared and never rendered, shared, or logged.
- **No LLM and No URL Scraping in V1:** 100% deterministic closed-vocabulary allowlist extractor plus 2-tap manual fallback (`Area + Fire Type`).
- **Honest Safety Semantics:** Never display "Safe" on missing FIRMS hotspots, calm winds (`< 5 km/h`), same-Amphoe/near distances, or degraded APIs.
- **Synthetic First-Run Trials:** Include 1-tap clearly labeled synthetic sample LINE messages (`isSyntheticSample: true`, zero company names) so first-time parents and judges can try the screening flow immediately.

## Brand Commitments

- **Brand:** ทันไฟ (ThanFai) · Thai spoonerism slogan **ไทฟัน** (ทัน-ไฟ ↔ ไท-ฟัน).
- **Visual Authority:** High-Contrast Daylight Civil-Defense Field Sheet — warm light ground + deep civil-defense navy header shell so Red/Amber/Emerald risk signals pop cleanly in outdoor sunlight and at night.
- **Typography & Iconography:** `Noto Sans Thai` font family; Lucide SVG icons only (no emoji icons).

## Evidence on Hand

- Technical architecture and revised 5-stage review specification: `docs/designs/fire_plume_risk_check_design.md`
- Everyday plain-Thai project brief: `docs/designs/fire_plume_risk_check.md`
- Geographic source data: OpenGISData-Thailand (928 districts WGS84 centroids) + `kongvut/thai-province-data` (77 provinces, 928 districts, 5-digit postal codes)
- Subdistrict search: 7,352 ตำบล/แขวง — names & postal codes from `kongvut/thai-province-data` (MIT), centroids from OpenGISData-Thailand `subdistricts.geojson` (CC BY 4.0); loaded on demand from `src/data/thaiTambons.ts`. Left out: 75 with no coordinate in either source (mostly recently redrawn Bangkok แขวง) and 9 whose names trip the compliance guard (e.g. ศาลเจ้าพ่อเสือ)
- **Not yet run:** Real-user unguided 60-second testing (`>= 3` non-team users) is scheduled for Dec 8–9, 2026 after Phase 3 deploy; never fabricate test results or user quotes.

## Product Principles

1. **Honest Safety Semantics:** Never equate absence of satellite hotspots, low coarse PM2.5, or upwind bearing during calm winds with safety.
2. **Zero-Echo Compliance by Construction:** Closed-vocabulary allowlists guarantee private company names and user PII cannot leak into UI, share templates, or logs.
3. **Data-First 3-Second Legibility:** Risk verdict banner, SVG smoke compass, and 1-2-3 safety playbook render immediately above lazy maps.
4. **LINE WebView Resilience:** Tolerate missing/cleared `localStorage` via Cold-Start Deep Link Inversion and native `line.me/R/msg/text/` sharing.
5. **Earned Operational Familiarity:** Standard web controls, 44–48px touch targets, and crisp state color-coding without visual clutter.

## Accessibility & Inclusion

- Mobile-first from 360px width upward with `16px` base Thai prose, `44px–48px` minimum touch targets, and `>= 8px` spacing between adjacent controls.
- WCAG AA `4.5:1` minimum text contrast, non-color-only state cues (paired icons, explicit Thai labels, and SVG compass patterns), visible keyboard focus rings, and `prefers-reduced-motion` support.
