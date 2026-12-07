---
name: ทันไฟ (ThanFai · ไทฟัน)
description: Indexed Pocket Emergency Compendium — daylight-legible Thai fire education, past-to-present fire & PM2.5 news, and on-demand wind-plume safety tools.
colors:
  primary: "#C2410C"
  primary-deep: "#9A3412"
  accent-tint: "#FFF7ED"
  paper-ground: "#F7F5F0"
  sheet-white: "#FFFFFF"
  muted-stone: "#EFECE4"
  hairline-border: "#D6D1C4"
  charcoal-ink: "#1C2026"
  charcoal-soft: "#2D3542"
  ink-muted: "#4B5563"
  danger-ink: "#B91C1C"
  danger-solid: "#DC2626"
  danger-bg: "#FEF2F2"
  danger-border: "#FCA5A5"
  caution-ink: "#92400E"
  caution-solid: "#D97706"
  caution-bg: "#FFFBEB"
  caution-border: "#FCD34D"
  monitor-ink: "#115E59"
  monitor-solid: "#0F766E"
  monitor-bg: "#F0FDFA"
  monitor-border: "#99F6E4"
typography:
  display:
    fontFamily: "Noto Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Noto Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Noto Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "0em"
  body:
    fontFamily: "Noto Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.625
    letterSpacing: "0em"
  label:
    fontFamily: "Noto Sans Thai, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "0em"
rounded:
  sm: "0.45rem"
  md: "0.6rem"
  lg: "0.75rem"
  xl: "1.05rem"
  2xl: "1.35rem"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.sheet-white}"
    rounded: "{rounded.lg}"
    padding: "10px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-deep}"
  button-outline:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.charcoal-ink}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
  reading-sheet:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.charcoal-ink}"
    rounded: "{rounded.xl}"
    padding: "24px"
  search-input:
    backgroundColor: "{colors.paper-ground}"
    textColor: "{colors.charcoal-ink}"
    rounded: "{rounded.lg}"
    height: "48px"
    padding: "10px 44px"
  nav-tab-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.sheet-white}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
---

# Design System: ทันไฟ (ThanFai · ไทฟัน)

## Overview

**Creative North Star: "The Indexed Pocket Emergency Compendium"**

ทันไฟ (ThanFai · ไทฟัน) uses a calm, daylight-legible editorial compendium system built for Thai parents and residents reading on mobile browsers, LINE In-App WebView, and desktop screens. Warm unbleached stone paper (`#F7F5F0`) holds crisp white reading sheets (`#FFFFFF`) framed by charcoal ink (`#1C2026`) and 1px structural borders (`#D6D1C4`), anchored by a compact charcoal masthead and a 2-tab navigation rail (`อัคคีภัย` | `ข่าวประจำวัน`) with a top-right grouped tools menu (`เมนู`).

This replaces the previous dark glassmorphism visual direction completely: no backdrop blur decoration, no ambient glow effects, no nested cards, and no visual clutter competing with emergency safety instructions or past-to-present news legibility.

**Key Characteristics:**
- Daylight-first stone paper ground with crisp `1px` sheet borders for instant scanability outdoors and indoors.
- Clear semantic separation between live alerts (`ล่าสุด` in Flame Orange) and historical records (`เหตุการณ์อดีต · พ.ศ. XXXX` in muted stone) to prevent old-news panic.
- On-demand tool overlays (Wind-Plume Compass, NASA FIRMS Hotspot Feed, LINE Rumor Screening) launched from `[ ⋮ เมนู ]` or contextual news actions without losing reading scroll position.

## Colors

The palette pairs neutral stone-paper reading surfaces with high-contrast functional safety hues.

### Primary
- **Accessible Flame Orange** (`#C2410C`): Active navigation tabs, primary action buttons (`เปิดวิดเจ็ตเช็กทิศทางลม`, `เช็กทิศทางลมพื้นที่นี้เทียบกับบ้าน`), and live `[ล่าสุด]` news badges; delivers >= 5.3:1 contrast with white text.
- **Deep Flame** (`#9A3412`): Hover/pressed state for primary actions and foreground ink on soft orange `#FFF7ED` tags.

