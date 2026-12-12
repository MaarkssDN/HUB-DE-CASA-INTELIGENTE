# DESIGN.md — Sistema de Design do Hub de Casa Inteligente

Documento oficial da arquitetura visual, tokens, acessibilidade e padrões de interface aplicados ao **Hub de Casa Inteligente** seguindo o protocolo de 6 ondas do Impeccable (`init` → `audit` → `critique` → `shape` → `layout` → `typeset` → `colorize` → `bolder` → `distill` → `clarify` → `adapt` → `animate` → `delight` → `harden` → `optimize` → `extract` → `polish` → `document`).

---

## 1. Direção Estética e Princípio de Honestidade

- **Conceito**: *Architectural Precision Control Center* — um painel residencial inspirado em controladores físicos de iluminação e áudio (superfícies foscas de alta leitura, bordas hairline de `1px`, acentos funcionais calibrados).
- **Regra inegociável de honestidade**: nenhum dado, estado de dispositivo, leitura de energia ou sensor é inventado ou simulado. Estados sem confirmação real exibem explicitamente `Estado desconhecido`, `sem leitura`, `sem ponte` ou `não confirmado`.
- **Zero-dependency runtime**: todo o frontend permanece em HTML/CSS/JS puro servido diretamente pela ponte Node.js (`ponte.js`), sem bundler externo e compatível com acesso local (`http://127.0.0.1:8099`), acesso remoto e abertura direta (`file://`).

---

## 2. Arquitetura de Tokens (`src/design/tokens.css`)

Os tokens reutilizáveis foram extraídos para `src/design/tokens.css` (servido pela ponte em `GET /design/tokens.css` e incluído no cache do Service Worker `hub-v4`), com fallback inline em `index.html` / `hub_inteligente.html` para funcionamento garantido mesmo offline ou via `file://`.

### 2.1 Paletas de Cor (Dark, Light e Alto Contraste)

| Papel Semântico | Dark (`Architectural Obsidian`) | Light (`Daylight Atelier`) | Alto Contraste (`body.alto-contraste`) |
| --- | --- | --- | --- |
| Canvas (`--bg`) | `#0b0d10` | `#f3f4f6` | `#000000` |
| Superfície (`--surface`) | `#12151b` | `#ffffff` | `#0a0a0a` |
| Elevada (`--surface-2`) | `#181c24` | `#f7f8fa` | `#141414` |
| Texto primário (`--text`) | `#f3f5f8` (contraste > 15:1) | `#101520` (contraste > 16:1) | `#ffffff` (21:1) |
| Texto secundário (`--text-secondary`) | `#c2cad8` (contraste > 10:1) | `#344054` (contraste > 9:1) | `#ffffff` (21:1) |
| Texto auxiliar (`--muted`) | `#8a95a8` (contraste > 6:1) | `#526075` (contraste > 5.8:1) | `#e2e8f0` (contraste > 16:1) |
| Acento primário (`--brand`) | `#e5a93b` (Tungsten Brass) | `#9c6a09` | `#ffd147` |
| Acento técnico (`--cyan`) | `#18c0ce` (Precision Teal) | `#0b7485` | `#4ef2ff` |
| Sucesso (`--ok`) | `#26cc90` | `#0e7a54` | `#5effc2` |
| Alerta/Perigo (`--pulse`) | `#f2546a` | `#c41e3a` | `#ff7b8d` |

### 2.2 Tipografia

- **Display / Títulos / Relógio**: `Plus Jakarta Sans` (pesos `500`, `600`, `700`) com `letter-spacing: -0.03em` e `font-variant-numeric: tabular-nums`.
- **Interface / Corpo**: `DM Sans` (pesos `400`, `500`, `600`, `700`), leitura confortável em telas de parede, desktop e mobile.
- **Dados Técnicos / Timers / Logs / JSON**: `JetBrains Mono` (`400`, `500`, `600`), sempre com dígitos tabulares para evitar salto de layout em contadores e leituras de kWh.

### 2.3 Disciplina Visual (Anti-Poluição)

1. **Zero-pill status (`.meta-status`)**: selos de status da ponte, Roku, Spotify, Rádio, IA, Energia e Presença usam indicador de ponto `6px` + texto tipográfico limpo (sem cápsulas redundantes empilhadas).
2. **Elevação única**: cartões de dispositivo e painéis evitam sombras pesadas ou `backdrop-filter` excessivo, confiando em contraste de superfície e bordas de `1px`.
3. **Cartão de dispositivo acionável**:
   - Estado inativo: superfície neutra `#12151b` (`#ffffff` no modo claro) com botão explícito `Ligar` e `Desligar` (indispensável quando o estado real é desconhecido).
   - Estado ligado (`device.on`): superfície preenchida com cor semântica (`c-brand`, `c-cyan`, `c-iris`, `c-pulse`, `c-ok`) e texto de contraste garantido (`#11120c`, `#03171a`, `#ffffff`).
