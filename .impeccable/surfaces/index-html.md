---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["hub_inteligente.html"]
---

## Scope
index.html (and its byte-identical copy hub_inteligente.html): the whole home panel. Mode: Operate. Primary device: Galaxy A01 Core class phone (~360px CSS, 1GB RAM), secondary: tablet/desktop browser.

## Job
Turn devices on/off with honest state, reach voice, scenes/automations and music fast. Proof: every device shows confirmed / sent-unconfirmed / unknown distinctly; whole-house actions confirm before acting.

## Constraints
No new features or integrations, no fake data, no CDN fonts (self-hosted Sofia Sans under assets/fonts), no backdrop blur, keep every existing id/handler the JS uses.

## Direction contract

- **THESIS:** The panel is a folhinha de padaria: the top sheet answers "what is on in the house right now" with one huge condensed numeral, the way the wall calendar answers "what day is it". It refuses the category default of a dark glass dashboard with a giant clock and neon accent tiles.
- **OWN-WORLD:** Cool newsprint white (#f3f4f2) and ink (#16181d) in light; night ink ground (#121419) with paper-white type in dark. A saturated cobalt sponsor band (#1d3fbf) carries the header like the printed advertiser strip; Sunday red (#c8242f) is reserved for alerts and destructive actions; lamp yellow (#f5c518, dark text) means "ligado". Sofia Sans for UI text, Sofia Sans Extra Condensed for numerals and room headings. Rules are thin printed lines, corners nearly square (4px), no blur, no glow, stroke SVG icons only.
- **STORY:** Marcelo picks up the phone, reads the sheet (how many devices are on, which ones are unconfirmed, the next reminder), taps a device row or speaks, and sees the row change from sent to confirmed.
- **FIRST VIEWPORT:** At 360px: the cobalt band (greeting, connection stamp, theme/config/mic buttons) on top; under it the sheet: numeral of devices on at 96px condensed, label "ligados agora", small print line with date, time, weather and next reminder; then the voice/command bar full width; then the first room section with device rows. Primary action = the mic button in the band plus the device switches.
- **FORM:** Folhinha de padaria (tear-off bakery wall calendar), position 5 of the ranked list, seed:edbec2d6419f957c (degraded roll, no challengers).
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
