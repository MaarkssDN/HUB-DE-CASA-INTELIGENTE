---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["hub_inteligente.html"]
---

# Surface Brief: Hub de Casa Inteligente

- **Target:** `index.html`, `hub_inteligente.html`, `ui/*`
- **Mode:** Operate
- **Audience:** Primary resident/admin (desktop, mobile PWA, fixed home tablet kiosk), family residents (`morador`), and restricted guests (`visitante` / Modo Visita).
- **Job:** Observe and operate real residential devices, lighting, room environments/sensors, measured energy, automations, media, home life, and bridge diagnostics with zero fabricated telemetry.
- **Constraints:** Zero npm dependencies; modular vanilla CSS/JS under `ui/` served by `ponte.js` and relative-path compatible with GitHub Pages; `index.html` and `hub_inteligente.html` kept identical; WCAG 2.2 AA in dark, light, and high-contrast themes; all existing features and API contracts preserved and repaired.

## Direction contract

- **THESIS:** Arquitetura Ulm — Precisão Residencial: a calm, architectural smart-home control surface built on Dieter Rams / Ulm functional honesty where every visual mark reports verified physical reality, refusing dark neon AI-template glassmorphism, decorative glow halos, nested cards, and emoji chrome.
- **OWN-WORLD:** Committed architectural shell with a grounded charcoal-slate navigation rail (`#1b1d1c` light / `#111312` dark) paired with matte bone-plaster (`#f4f2ec`) in light mode and smoked-graphite (`#171918`) in dark mode; tungsten-amber (`#9e5e08` light / `#e8a838` dark) strictly for active lighting and illuminated states, signal-emerald (`#146c43` light / `#3cc48b` dark) for confirmed hardware and live SSE telemetry, terracotta-crimson (`#b42c20` light / `#f06a5a` dark) for faults, and cobalt-slate (`#1b5780` light / `#66b3e3` dark) for climate/automations; `Hanken Grotesk` UI/display workhorse + `JetBrains Mono` strictly for tabular measurements/JSON/code; custom single-weight inline SVG icons; tactile rocker controls with solid (confirmed), hollow (unconfirmed), and dashed (unknown) hardware pips.
- **STORY:** Residents immediately see home identity, real-time bridge/SSE health, active rooms, lighting controls, real sensors, and energy telemetry; they execute room/device switches, lighting, scenes, voice/keyboard commands (`Ctrl+K`), schedules, media, and home-life tools without hunting through mislabeled tabs or guessing whether hardware actually responded.
- **FIRST VIEWPORT:** Fixed desktop architectural left rail (`248px`, collapsing to bottom thumb-zone bar on mobile `≤ 768px`) indexing the 6 clear operational views (`Painel`, `Iluminação & Cômodos`, `Energia`, `Automações`, `Mídia & TV`, `Casa & Sistema`), beside a crisp single-scroll workspace opening with a compact status header (`<h1>` home name, live tabular clock/date, optional real weather, clickable bridge status, voice/theme/settings controls), unified `Ctrl+K` command & quick-search bar, honest residential summary strip (active devices, real sensors, measured energy, active automations), quick scenes with safeguard confirmation for whole-home actions, and the room-filtered tactile device/lighting grid with per-room batch controls.
- **FORM:** Candidate 5 (Dieter Rams / Ulm Residential Architecture Binder, assigned index 5, raised by scale-step discipline from emigre-bitmap-specimen, printed-mark state rigor from rw-centre-rail-reference-setting, night-legible low-glare dark mode from notation-diagram-systems-star-atlas, whole-cell responsive grid rhythm from pop-culture-shelf-character-goods-catalog, and tabular precision / reduced-motion stability from ikeda-datamatics); seed:ded639c5654bb521.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
