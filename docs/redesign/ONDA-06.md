# Onda 06 — audit e critique finais

Base: `bad037b` (Onda 05). Arquivos alterados: `index.html` e `hub_inteligente.html` (cópia idêntica).
Data: 2026-12-12. Sem navegador no ambiente (Chrome/Chromium indisponível): nada aqui foi visto em
pixel. As verificações de comportamento rodaram em jsdom.

## Como a crítica foi feita

Dois avaliadores isolados, como pede o comando `critique` da Impeccable:

- **Avaliação A (revisão de design pelo código):** 21/40 nas 10 heurísticas, faixa "Aceitável".
  Específico na folhinha e nas linhas de aparelho; genérico no painel de configurações.
  Achados: P0 0, P1 4, P2 30, P3 31.
- **Avaliação B (detector):** 6 achados, todos falsos positivos (detalhe abaixo). A varredura no
  navegador ficou **BLOQUEADA** ("No Chrome, Chromium, Edge, or Brave installation found").
  B achou à parte alguns problemas reais que entraram na lista desta onda.

A nota 21/40 é de **antes** das correções desta onda. Não refiz a avaliação isolada depois delas,
então não há nota "depois" medida.

## O que mudou nesta onda

### Os quatro P1

- **F1, ponte caída mostrava "confirmado".** Quando a ponte parava de responder, as linhas
  continuavam com o último estado e o selo de confirmado. Agora a queda da ponte (erro no
  stream, ticket recusado ou falha ao ler `/api/estado`) marca cada estado como leitura antiga:
  a linha fica tracejada, sem selo de confirmado, com "leitura de HH:MM, ponte sem resposta", e a
  folhinha ganha a nota "ponte sem resposta desde HH:MM". Quando o stream volta, o painel relê o
  estado da ponte.
- **F2, "nenhum aparelho cadastrado" com a ponte configurada.** A lista de aparelhos vem da ponte,
  então antes dela responder o painel dizia que não havia aparelhos. Agora diz "Lendo aparelhos
  da ponte…" ou, se ela não respondeu, "A ponte não respondeu" com o que conferir. A última lista
  lida da ponte fica guardada no aparelho (`hub_aparelhos_ponte`) e aparece enquanto a ponte não
  responde, com estado desconhecido.
- **F3, vias da dica não batiam com as aceitas.** A dica citava `homeassistant`, `tapo` e
  `webhook`; o código só aceitava `home-assistant`, não tinha `tapo` e recusava `webhook`. Agora a
  dica é montada da própria lista `VIAS_CONHECIDAS`, `homeassistant`, `home assistant`, `webhook`
  e `zigbee` são aceitos como apelidos (gravados no nome certo), e Salvar recusa via desconhecida
  apontando o item, em vez de aceitar e falhar só na hora do comando.
- **F4, exceções valiam só para "Desligar tudo" e se perdiam.** O campo agora se chama "Nunca
  desligar", fica guardado no aparelho (`hub_excecoes_desligar`) e vale para Desligar tudo, Boa
  noite, Sair, o comando de voz "desligar tudo" e o timer de dormir (que usa Boa noite). A busca
  ignora acento.

### Ajustes rápidos

- **F5:** o aviso de segundo toque conta só os aparelhos que vão mudar (o que já está confirmado
  no estado pedido fica fora) e diz quantos ficam de fora pelas exceções.
- **F6:** o selo de timer diz "liga em" para timer de ligar (antes dizia sempre "desliga em").
- **F7:** "Filtro do ar ok" afirmava algo que o painel não sabe. Agora diz quantas horas de uso
  este painel contou (só enquanto fica aberto) e que a limpeza é sugerida a cada 500 h; sem
  ar-condicionado cadastrado, diz isso.
- **F8:** Salvar recusa dois aparelhos com o mesmo nome (o nome é a chave do estado).
- **F18:** `--line-strong` do tema escuro foi de `#5b616d` para `#6b717d`: contraste de borda de
  2,68–2,96:1 para 3,40–3,76:1 sobre fundo, superfície e campo (mínimo 3:1 do WCAG 1.4.11).
  Sobre `--surface-2` fica em 3,01:1.
- **F19:** o anel de foco do fechar da folha de configurações era cobalto sobre cobalto no tema
  claro. Agora usa a cor do texto da faixa, como no topo.
- **F20:** "Restaurar backup…" era um `<label>`, fora do alcance do teclado. Virou `<button>` que
  abre o seletor de arquivo.
- **F31:** "Fonte grande" e "Alto contraste" voltam com o `aria-pressed` certo depois de recarregar.
  (Escuta contínua não é guardada, então começa desligada e o botão já diz isso.)
- **F37:** o campo `icone` do JSON não é mais desenhado (podia pôr emoji no lugar do traço). O
  modelo de dispositivo e a dica não sugerem mais emoji. O campo antigo continua aceito e guardado.
- **F39/F40:** "ponte: conectado/desconectado" virou "conectada/desconectada"; Roku "não
  verificado" virou "não verificada".
- **F41:** a dica do Gemini citava um selo "Cérebro da Casa" que não existe; agora aponta o selo de
  "Como o hub ouve", na aba Voz.

### Mudanças de comportamento a declarar

- Salvar a configuração agora recusa via desconhecida e nome repetido. Antes salvava e falhava
  depois. Quem tinha `tapo` no JSON precisa trocar a via (a ponte também não tem `tapo`).
