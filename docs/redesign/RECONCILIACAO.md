# Reconciliação do PR #10 com o main (12/12/2026)

Decisão do Marcelo (12/12/2026, 19:27 UTC):

- Identidade visual: prevalece o **Architectural Precision** que está no main (latão e ciano).
- Conflito: reconciliar o PR preservando acessibilidade, confirmação de comandos, tratamento de falhas, estados dos aparelhos e "Nunca desligar".
- QR Code: trocar o serviço externo por geração local.

## Como foi feito

O main (commit `12e288b`) foi juntado no branch `claude/project-thread-7jk2cs` por merge, sem rebase nem push forçado. O `index.html` do main virou a base, e as melhorias do PR foram levadas para dentro dele, uma a uma. Cores, fontes, layout, faixa de resumo, `#hub-dialog` e `#sr-announcer` do main ficaram como estavam.

### O que entrou do PR

| Frente | O que muda para o morador |
|---|---|
| Estados dos aparelhos | Sem leitura, o cartão fica tracejado e diz "Estado desconhecido". Tocar nele não chuta ligar ou desligar: avisa e leva o foco aos botões Ligar/Desligar. |
| Falhas da ponte | Se a ponte para de responder, o selo diz "desconectada", o resumo diz "ponte sem resposta desde HH:MM" e cada cartão mostra a última leitura como antiga. A lista de aparelhos da ponte fica guardada no aparelho, para não sumir quando ela cai. Ao voltar, tudo é relido. |
| Confirmação de comandos | Boa noite, Sair e Tudo ligado pedem um segundo toque em até 4 s e dizem quantos aparelhos mudam e quantos ficam de fora. Perder o foco desarma. Desligar tudo pede confirmação no diálogo do hub, mostrando as exceções. Um cartão em comando fica ocupado e ignora toques repetidos. |
| Nunca desligar | A lista (ex.: geladeira, roteador) vale para Desligar tudo, Boa noite, Sair e toda ação de desligar em massa. |
| Resultado honesto | Cenas relatam confirmados, enviados sem confirmação e falhas; "nenhum aparelho para comandar" quando for o caso. Roku fica "não verificada" até um teste real. Manutenção do ar diz que as horas são contadas só com o painel aberto, em vez de afirmar "filtro ok". |
| Acessibilidade | Legenda escrita de tudo que o hub fala (`#legenda`, 20 s). Botões dos cartões com 44 px. Setas do teclado andam só entre abas visíveis (modo visita). "Restaurar backup" virou botão de verdade. Configurações apontam o erro (linha do JSON, item sem nome, nome repetido, via desconhecida) e marcam o campo com `aria-invalid`. |
| Celular que também é a ponte | Relógio, contagem dos timers e consulta ao Spotify pausam com a aba oculta. |
| Modo visita | Continua no recarregamento da página enquanto o PIN estiver na sessão. Escopo do modo é o do main. |

### QR do modo visita

`QRLocal` gera o QR no próprio aparelho (ISO/IEC 18004, modo byte, correção M, versões 1 a 10) e mostra um SVG em `data:`. Codifica só origem e caminho do hub, sem `?query` nem `#âncora`. Aberto como arquivo local, avisa que o hub precisa ser aberto pela ponte. Nenhum endereço vai para `api.qrserver.com` ou outro serviço.

Conferência: um decodificador independente em Python (`evidencias/reconciliacao/verifica.py`) leu 99 QRs gerados (versões 1, 2, 3, 4, 6, 8, 9 e 10, todas as 8 máscaras, texto com acento) e confirmou bits de formato BCH, padrões fixos, bloco de versão, síndromes Reed-Solomon zeradas e conteúdo igual ao texto: **99 de 99**. O teste `tests/qr-local.test.js` guarda uma matriz conferida e roda no `npm test`.

### O que saiu

- Sofia Sans (`assets/fonts/`), a rota de fonte na ponte e o teste dela: o main usa Plus Jakarta Sans, DM Sans e JetBrains Mono.
- `.impeccable/design.json` da direção "folhinha de padaria". `.impeccable/surfaces/index-html.md` foi reescrito para a direção do main. Auditoria e crítica antigas ficam como histórico.

## Evidências

Comandos e saídas completas: `evidencias/RECONCILIACAO-TESTES.txt`.

| Verificação | Resultado |
|---|---|
| `npm test` | 59 de 59 passando (inclui os 7 testes de UI do main e 5 novos do QR) |
| `npm run lint` | sem erro |
| `index.html` × `hub_inteligente.html` | idênticos (`cmp`) |
| Fumaça em jsdom, tema escuro | 29 de 29 verificações ok, nenhum erro de script |
| Fumaça em jsdom, tema claro | 29 de 29 verificações ok, nenhum erro de script |
| QR, decodificador independente | 99 de 99 |
| Contraste das peças novas | AA nos três temas (`evidencias/reconciliacao/contraste.txt`) |
| IDs e funções do main | nenhum perdido; 3 IDs novos (`legenda`, `vias-aceitas`, `btn-restaurar`) |

### Auditoria Impeccable (`detect`)

O main já tinha 5 achados. Depois da reconciliação ficaram 4:

- **Corrigido:** contraste do botão OK do controle da TV no hover (texto escuro sobre fundo escuro, 1,2:1). Agora mantém o ciano: 8,2:1 no escuro, 5,5:1 no claro.
- **Falso positivo (2):** `<img>` sem `src` da câmera e do QR. Ficam ocultas até o código preencher.
- **Decisão do Marcelo:** Plus Jakarta Sans marcada como fonte comum. É a identidade que ele escolheu.
- **Falso positivo:** "excesso de travessão". 12 dos 14 são o "—" que marca valor sem leitura.

## O que não foi executado

- **Navegador real (desktop, tablet, celular), capturas antes e depois:** BLOQUEADO neste ambiente. Os navegadores para teste não puderam ser baixados (CDN bloqueada) e o modo automático negou rodar um Chromium empacotado. A fumaça em jsdom testa comportamento e DOM, não renderização. Isso pode rodar no PC do Marcelo (`npx playwright` ou abrindo pela ponte) ou no CI.
- **Leitor de tela real:** não executado pelo mesmo motivo.

## SHA

- Merge da reconciliação: `61e8da6`.
- SHA final do branch: no relatório do PR #10 e na mensagem de entrega.