### Secondary
- **Atmospheric Teal** (`#0F766E` / `#115E59` on `#F0FDFA`): Dust/PM2.5 category pills, safety lesson panels, upwind monitor states, and wind telemetry cues.

### Neutral
- **Warm Stone Ground** (`#F7F5F0`): Root page canvas and recessed inset strips (`ol` steps, search input resting state).
- **Sheet White** (`#FFFFFF`): Reading sheets, news cards, and floating overlays (`DropdownMenu`, `Dialog`, `Drawer`).
- **Muted Stone** (`#EFECE4`): Segmented switcher tracks and historical archive pills.
- **Structural Border** (`#D6D1C4`): Crisp `1px` border defining sheets, table dividers, and form inputs.
- **Charcoal Ink** (`#1C2026`): Masthead bar, primary body copy, headings, and the tactile `112×112px` compass dial housing.
- **Secondary Ink** (`#4B5563`): Metadata, timestamps, and supportive descriptions (`>= 4.5:1` on both `#FFFFFF` and `#F7F5F0`).

### Semantic Risk Signals
- **Danger Signal Red** (`#B91C1C` on `#FEF2F2`, border `#FCA5A5`): Reserved strictly for downwind smoke exposure, toxic-smoke warnings, dangerous LINE advice alerts, and emergency hotlines (`199`, `1784`, `1669`).
- **Caution Amber** (`#92400E` on `#FFFBEB`, border `#FCD34D`): Calm-wind pooling cautions, stale deep-link notices, and historical archive anti-rumor reminders.

**The Reserved Red Rule.** Signal Red (`#B91C1C` / `#DC2626`) never decorates navigation or general cards; it appears only for active danger states, smoke truth warnings, and `tel:` emergency numbers.

## Typography

**Display Font:** `Noto Sans Thai` (with `system-ui, -apple-system, sans-serif` fallback)
**Body Font:** `Noto Sans Thai` (weights `400`, `500`, `600`, `700`, `display: 'swap'`)

**Character:** Single-family Thai/Latin humanist sans-serif optimized for Thai vowel and tone-mark clarity at mobile reading distances, paired with `tabular-nums` for wind bearings, speeds (`กม./ชม.`), PM2.5 (`µg/m³`), Buddhist-era years (`พ.ศ.`), and emergency phone numbers (`199`, `1784`, `1669`).

### Hierarchy
- **Display / Page Title** (`700`, `1.5rem`–`1.875rem` / `24px`–`30px`, `line-height: 1.25`): Main tab headings (`อัคคีภัยคืออะไร`, `ข่าวประจำวัน`).
- **Section Headline** (`700`, `1.25rem`–`1.5rem` / `20px`–`24px`, `line-height: 1.3`): Section headings (`วิธีรับมือหากอยู่ในสถานการณ์`) and modal titles.
- **Card / Article Title** (`700`, `1.125rem` / `18px`, `line-height: 1.35`): News card headlines and comparative ledger titles.
- **Body** (`400`, `1rem` / `16px`, `line-height: 1.625`, `max-width: 68ch`): Guide prose, news summaries, and emergency steps.
- **Label / Metadata** (`600`–`700`, `0.75rem`–`0.875rem` / `12px`–`14px`): Badges, timestamps, sources, and chip filters.

## Layout

Centered single-column editorial reading stream (`max-w-3xl`, `768px`) with `16px` (`px-4`) horizontal gutter on mobile (`360px`+) and `20px`–`24px` (`pt-5 sm:pt-6`) vertical rhythm.

- **Masthead (`#1C2026`):** Brand `ทันไฟ · ไทฟัน` paired with the persistent Home District selector (`ตั้งค่าพื้นที่บ้าน` / `อ.บางพลี`).
- **Sticky Navigation Rail (`top-0 z-40`):** Houses the 2-tab switcher (`อัคคีภัย` | `ข่าวประจำวัน`) on the left and the `[ ⋮ เมนู ]` tools dropdown on the right.
- **Responsive Overlays:** Mobile viewports (`< 640px`) present tools and article details in bottom `Drawer` sheets (`max-h-[90dvh]`); desktop viewports (`>= 640px`) present centered `Dialog` modals (`max-w-2xl`, `max-h-[88dvh]`).

## Elevation & Depth

