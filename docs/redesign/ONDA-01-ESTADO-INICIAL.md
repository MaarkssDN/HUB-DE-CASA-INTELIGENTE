# Redesign Impeccable — Onda 01: estado inicial (antes de qualquer mudança)

Registro feito em 2026-12-12, antes de modificar qualquer arquivo do painel.
Missão: `09-HUB-DE-CASA-INTELIGENTE-Impeccable.txt`.

## Limitações declaradas antes de começar

| Item | Situação | Efeito |
|---|---|---|
| Skill Impeccable | **NÃO INSTALADA** neste ambiente (não há `.claude/skills/impeccable` no repo nem no usuário). Fonte oficial identificada: repositório `pbakaus/impeccable` (site impeccable.style). | Comandos `init`, `audit`, `critique` e os das ondas 02–06 **NÃO EXECUTADOS** pela skill. Instalação aguarda o ok do dono do repo. |
| Navegador para evidência visual | **BLOQUEADO**: o ambiente desliga o download de navegadores do Playwright (`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, host de download apontado para `127.0.0.1:1`) e não há Chromium instalado. | Capturas "antes" **NÃO REALIZADAS**. Script de captura pronto (5 combinações: tema escuro/claro × desktop 1440 / celular 390, com e sem token). |

## Estado Git

- Branch: `claude/project-thread-7jk2cs`, idêntico a `main` em `dff23a8` (Merge PR #9).
- Árvore de trabalho limpa; nenhuma alteração local preexistente.

## Comandos disponíveis e resultado no estado inicial

| Comando | Existe? | Resultado |
|---|---|---|
| `npm run lint` (`node --check` em todos os JS) | sim | **TESTADO**: exit 0 |
| `npm test` (`node --test tests/*.test.js`) | sim | **TESTADO**: 47/47 passaram, 0 falhas (Node 22.23.5) |
| typecheck | não existe (JS puro, sem TypeScript) | NÃO APLICÁVEL |
| build | não existe (HTML único servido pela ponte, sem bundler) | NÃO APLICÁVEL |
| testes de UI/E2E/visuais | não existem | NÃO APLICÁVEL |
| `node server.js` | sim | **TESTADO** numa cópia em pasta temporária (porta 8199, casa vazia): `/` responde 200 e `/api/saude` responde `{"ok":true}` |

CI (`.github/workflows/ci.yml`): Node 18/20/22, `node --check` em todo JS + `node --test`.

## Arquitetura da interface

- **Um único arquivo de painel**: `index.html` (3.384 linhas, ~175 KB, CSS + JS inline). `hub_inteligente.html` é cópia byte a byte idêntica (o README documenta isso) — qualquer mudança visual precisa manter os dois iguais.
- Servido por `ponte.js` (Node puro, zero dependências). Também serve `/manifest.webmanifest`, `/sw.js` (PWA offline) e `/icone.png`.
- Sem framework, sem bundler, sem dependências npm.

### Rotas do servidor (ponte.js)

`/`, `/index.html`, `/hub_inteligente.html`, `/icone.png`, `/manifest.webmanifest`, `/sw.js`, `/device`, `/google/*` e a API: `assistente, atualizar, automacoes, backup, backup/restaurar, cena, cofre, comando, config/salvar, descobrir, device, dispositivo/info, energia, energia/leitura, estado, historico, ifttt, integracoes, logs, metricas, modo-ferias, notas, openapi.json, presenca, recarregar, roku, saude, sincronizar, sistema, smoke, stream, stream/ticket, timer, timers, webhook/*, webhook/campainha`.

### Estrutura do painel (não há rotas no front; é uma tela só)

1. **Topo**: saudação, relógio grande, data; pílula de conexão com a ponte (SSE), bateria, clima, botões tema ◐, tela cheia, configurações ⚙️ e microfone 🎙️.
2. **Barra de IA** (`role=search`, Ctrl+K): comando em linguagem natural (Gemini opcional, NLP local de reserva).
3. **Cenas** (`nav#scenes`).
4. **Dispositivos**: busca global, filtro por cômodo (`role=toolbar`), grade de dispositivos (`section#devices`), favoritos.
5. **Lateral com abas** (`role=tablist`): 🎵 Música (Spotify, Amazon Music, rádio FM, podcasts), 📺 TV (Roku), 🧠 IA & Rotinas (voz, cérebro da casa, automações, timers, alarmes), 🩺 Sistema (integrações e saúde, auditoria/logs, energia), 📝 Notas (lembretes, compras, vida: agenda, remédios, treino, cofre, QR e modo visita, acessibilidade).
6. **Modal de configurações** e **toasts** (`aria-live="polite"`).

Funções de desenho principais: `desenharComodos`, `desenharDispositivos`, `desenharTimers`, `desenharAutomacoes`, `desenharCenas`, `desenharRoku`, `desenharLembretes`, `desenharGraficoEnergia`, `desenharAlarmes`.

## Identidade visual atual

- Tema escuro padrão (`--bg #0a0b10`), tema claro via `html[data-theme="light"]`, alternado por botão e salvo em `localStorage.hub_cfg.tema`.
- Tokens: `--bg, --surface, --surface-2, --line, --brand (#e0ad38 / #a87b12), --iris (#8a43f2 / #6d28d9), --cyan (#00c0d8 / #00798c), --pulse, --ok, --text, --muted, --input, --radius 24px, --radius-sm 14px`.
- Fonte Outfit carregada do Google Fonts (requisição externa); fundo com 3 gradientes radiais; superfícies em vidro (`backdrop-filter`); ícones são emoji (87 ocorrências); 105 atributos `style=""` inline.
- `prefers-reduced-motion` respeitado de forma global (desliga animações e transições).
- Uma única media query de layout (`max-width:900px`).

## Princípio do produto a preservar

"Sem simulado, sem mock, sem dado inventado": estado desconhecido aparece como desconhecido, casa vazia aparece vazia com o passo de configuração. O redesign não pode introduzir dado ilustrativo.

## Achados preexistentes (verificados no código, ainda não corrigidos)

1. **Modo visita não esconde a aba Sistema**: a regra é `.tab[data-tab="sistema"]`, mas as abas usam `data-pane="system"`. O seletor não casa com nada.
2. **Modo visita: sair dispara o fluxo de entrar de novo**: o botão recebe `addEventListener` (entrar) e depois `onclick` (sair); ao clicar para sair, os dois rodam, e o primeiro pede um PIN novo.
3. **Alto contraste parcialmente inerte**: redefine `--card` e `--border`, que não existem; os tokens reais são `--surface`, `--surface-2` e `--line`.
4. **Fonte grande parcialmente inerte**: muda `font-size` do `<html>` para 20px, mas `body` fixa `font-size:16px`, então o texto que herda do body não cresce.
5. **Contraste abaixo de AA no tema claro**: `legend` usa `--brand #a87b12` sobre `#eef1f6` = 3,37:1 (texto pequeno precisa de 4,5:1). No escuro, o ícone do microfone em `--iris` sobre o fundo dá 3,90:1 (passa só para elemento não textual de 3:1).
6. **Fonte externa** (Google Fonts) num painel que se diz local/offline: a PWA offline cai na fonte do sistema.

Contrastes medidos (fórmula WCAG): escuro muted 7,77; cyan 8,92; brand 9,55; pulse 5,77; claro muted 6,61; cyan 4,51; iris 6,28; ok 4,72; pulse 4,43 (abaixo de 4,5 para texto pequeno); branco sobre iris 5,04.