- Boa noite, Sair, o comando de voz e o timer de dormir passam a respeitar a lista "Nunca
  desligar". Lista vazia = comportamento anterior.

## Audit final (0–4)

| Dimensão | Onda 01 | Agora | Motivo |
|---|---|---|---|
| Acessibilidade | 2 | 3 | Alvos de 44px, foco mantido nos redesenhos, `aria-busy`, `aria-invalid`, legenda da fala, contraste de borda corrigido, backup no teclado. Falta: caixas de seleção de 24px sem rótulo, gráfico de energia sem texto alternativo, nenhum teste com leitor de tela. |
| Desempenho | 2 | 3 | Sem blur, relógio, contagens e Spotify param com a aba escondida, um comando por aparelho. Falta: o intervalo de energia roda com a aba escondida; tudo num arquivo de ~4 mil linhas. |
| Temas | 2 | 3 | Tokens nos dois temas, DESIGN.md e `design.json` descrevem o sistema. Falta: alguns rgba e um `#888` fixos, canvas com fonte fixa, botão primário preto sobre preto no alto contraste, tema inicial ignora `prefers-color-scheme`. |
| Responsivo | 2 | 3 | Quebras em 600 e 1000px, barra de atalhos no celular. Falta: as abas transbordam em 360px e a rolagem horizontal de cenas e cômodos esconde a barra. |
| Integridade | 2 | 3 | Cenas com relato honesto, estado antigo marcado quando a ponte cai, validação no salvar, sem dado inventado no filtro do ar. Falta: modo visita ainda aceita comando de voz para a casa toda; remédios sem lista nem exclusão. |

**Total: 15/20** (Onda 01: 10/20). Nota dada pelo código e pelos testes em jsdom, sem conferência
visual.

## Comparação com a crítica da Onda 01

- Onda 01: 20/40 (crítica) e 10/20 (audit).
- Onda 06, antes das correções desta onda: 21/40 pela avaliação isolada A.
- A crítica da Onda 01 tinha 34 achados; os P1 de então (cenas que desligavam a casa num toque,
  falsos sucessos, comando duplo, estado desconhecido tratado como erro, JSON sem local do erro)
  foram fechados nas Ondas 04 e 05. Os 4 P1 novos desta crítica foram fechados aqui.

## Detector (Avaliação B): 6 achados, 0 reais

| Achado | Por que é falso positivo |
|---|---|
| broken-image (linhas 813 e 828) | `#camera-img` e `#qr-visita` não têm `src` no HTML de propósito: ele entra por JS quando a pessoa pede (o QR tem `onerror` desde a Onda 04). |
| cramped-padding (linha 487) | `.folha-rodape` tem padding-top de 12px; o detector estático não o soma. Continua a confirmar na captura visual. |
| flat-type-hierarchy | Os títulos de bloco são rótulos pequenos de propósito (regra do Rótulo no DESIGN.md); a hierarquia grande está no numeral da folhinha e nos cômodos, desenhados por JS e invisíveis ao detector estático. |
| repeating-stripes-gradient | É a hachura do estado "desconhecido", documentada como significado, não enfeite. |
| em-dash-overuse | Os "—" que restam são o marcador de "sem valor" (temperatura, bateria, energia), de propósito; os travessões de prosa saíram na Onda 03. |

## Verificação

| Verificação | Resultado |
|---|---|
| `node --check` no script principal | EXECUTADO, ok |
| `npm run lint` | EXECUTADO, ok |
| `npm test` | EXECUTADO, 48/48 |
| Fumaça jsdom geral, tema escuro e claro | EXECUTADO, sem erros (`evidencias/onda06-smoke.txt`) |
| Fumaça jsdom da Onda 06, tema escuro e claro | EXECUTADO, sem erros (mesmo arquivo) |
| `impeccable detect --json index.html` | EXECUTADO, 6 achados, todos falsos positivos (`evidencias/onda06-detect-depois.json`) |
| `cmp index.html hub_inteligente.html` | EXECUTADO, idênticos |
| Captura visual antes/depois | NÃO EXECUTADO: sem navegador |
| Teste no aparelho real (Galaxy A01 Core?) | NÃO EXECUTADO |
| Leitor de tela | NÃO EXECUTADO |
| Nova crítica isolada depois das correções | NÃO EXECUTADO |

## Pendências (abertas)

- **Decisão do Marcelo:** o QR do modo visita usa `api.qrserver.com`, que recebe o endereço do hub.
- Modo visita ainda aceita comando de voz para a casa toda (F27).
- Abas transbordam em 360px; cenas e cômodos rolam sem barra visível (F9, F10).
- Caixas de seleção de 24px sem rótulo; gráfico de energia sem texto alternativo e sem escala
  para tela densa (F29).
- Botão primário preto sobre preto no alto contraste (F58); tema inicial não segue o sistema (F35).
- Microfone em escuta com brilho amarelo (F36); sem indicador fixo de escuta contínua (F22).
- Voz no atalho da barra abre configurações em vez de ouvir (F13 da crítica A).
- Resultado só falado em alguns fluxos; toast fixo de 4,2 s (F15, F16).
- Configurações não salvas se perdem sem aviso (F21); remédios sem lista nem exclusão (F26).
- Alarmes ficam mudos com a voz desligada (F24); Cheguei/Saí manda o nome da casa (F28).
- Configuração dos aparelhos ainda em JSON (F30); nenhuma ajuda com os comandos de voz (F34).
- Intervalo de energia roda com a aba escondida (F61).
