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

- **THESIS** A planta da casa em perspectiva acompanha o relógio e a saudação. O desenho é decorativo e não indica o estado dos aparelhos.
- **OWN-WORLD** Grafite no escuro e creme no claro, com cores neon e emojis nos controles. Hanken Grotesk nos controles e JetBrains Mono nos dados técnicos. Ícones lineares e indicação textual de estado.
- **STORY** O morador consulta a conexão e aciona a casa pela busca, voz, cenas ou controles individuais. Configuração e cadastro levam ao campo solicitado. A navegação restringe destinos segundo o perfil.
- **FIRST VIEWPORT** Navegação lateral ou inferior, busca, controles de voz e tema, resumo ilustrado, avisos de conexão, cenas e dispositivos. Áreas específicas priorizam o conteúdo selecionado.
- **FORM** Direção 3, desenho arquitetônico, com paleta definida pelo usuário para cada tema.