Surfaces are flat by default (`0` box-shadow) and separated by `1px solid #D6D1C4` borders against the `#F7F5F0` ground. Soft shadows (`shadow-lg` / `shadow-2xl`) appear strictly on floating portal overlays (`DropdownMenu`, `Dialog`, `Drawer`, `Toaster`) so layered menus and modals stand cleanly above scrolled content and Leaflet maps (`z-[1500]`–`z-[2000]`).

**The Single-Elevation Rule.** Never stack drop-shadows onto `1px` bordered page cards or nest cards inside cards; use `divide-y` hairlines or `#F7F5F0` recessed strips inside a sheet instead.

## Shapes

- **Page Reading Sheets & Cards:** `16px` (`rounded-2xl`) with `1px solid #D6D1C4` borders.
- **Inputs, Buttons & Inset Strips:** `12px` (`rounded-xl`) or `8px` (`rounded-lg`) inside segmented tracks.
- **Filter Chips & Status Badges:** `9999px` (`rounded-full`) reserved exclusively for compact tags, category chips, and era indicators.

## Components

### Buttons
- **Shape:** `12px` radius (`rounded-xl`), minimum touch height `44px`–`48px`.
- **Primary:** `#C2410C` background, `#FFFFFF` bold text, `#9A3412` hover state.
- **Outline / Secondary:** `#FFFFFF` or `#F7F5F0` background, `1px solid #D6D1C4`, `#1C2026` ink, `#EFECE4` hover.
- **Focus:** `2px solid #C2410C` outline with `2px` offset (`:focus-visible`).

### Inputs / Search Fields
- **Inline News Search (`DailyNewsPanel.tsx`):** `48px` height, `#F7F5F0` resting fill transitioning to `#FFFFFF` on focus, `1px solid #D6D1C4` (`#C2410C` + soft ring on focus), `inputMode="search"` with `type="text"` and a single explicit `×` clear button.

### Navigation & Tools Menu
- **Tabs (`AppShellClient.tsx`):** 2-item segmented rail (`อัคคีภัย`, `ข่าวประจำวัน`) on `#F7F5F0` track; active tab uses `#C2410C` fill with `#FFFFFF` text.
- **Tools Dropdown (`ToolsMenu.tsx`):** Non-modal (`modal={false}`) `[ ⋮ เมนู ]` button opening grouped tool triggers (`วิดเจ็ตเช็กทิศทางลมรอบบ้าน`, `จุดความร้อนดาวเทียม NASA FIRMS`, `ตรวจข้อความข่าวส่งต่อจาก LINE`, `ตั้งค่า / เปลี่ยนพื้นที่บ้าน`, and direct `tel:199` emergency action).

### Signature Component — `112×112px` Smoke-Plume Tactical Compass Dial (`VerdictAndCompass.tsx`)
- High-contrast charcoal instrument dial (`#1C2026` with `#2D3542` border) embedded inside light semantic verdict sheets, featuring Thai cardinal marks (`น`, `ต.อ`, `ต`, `ต.ต`), spring-animated plume directional cone (`±35°` alias / `±45°` amphoe), and dashed concentric rings for calm-wind pooling states.

## Do's and Don'ts

### Do:
- **Do** enforce `16px` minimum body text, `>= 44px` touch targets, `tabular-nums` on telemetry/years/hotlines, and `>= 4.5:1` contrast across all surfaces.
- **Do** separate live news (`ล่าสุด`) from historical records (`เหตุการณ์อดีต · พ.ศ. XXXX`) with explicit badges and an anti-rumor warning inside archive details.
- **Do** route every static and live news string through `forbiddenGuard.ts` (`FORBIDDEN_ENTITY_REGEX`) so zero company names, personal names, or legal/court references ever reach the UI.

### Don't:
- **Don't** add kickers/eyebrows above headings, thick (`> 1px`) colored left/right card borders, glassmorphism blur cards, or Unicode emoji icons (use Lucide SVGs only).
- **Don't** display "ปลอดภัย" (Safe) on missing NASA FIRMS hotspots, calm winds (`< 5 km/h`), or degraded API responses.
- **Don't** wrap interactive `<Dialog>` / `<Drawer>` components behind conditional early-return `null` before the root primitive; always bind `open={isOpen}` so close cleanup unlocks `body` scroll and pointer events reliably.
