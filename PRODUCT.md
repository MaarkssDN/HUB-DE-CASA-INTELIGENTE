# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary user (Administrador / Morador principal):** Operates the smart home daily from desktop browsers, mobile PWA (on local Wi-Fi or remotely via Tailscale/Cloudflare Tunnel), and a fixed tablet/kiosk display at home. Wants immediate device and lighting control, real-time room and sensor monitoring, honest energy visibility, reliable schedules/routines, and quick voice or keyboard command execution.
- **Secondary users (Familiares / Moradores):** Use shared home controls (lighting, scenes, rooms, media, shared shopping list and notes) with `morador` permissions, without needing to manage server configuration or backups.
- **Occasional users (Visitantes):** Access a restricted view (`visitante` role or Modo Visita with PIN exit) limited to permitted room/lighting/media controls, without access to system settings or admin tools.

## Product Purpose

**Hub de Casa Inteligente** is a self-hosted smart home control panel and local Node.js bridge (`ponte.js`) that unifies real residential integrations — Home Assistant, MQTT/Zigbee2MQTT, Shelly, Philips Hue, ESPHome, TP-Link Kasa, Tuya Cloud (Positivo/Izy Smart), Roku, eWeLink DIY, IFTTT, generic webhooks, Spotify, Google Home, and optional Gemini AI with local NLP fallback — into a single fast, honest, private interface.

Success means residents can observe and control devices, lighting, room environments, sensors, energy consumption, and automations in real time with complete trust that every displayed state and metric comes from a real reading rather than an invented value.

## Positioning

Unlike commercial smart home dashboards or AI-generated demos that fabricate device states, mock telemetry, or force cloud lock-in, **Hub de Casa Inteligente** enforces strict operational honesty ("sem simulado, sem mock, sem dado inventado") on a zero-dependency Node.js 18+ local bridge where secrets never reach the browser. If an integration is unconfigured or a device does not confirm a state change, the interface states so explicitly.

## Operating Context

- **Local & remote operation:** Runs 24/7 on a home host (Windows PC, Linux mini PC/Raspberry Pi, Docker container, or Android phone via Termux) on port `8099`, accessed via LAN or encrypted tunnel (Tailscale / Cloudflare Tunnel). Also deployable statically via GitHub Pages (`index.html`) pointing to a remote bridge URL with explicit CORS allowlist.
- **Multi-device daily rituals:** Quick glances and one-tap controls on a fixed home tablet/kiosk; one-handed mobile PWA actions while arriving/leaving; deeper configuration, automation scheduling, energy inspection, and system diagnostics on desktop; hands-free voice commands ("Hub...") and keyboard command bar (`Ctrl+K`).
- **Real-time synchronization:** Multiple open panels stay synchronized via single-use ticket Server-Sent Events (`/api/stream`), with role-based bearer token auth (`admin`, `morador`, `visitante`).

## Capabilities and Constraints

- **Core residential control (primary focus):**
  - Smart device dashboard with room filtering, favorites, global search, explicit On/Off and toggle controls, confirmed vs. unconfirmed status, and sleep timers.
  - Lighting control and scene execution (including custom scenes and lighting-focused controls).
  - Room and environment monitoring with real sensor readings (Home Assistant / ESPHome / MQTT / Zigbee2MQTT), presence tracking, and local weather (Open-Meteo when coordinates are configured).
  - Real energy consumption tracking separating measured kWh (`medida`) from user-declared wattage estimates (`estimadaDeclarada`), tariff cost calculation, monthly budget goal, and per-device breakdown.
  - Automations & routines (scheduled time/solar automations CRUD on the bridge, sleep timers, Vacation/Sentinel mode, natural-language AI/local NLP command bar, voice commands).
