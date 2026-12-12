Method: dual-agent (A: a49a126cf62c69cdf · B: a59cef0e0d8d00f20)

# Critique — index.html (Onda 01, antes do redesign)

## Design Health Score

| # | Heurística | Nota | Ponto principal |
|---|---|---|---|
| 1 | Visibilidade do status | 2 | Sucesso silencioso, foco perdido ao redesenhar; F4, F5, F9 → 3 |
| 2 | Mundo real | 2 | "ponte", "via", "NLP local", JSON cru; F8, F20 → 3 |
| 3 | Controle e liberdade | 2 | Cenas que desligam a casa num toque, sem desfazer; F1, F6 → 3 |
| 4 | Consistência | 2 | Cor como identidade, homônimos "Sair"/"Saí"; F12, F14 → 3 |
| 5 | Prevenção de erros | 2 | Guarda de estado desconhecido boa, cenas sem guarda; F1, F11 → 3 |
| 6 | Reconhecimento | 2 | Comandos de voz invisíveis, botões só de ícone; F22, F23 → 3 |
| 7 | Flexibilidade | 3 | Ctrl+K, voz, busca, favoritos; falta cena própria; F24 → 4 |
| 8 | Estética e minimalismo | 1 | Aba Música com ~55 controles; F7, F18, F19 → 2 |
| 9 | Recuperação de erros | 2 | Falsos sucessos, toasts de 4,2 s; F2, F3, F15 → 3 |
| 10 | Ajuda | 2 | Dicas verbosas, sem lista do que o assistente entende; F22, F25 → 3 |
| **Total** | | **20/40** | **Aceitável** |

## Veredito de especificidade

- **Avaliação de design:** o visual é intercambiável. Fundo escuro com manchas roxo/ciano/dourado, vidro com blur em todo cartão, relógio gigante como herói, selo "✨ IA" em gradiente e emoji como sistema de ícones: a mesma casca serviria a um painel de cripto. O que é autoral é a camada de verdade (confirmado, enviado sem confirmação, desconhecido), mas ela só existe no texto; um cartão "não confirmado" tem o mesmo visual de um confirmado.
- **Scan determinístico:** 4 avisos + 1 advisory em `index.html` (saída idêntica em `hub_inteligente.html`). Verdadeiros: contraste de `.dpad .ok` (3,41:1) e o glow ciano de `.ai-bar:focus-within`. Falso positivo: `#camera-img` (começa oculta e tem `onerror`). `#qr-visita` é falso positivo no carregamento, mas sem `onerror`. O advisory de 18 travessões é inflado: ~10 são o placeholder "—" de "sem dado". O scan não viu `.device.on.c-pulse` (gerado por JS), que tem o mesmo problema de contraste.
- **Overlays visuais:** nenhum overlay confiável. Sinal de fallback: `shot needs Chrome or Chromium and found none` (sem navegador no ambiente).

## Impressão geral

Um produto com um princípio raro e bom ("nunca finge sucesso") vestido com o template genérico de painel de IA. A maior oportunidade é fazer do estado da casa (o que está ligado, confirmado ou não) o eixo visual, e tirar peso de um celular de entrada.

## O que funciona

1. Modelo de estado honesto ponta a ponta: `rotuloEstado`, guarda para estado desconhecido, NLP local que nunca transforma "desligar" em "ligar".
2. Base de acessibilidade correta: abas com roving tabindex, modal com trap de foco e Esc, aria-pressed, aria-live, reduced-motion.
3. Automações com escrita otimista e rollback; `confirm` em ações destrutivas de dados.

## Prioridades

- **[F1 · P1] Cenas destrutivas a um toque.** "Boa noite", "Sair" e "Tudo ligado" comandam a casa inteira sem confirmação nem desfazer, no topo da tela. **Correção:** confirmação com contagem, toast com desfazer, busca só foca a cena. **Comando:** harden.
- **[F2/F3 · P1] Falsos sucessos.** "Desligar tudo" conta 0 falhas sempre; "Bom dia" diz "aplicada" sem alvo. Isso fere o princípio central do produto. **Correção:** usar `comandarVarios` e relatar vazio como vazio. **Comando:** harden, clarify.
- **[F4/F5 · P1] Estado sem forma e foco perdido.** Grade recriada a cada evento; confirmado, não confirmado e desconhecido têm o mesmo visual. **Correção:** atualizar o cartão no lugar e criar três tratamentos visuais. **Comando:** layout, colorize, harden.
- **[F7 · P1] Arquitetura da informação.** Música contém alarmes, energia, câmera, irrigação; Notas contém backup e acessibilidade. **Correção:** reorganizar por tarefa. **Comando:** distill, layout.
- **[F19 · P2] Peso visual no aparelho errado.** Blur em todas as camadas num celular de 1 GB que também roda a ponte. **Correção:** superfícies sólidas. **Comando:** optimize.

## Personas

