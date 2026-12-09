# DESIGN.md: bassnyamendutmendut v5.7

## Design Read
Reading this as: multi-lane zero-proxy audio streaming and telemetry web app for audiophiles and self-hosted BitChord operators, in a Stitch v5.7 precision-instrument visual language, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

## Three Dials
- **ENERGY: 2 (Balanced)** - Clear hierarchy between live catalog playback, system health telemetry, and admin controls without loud marketing ornament.
- **RHYTHM: 2 (Varied with structure)** - Distinct compositions across the catalog search/player panel, KPI strip, 3-lane status cards, interactive SVG pipeline diagram, and probe tables.
- **MOTION: 1 (Calm)** - Fast 120ms to 200ms state transitions and purposeful live pipeline flow indicators only, fully disabled under `prefers-reduced-motion: reduce`.

## Decision Rationales (R-31)
- **Color Palette (R-01, R-29):** Neutral slate canvas (`--surface` `#f4f6fa` in Light Mode, `#10131a` in Night Mode) paired with three semantic lane colors: `--primary` (`#0052b4` / `#adc6ff`) for Tidal and primary transport actions, `--tertiary` (`#9a4800` / `#ffb786`) for NetEase Non-VIP, and `--success` (`#046c4e` / `#34d399`) for Internet Archive and operational health.
- **Deliberate Accent:** `--primary` is reserved for primary action buttons (`Cari Lagu`, `Putar Sekarang`, Play/Pause transport), active seek/volume track fill, and `:focus-visible` outlines.
- **Typography (R-06):** `Red Hat Text` (`--font-display`) gives headings geometric precision; `Instrument Sans` (`--font-sans`) keeps dense labels and track metadata crisp; `Source Code Pro` (`--font-mono`, `tabular-nums`) prevents horizontal jitter on live playback timers, durations, bitrates, and latency readouts.
- **Glassmorphism & Shadow Elevation (R-10, R-12):** `backdrop-blur` and `shadow-lg` are restricted strictly to the fixed `AudioPlayerBar` and its anchored Queue Popover (maximum 2 elements) to mark floating z-elevation above scrolling page content; all page cards sit flat with `border-outline-variant`.
- **Border Radius Hierarchy (R-11):** `4px` (`rounded-sm`) for technical codec/source tags, `8px` (`rounded-md`) for inputs, buttons, and track rows, `12px` (`rounded-lg`) for section panels, and `9999px` (`rounded-full`) exclusively for the circular Play/Pause transport button, range slider thumbs, and live status chips.
- **Icons (R-04):** Custom inline geometric SVG icons (`strokeWidth` 1.5 to 1.75, zero emoji) map directly to audio transport, queue management, volume, and telemetry functions, always paired with visible text or `aria-label` and `aria-hidden="true"`.
- **Responsive Reflow & Accessibility (R-03, R-25, R-32, R-39):** Both Light Mode and Night Mode maintain WCAG AA contrast (>= 4.5:1 normal text, >= 3:1 large text and interactive boundaries), `>= 44x44px` mobile tap targets, logical Tab order with Escape-closable queue drawer, and bottom safe padding so the fixed audio bar never covers page content.