- **Preserved secondary areas (organized in dedicated views):**
  - Media & TV: Spotify OAuth PKCE player & playlist embed, Roku remote & app launcher, FM radio directory (`radio-browser`), podcasts (`iTunes`/RSS), Amazon Music/YouTube Music/Deezer/Tidal links, sleep ambient sounds, WebAudio EQ, spoken news.
  - Home life & organization: Bridge-synced notes & shopping list, spoken reminders with advance alerts, alarms, calendar iCal, birthdays, medication reminders, guided workout, voice diary, step-by-step recipes, admin file vault (`/api/cofre`), visitor QR & PIN-locked Modo Visita.
  - System & administration: Integration health checks, bridge logs & activity history, backup export/restore, system health & smoke tests, one-tap bridge update, configuration modal, accessibility toggles (large text, high contrast).
- **Technical constraints:**
  - Zero npm runtime dependencies; pure Node.js 18+ backend (`ponte.js`, `server.js`, `src/`, `google-home.js`).
  - Frontend uses vanilla HTML/CSS/JS with zero build-time or npm dependencies, extracting reusable CSS/JS modules into a dedicated folder served by `ponte.js` and compatible with GitHub Pages relative paths, while keeping `index.html` and `hub_inteligente.html` synchronized.
  - No secrets (Gemini, IFTTT, Tuya, HA, MQTT credentials) ever sent to the browser; only the bridge token and Spotify OAuth PKCE tokens live in browser storage.
  - Never substitute real data with fake/mock data in the product (test doubles live strictly in `tests/`).
  - Preserve all existing endpoints, integrations, security headers/CSP, and test suite compatibility (`npm test`, `npm run lint`).

## Brand Commitments

- **Name:** Hub de Casa Inteligente (displays customizable home name from settings, defaulting to "Casa").
- **Voice & tone:** Direct, calm, transparent, Portuguese (pt-BR), technically trustworthy without unnecessary jargon; always distinguishes confirmed readings, unconfirmed sends, estimates, and unavailable states.
- **Existing assets:** `icone.png` (512×512 app icon, also embedded in `ponte.js`), PWA manifest (`/manifest.webmanifest`), service worker (`/sw.js`).

## Evidence on Hand

- Live backend and API implementation: `ponte.js`, `server.js`, `google-home.js`, `src/solar.js`, `src/integracoes/*.js`.
- Incumbent frontend implementation: `index.html` and `hub_inteligente.html` (identical 3,384-line monolithic files).
- Automated test suite: `tests/*.test.js` (48 tests via `node --test`).
- Documentation: `README.md`, `LEIA-ME.md`, `SECURITY.md`, `CHANGELOG.md`, `docs/*.md`.
- **Absences not to fabricate:** No pre-configured real smart devices, no real sensor readings, no real measured energy numbers, no real weather coordinates, and no real Spotify/Roku/HA credentials exist in the repository by default. Every unconfigured state must remain honestly empty/unknown until connected to real hardware or user settings.

## Product Principles

1. **Radical operational honesty:** Never invent states, readings, or confirmations; clearly distinguish measured vs. estimated and confirmed vs. sent.
2. **Primary residential tasks first:** Devices, lighting, room/sensor status, energy, and automations lead the interface; secondary media, life, and admin tools stay organized without cluttering the control surface.
3. **Calm precision under daily use:** Fast scanning, low cognitive load, immediate real-time feedback, and effortless one-tap or keyboard/voice execution across desktop, tablet kiosk, and mobile phone.
4. **Zero-dependency durability:** Self-contained, lightweight, fast-loading vanilla web architecture that runs reliably on modest local hardware (Raspberry Pi, Android Termux, mini PC) and offline PWA shells.
5. **Inclusive, safe control:** WCAG 2.2 AA accessibility, full keyboard and screen-reader operability, clear destructive-action safeguards, and strict role boundaries (`admin`, `morador`, `visitante`).

## Accessibility & Inclusion

- Target standard: **WCAG 2.2 AA** across both light and dark themes (plus working high-contrast and large-text accessibility modes).
- Requirements: ≥ 4.5:1 body text contrast (≥ 3:1 large text and UI components), visible focus indicators, logical heading and landmark hierarchy, full keyboard operability (tabs, modals, popovers, controls), screen-reader live announcements for real-time state changes, ≥ 44×44px comfortable touch targets on mobile/tablet (and ≥ 24×24px minimum everywhere), and intentional `prefers-reduced-motion` alternatives that preserve state feedback.