- **Marcelo no celular-hub (5,3", uma mão):** cenas destrutivas no topo, fora do polegar; relógio empurra a grade ~500 px; ★ e ⏱️ de 30 px colados; toast de erro some em 4,2 s.
- **Alex (avançado):** sem cena própria, sem atalho para alternar o cartão focado, foco perdido a cada comando.
- **Sam (leitor de tela e teclado):** liga a luz e não ouve confirmação; alto contraste piora o contraste; fonte grande não age no texto principal; gráfico de energia mudo.

## Observações menores

Hover que gruda no toque; glow decorativo no foco da barra; QR gerado em serviço externo; popover de timer com `role="menu"` sem itens; nome "Marcelo" fixo no código; "Sleep Timers" em inglês.

## Perguntas

1. Se o diferencial é "enviado ≠ confirmado ≠ desconhecido", por que esses estados não são o eixo visual, em vez do relógio?
2. Quem decide o que "Boa noite" desliga: o código ou o morador?
3. A aba que abre por padrão é Música; é mesmo a tarefa número 1 de quem pega o celular-hub?

## Todos os achados (34)

| ID | P | H | Onde | O quê | Correção |
|---|---|---|---|---|---|
| F1 | P1 | 3/5 | cenas l.1347–1373 | Cenas globais sem confirmação nem desfazer | Confirmar com contagem, desfazer, busca só foca |
| F2 | P1 | 9 | Desligar tudo l.2592 | Relata sucesso mesmo com falhas | `comandarVarios` + `relatarCena` |
| F3 | P1 | 1/9 | relatarCena l.1320 | Cena sem alvo vira sucesso verde | Estado vazio próprio |
| F4 | P1 | 1 | desenharDispositivos l.953 | Grade recriada, foco perdido, nada anunciado | Atualizar no lugar + `role=status` |
| F5 | P1 | 1 | `.device.on` l.97 | Confirmado e não confirmado iguais | Três tratamentos visuais |
| F6 | P1 | 3 | modo visita l.234, 2763 | Seletor errado, handler duplicado, visita alcança backup | Corrigir seletor, allowlist, um handler |
| F7 | P1 | 8/6 | panes l.297–630 | Conteúdo fora do lugar das abas | Reorganizar por tarefa |
| F8 | P1 | 2/5 | config l.679 | Cadastro só por JSON cru, erro sem posição | Mostrar erro com posição; validar via |
| F9 | P1 | 1 | modos/presença | Feedback só por voz | `informar()` com toast + voz |
| F10 | P1 | a11y | alto contraste l.233 | Tokens inexistentes, ~2:1 no claro | Redefinir tokens reais, sólidos |
| F11 | P2 | 5 | alternar l.1027 | Duplo comando possível, sem aria-busy | `disabled` + `aria-busy` |
| F12 | P2 | 4 | `.device.on.c-*` | Vermelho/verde = ligado colide com erro/sucesso | Estado único; cor do aparelho só acento |
| F13 | P2 | 3 | estado null l.1003 | Toque natural vira toast de erro | Oferecer Ligar/Desligar sem tom de erro |
| F14 | P2 | 4 | vários | Modo cinema duplicado, "Sair"/"Saí", energia em 3 lugares | Um lugar por função, nomes claros |
| F15 | P2 | 1/9 | toasts l.755 | Erros somem em 4,2 s; pílula ilegível | Erro fica até fechar; resumo |
| F16 | P2 | 4 | Notas l.567 | Título longe da lista; lembretes só locais | Agrupar; rotular "só neste aparelho" |
| F17 | P2 | 2 | presença l.2202 | Usa nome da casa e "Marcelo" fixo | `CFG.pessoa` |
| F18 | P2 | 8 | header l.39 | Relógio 5.5rem domina o celular | Relógio compacto; resumo da casa no topo |
| F19 | P2 | 8 | blur l.45–104 | Blur em todas as camadas | Superfícies sólidas |
| F20 | P2 | 2 | cartão/pílula | Jargão "via", "ponte", "NLP", "Sleep Timers" | Português claro |
| F21 | P2 | a11y | `.device.on.c-pulse`, `.dpad .ok` | Branco sobre #fb475e 3,4:1 | Texto escuro ou fundo mais escuro |
| F22 | P2 | 6/10 | ai-bar | Comandos de voz não descobríveis | Exemplos ao focar a barra vazia |
| F23 | P2 | 6 | header l.259 | Botões só de ícone; ◐ com dois sentidos | Rótulos ou menu; ícones distintos |
| F24 | P2 | 7 | CENAS l.1334 | Cenas fixas no código | (fora do escopo de UI; registrar) |
| F25 | P2 | 10 | canvas l.418 | Gráfico sem `role=img` e sem texto | Alternativa textual |
| F26 | P2 | a11y | `.tool-btn` etc. | Alvos de 28–31 px | Mínimo 44 px |
| F27 | P2 | a11y | `body` l.33 | Fonte grande não age no corpo | `font-size:1rem` |
| F28 | P3 | a11y | timer l.1055 | `role=menu` sem itens; Esc não devolve foco | Botões simples; devolver foco |
| F29 | P3 | — | hover l.53, 80 | Hover gruda no toque | `@media (hover:hover)` |
| F30 | P3 | — | fontes l.11, QR l.2759 | Fonte e QR dependem da internet | System stack; QR sem terceiro |
| F31 | P3 | 4 | férias l.3112 | Estilo inline `#fff` sobre iris | Classe |
| F32 | P3 | 8 | ícones | Emoji como sistema de ícones | Ícones SVG de traço único |
| D1 | P2 | — | `.ai-bar:focus-within` l.60 | Glow ciano decorativo (detector) | Remover o glow |
| D2 | P3 | — | `#qr-visita` l.602 | Sem `onerror` (detector, parcial) | Esconder em erro |
