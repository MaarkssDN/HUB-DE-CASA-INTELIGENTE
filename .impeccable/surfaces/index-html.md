---
version: 2
slug: "index-html"
primary_target: "index.html"
related_targets: ["hub_inteligente.html"]
---

## Scope
index.html (and its byte-identical copy hub_inteligente.html): the whole home panel. Mode: Operate. Primary device: Galaxy A01 Core class phone (~360px CSS, 1GB RAM; owner's "JA01 Core", not confirmed), secondary: wall tablet and desktop browser.

## Job
Turn devices on/off with honest state, reach voice, scenes/automations and music fast. Proof: every device shows confirmed / sent-unconfirmed / unknown / stale distinctly; whole-house actions need a second tap or a confirmation and respect the "Nunca desligar" list.

## Constraints
No new features or integrations, no fake data, no backdrop blur, keep every existing id/handler the JS uses. Fonts come from Google Fonts with `Referrer-Policy: no-referrer` (owner's main-branch decision). No third-party service may receive the hub address (QR is generated locally).

## Direction contract

- **DECISION (12/12/2026):** the owner chose the "Architectural Precision" identity already on `main` (commit 12e288b). The earlier "folhinha de padaria" direction from this PR (cobalt band, Sofia Sans) is retired; its audit and critique files under `.impeccable/audit` and `.impeccable/critique` are kept only as history.
- **OWN-WORLD:** graphite canvas (#0b0d10) with brass (#e5a93b) as brand and cyan (#18c0ce) for focus and live signals; light theme "Daylight Atelier"; high-contrast theme. Plus Jakarta Sans display, DM Sans body, JetBrains Mono numerals. Tokens in `src/design/tokens.css`, rules in `DESIGN.md`.
- **INTERACTION RULES:** see `DESIGN.md` section 6 (unknown and stale device states, two-tap broad scenes, Nunca desligar, spoken-text caption, 44px card targets, local QR).
