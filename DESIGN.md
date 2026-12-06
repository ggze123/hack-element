# Design System — ทันไฟ (ThanFai · ไทฟัน)

Durable visual design specification derived from the built `src/app/` and `src/components/` implementation (`Operate` mode, **Ember Glass Command**).

## Aesthetic Direction

- **World:** **Ember Glass Command** — Fixed full-bleed atmospheric wildfire backdrop ([public/images/wildfire-bg.jpg](public/images/wildfire-bg.jpg), `blur(2px)` + calibrated dark smoke scrim `#0A0E14` `58% -> 82% -> 94%` + subtle ember vignette) paired with frosted smoked-glass cards (`rgba(15, 21, 30, 0.78)`, `backdrop-filter: blur(14px)`, `1px solid rgba(255, 255, 255, 0.14)`), built with `shadcn/ui` primitives and restrained `Magic UI` telemetry accents.
- **Reading Scene:** Parents and residents checking mobile screens under emergency alerts or nighttime smoke events inside LINE In-App WebView, Safari iOS, and Chrome Android, as well as pitch/desktop monitors.

## Color Tokens (`src/app/globals.css`)

| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Ground | `--color-ground` / `--background` | `#0A0E14` | Root HTML fallback canvas & smoked-glass base |
| Surface (Glass) | `--color-surface` / `.ember-glass` | `rgba(15, 21, 30, 0.78)` | Frosted smoked-glass operational cards (`blur(14px)`) |
| Surface Solid | `--color-surface-solid` / `--popover` | `#101722` | Dialog modal, Command palette results, Sonner toasts |
| Surface Muted | `--color-surface-muted` / `--muted` | `rgba(255, 255, 255, 0.06)` | Secondary inputs, dividers, subtle inner surfaces |
| Border | `--color-border` / `--border` | `rgba(255, 255, 255, 0.14)` | Crisp `1px` single-elevation surface strokes |
| Accent Primary | `--primary` / `--color-shell-accent` | `#F97316` / `#F59E0B` | Active tabs, GPS/Verify CTAs, flame badge (`ไทฟัน`) |
| Ink Primary | `--color-ink` / `--foreground` | `#F8FAFC` | Headings and primary copy |
| Ink Muted | `--color-ink-muted` / `--muted-foreground` | `#B8C7D6` | Secondary labels and telemetry units |
| Danger | `--color-danger` / `-bg` / `-border` | `#FCA5A5` / `rgba(127,29,29,0.42)` / `rgba(248,113,113,0.45)` | Downwind risk, `DANGEROUS_ADVICE_SIGNAL`, `199`/`1784`/`1669` |
| Caution | `--color-caution` / `-bg` / `-border` | `#FDE68A` / `rgba(120,53,15,0.42)` / `rgba(251,191,36,0.42)` | Calm wind/near pooling, stale link, degraded APIs |
| Monitor | `--color-monitor` / `-bg` / `-border` | `#5EEAD4` / `rgba(19,78,74,0.42)` / `rgba(45,212,191,0.40)` | Upwind monitor, zero hotspot watch, Zero-Echo status |

- **Elevation Rule:** Single elevation (`1px border`, no wide drop-shadows on cards; `shadow-2xl` reserved strictly for the Dialog modal and mobile Bottom Drawer). Card radii `16px` (`rounded-2xl`); `rounded-full` reserved strictly for compact status badges.
- **Bright-Surface Map Exception:** The Leaflet basemap canvas (`PlumeMapCanvas.tsx`, CARTO `rastertiles/voyager`) keeps a crisp light `#F4F2EC` surface and dark-on-light lock toggle (`bg-white/95 text-slate-900`) so Thai road/river details and smoke-plume cones remain 100% legible over the dark page backdrop.

## Typography