4. **Disclosure progressivo**: controles secundários de voz, manutenção, vida diária e diagnóstico ficam organizados em `<details class="disclosure">` com bordas limpas, mantendo o foco imediato no relógio, barra de comando, cenas, faixa de resumo operacional e grade de dispositivos.

---

## 3. Layout, Responsividade e Hierarquia

- **Masthead**: saudação personalizada + relógio principal (`clamp(2.5rem, 6.5vw, 4.25rem)`) + data à esquerda; widget de clima (quando lat/lon válidos), bateria (quando suportado), status da ponte SSE e ações rápidas (microfone, tema, tela cheia, configurações) à direita.
- **Command Ribbon**: barra de comando natural (`Ctrl+K`) + faixa rolável de cenas rápidas.
- **Faixa de Resumo Operacional (`.summary-strip`)**: 4 células objetivas (`Dispositivos`, `Energia hoje`, `Sensores`, `Presença`) que exibem exclusivamente dados reais da ponte ou indicadores honestos (`0 configurados`, `sem leitura`, `sem ponte`).
- **Workspace 2 Colunas (`.grid`)**:
  - Coluna esquerda (`minmax(0, 1.55fr)`): busca rápida (`/`), filtro por cômodo e favoritos, e grade responsiva de dispositivos (`repeat(auto-fill, minmax(210px, 1fr))`).
  - Coluna direita (`minmax(340px, 1fr)`): painel consolidado com 5 abas (`Mídia`, `TV`, `Automações`, `Sistema`, `Notas`) com navegação completa por teclado (`ArrowLeft`, `ArrowRight`, `Home`, `End`).
- **Breakpoints**:
  - `<= 1040px`: empilhamento vertical limpo das duas colunas.
  - `<= 640px`: faixa de resumo em 2x2, espaçamento reduzido e alvos táteis `>= 40px`.
  - `<= 400px`: botões de barra superior e grade de 1 coluna sem overflow horizontal.

---

## 4. Acessibilidade (WCAG 2.2 AA) e Interação

- **Skip link** (`Pular para o conteúdo principal`) e região `aria-live="polite"` dedicada (`#sr-announcer`) para leitores de tela.
- **Diálogo acessível (`#hub-dialog`)**: substitui 100% das chamadas nativas `confirm()` e `prompt()` por um modal com `role="dialog"`, `aria-modal="true"`, trap de foco (`Tab`/`Shift+Tab`), fechamento por `Escape` e restauração automática do foco anterior.
- **Foco visível**: `:focus-visible` com contorno nítido de `2px solid var(--cyan)` e `outline-offset: 2px`.
- **Acessibilidade em tempo real**:
  - Botão **Letra maior** (`#btn-fonte-grande`) com `aria-pressed` sincronizado.
  - Botão **Alto contraste** (`#btn-contraste`) sobrescrevendo todos os tokens da nova arquitetura (`body.alto-contraste`) e redesenhando o canvas de energia.
  - **Modo visita** (`#btn-modo-visita`) corrigido para ocultar `.tab[data-pane="system"]` e `#pane-system` de forma consistente, sem sobrescrever `onclick`.
- **Movimento reduzido**: `@media (prefers-reduced-motion: reduce)` desativa animações e transições de entrada/pulso.

---

## 5. Segurança e Robustez no Frontend

- **Sem `Function(...)` nem `eval(...)`**: a calculadora por voz usa o parser aritmético recursivo `avaliarAritmetica(expr)`, totalmente compatível com CSP estrita (sem `unsafe-eval`).
- **Validação de URLs dinâmicas**: snapshots de câmera (`#camera-url`) e URLs iCal (`#agenda-ics`) passam por `urlHttpSegura()` aceitando exclusivamente `http:` e `https:`.
- **Alinhamento de contrato com a ponte**:
  - `marcarPresenca` envia `{ pessoa, emCasa }` conforme esperado por `ponte.js`.
  - `window.__sensores` sincronizado em `carregarEstadoRemoto()` e `#btn-toggle-ferias` para o briefing falado.
- **Canvas de energia HiDPI**: `desenharGraficoEnergia()` adapta-se ao `devicePixelRatio` e às cores do tema ativo.