- **Font Family:** `Noto Sans Thai` loaded via `next/font/google` (`weights: 400, 500, 600, 700`, `subsets: ['thai', 'latin']`, `display: 'swap'`).
- **Scale & Alignment:** `16px` base prose, `tabular-nums` utility (`font-variant-numeric: tabular-nums`) for bearings, wind speeds (`กม./ชม.`), distances (`กม.`), PM2.5 (`µg/m³`), and emergency numbers (`199`, `1784`, `1669`).
- **No Kickers & No Gradient Text:** Headings stand directly with semantic `Badge` pills beside them rather than eyebrow labels or decorative text gradients.

## Component Architecture (`shadcn/ui` + `Magic UI`)

- **shadcn/ui (`Radix Nova`):** `Tabs`, `Card`, `Badge`, `Button`, `Dialog` (`300ms` cubic-bezier, `z-[2000]` above Leaflet on desktop `>= 640px`), `Drawer` (Vaul bottom sheet, `z-[2000]` on mobile `< 640px`), `Command` (`shouldFilter={false}` for Thai 928-Amphoe + zip search), `Accordion`, `Alert`, `Textarea`, `Skeleton`, `Sonner` (`theme="dark"`).
- **Magic UI (Restrained Emergency Calibration):**
  - `LightRays`: Soft ambient warm rays (`5` beams, `40px` blur, `18s` drift) in the fixed backdrop behind smoked-glass cards.
  - `ScrollProgress`: Hairline top amber-to-crimson scroll indicator.
  - `ProgressiveBlur`: Fixed `64px` bottom viewport edge fade (`pointer-events-none`, `z-30`) so scrolled cards melt softly into the frame.
  - `BorderBeam` + `Ripple`: Active strictly on high-attention states (`DOWNWIND_HIGH_RISK` and `CALM_OR_NEAR_RADIAL_CAUTION`) in `VerdictAndCompass.tsx`.
  - `ShineBorder`: Gentle warm border sweep on calm/monitor/out-of-range states (`VerdictAndCompass.tsx`).
  - `TextAnimate`: Whole-phrase `blurInUp` headline transitions (`by="text"`, `segmentClassName="inline whitespace-normal"` for Thai vowel/tone-mark integrity).
  - `GlareHover`: Subtle warm `#FDE68A` diagonal sheen (`opacity={0.13}`) over telemetry and LINE CTA cards.
  - `NumberTicker`: Smooth numeric readouts for wind speed, distance, hotspot counts, and PM2.5.
  - `MagicCard` + `BlurFade`: Interactive spotlight cards and staggered section reveals across Home, Situation Feed, and LINE Verify tabs.
  - `ShimmerButton`: Primary CTA buttons (`วางข่าว LINE เลย`, `ตรวจข่าวและเช็กทิศลม`).
  - Deliberately omitted: `feTurbulence`/`NoiseTexture`, gradient text, confetti, neon/rainbow effects.

## Signature Component, Iconography & Accessibility

- **Calibrated `112×112px` Smoke-Plume Tactical Compass Dial (`VerdictAndCompass.tsx`):** Dark smoked dial (`#0B1420/95`) with Thai cardinal marks (`น`, `ต.อ`, `ต`, `ต.ต`), rotating plume wedge cone (`±35°` alias / `±45°` amphoe) and arrow pointing strictly to `plumeBearingDeg` (where smoke blows TO), switching to dashed amber concentric rings for `CALM_OR_NEAR_RADIAL_CAUTION`.
- **Icons:** Strictly Lucide SVG icons (`lucide-react`); zero Unicode emoji icons.
- **Touch & Focus:** All interactive targets enforce `min-h-[44px]` to `48px` with `>= 8px` gaps, `2px solid #FBBF24` `:focus-visible` outline, `overscroll-behavior-y: contain`, and `prefers-reduced-motion` overrides.
- **Honest Safety Guardrail:** No state, banner, or fallback copy ever renders "ปลอดภัย" on zero satellite hotspots, calm winds, or failed APIs.
