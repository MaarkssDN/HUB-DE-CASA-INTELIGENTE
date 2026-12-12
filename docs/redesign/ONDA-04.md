# Onda 04 — harden, optimize, extract

Base: `609eb88` (Onda 03). Arquivos: `index.html` e `hub_inteligente.html` (cópia idêntica).

## O que mudou

### Harden (resultado honesto e menos toque errado)
- **Cenas relatam o que aconteceu.** `relatarCena()` agora fala e mostra "nenhum aparelho
  para comandar" quando não havia nada a fazer (antes dizia "pronto"), "N falha(s). Veja o
  painel." quando algo falhou e "comando enviado, N sem confirmação do aparelho" quando a
  ponte não confirmou. Nada é anunciado como feito sem retorno.
- **Spotify dentro das cenas.** Bom dia, Modo cinema, Boa noite e Sair pausavam o Spotify
  com `.catch(() => {})`, escondendo a falha. A nova `spotifyNaCena()` só pausa se algo
  estiver tocando e põe o resultado no relato da cena.
- **Cenas amplas pedem dois toques.** Boa noite, Sair e Tudo ligado (`amplo:true`) ficam
  "armadas" no primeiro toque ("Toque de novo: desliga N aparelhos", 4 s) e só rodam no
  segundo. Sair do botão (blur) desarma. Enquanto rodam, o botão fica desabilitado com
  `aria-busy`. A busca global, ao achar uma cena, foca o botão e segue o mesmo fluxo.
- **Desligar tudo.** Antes chamava um comando por aparelho e contava sucesso mesmo quando
  falhava. Agora usa `comandarVarios()` e o mesmo relato das cenas. Mantém o `confirm()`.
- **Foco não se perde ao redesenhar a lista.** `desenharDispositivos()` guarda o controle
  focado e a linha (`data-i`), redesenha e devolve o foco sem rolar a tela.
- **Modo visita refeito.** O botão tinha dois handlers (addEventListener e onclick).
  Agora há `aplicarModoVisita()`, um cadeado na faixa azul (`#btn-sair-visita`) para sair
  com o PIN, aviso quando o PIN tem menos de 4 dígitos, e o modo volta ao recarregar a
  página se o PIN estiver na sessão. Em visita somem configurações, cenas, as abas Voz,
  Rotinas, Sistema e Notas, os atalhos correspondentes e os timers dos aparelhos.
- **Setas nas abas** só percorrem abas visíveis (importa no modo visita).
- **QR do modo visita** mostra aviso se a imagem não carregar.
- **Legenda da fala.** Tudo que o hub fala aparece por 20 s em `#legenda`
  (`role="status"`), com horário. Ajuda quem não ouviu ou tem o som baixo.
- **Botão do Modo férias.** O JS pintava texto branco sobre `--iris` (azul claro no tema
  escuro, contraste perto de 2:1) com estilo inline. O inline saiu e vale o estado
  `.btn[aria-pressed="true"]` que já existia (texto sobre fundo de texto, contraste alto).

### Optimize
- Com a aba do navegador escondida, o relógio (1 s), a contagem dos timers (1 s) e a
  consulta ao Spotify (3 s, rede) param. Alarmes, lembretes, remédios e briefing seguem
  rodando, porque precisam falar na hora. Ao voltar, o relógio e o Spotify atualizam na
  hora.
- Fontes já eram self-hosted com preload (40 KB woff2); nada mudou ali.

### Extract
- CSS já estava todo em tokens (`:root`, tema claro e alto contraste). As repetições que
  sobravam eram estilos inline no HTML/JS:
  - `style="margin:0"` em 10 dicas dentro de blocos virou a regra `.bloco > .hint{margin:0}`
    (a dica do Gemini, que fica no diálogo de configuração, manteve o inline).
  - `style="padding:6px 0"` em 6 estados vazios virou a classe `.empty.curta`
    (`padding:var(--s2) 0`).
- Classes de componente que formam o sistema do painel: `.bloco` (seção com título h2),
  `.linha`/`.pilha`/`.cresce` (layout), `.rotulo`, `.tag`, `.ponto`, `.tool-btn` (44 px),
  `.state` (confirmado / pendente / desconhecido), `.device`, `.scene`, `.empty`, `.hint`.
  O DESIGN.md da Onda 05 vai documentar cada uma.

## Mudanças de comportamento declaradas
1. Modo visita persiste ao recarregar na mesma sessão e esconde mais coisas que antes.
2. Boa noite, Sair e Tudo ligado precisam de dois toques.
3. Desligar tudo comanda direto cada aparelho e diz o que falhou.
4. Nova legenda visível do que o hub fala.

## Risco registrado (não mudado)
O QR do modo visita é gerado por `api.qrserver.com`, que recebe o endereço da página
(`location.href`, normalmente um IP da rede de casa). Não troquei porque gerar QR local
exigiria uma biblioteca nova. Fica para decisão do Marcelo.

## Verificação

| Verificação | Resultado |
|---|---|
| `node --check` no script extraído | OK |
| `npm run lint` | exit 0 |
| `npm test` | 48/48 passam |
| Fumaça jsdom (tema escuro e claro) | sem erros; cena ampla arma no 1º toque; visita mostra só Música e TV, cadeado visível, PIN errado mantém e certo sai; legenda mostra a fala; foco volta à linha 2 após redesenho; Bom dia relata 1 falha; nada a comandar é dito; Desligar tudo relata a falha; Modo férias sem estilo inline; relógio para com a aba escondida e volta ao mostrar |
| `impeccable detect` | 6 achados, os mesmos da Onda 03, já avaliados (`evidencias/onda04-detect-depois.json`) |
| `cmp index.html hub_inteligente.html` | idênticos |
| Captura visual antes/depois | NÃO EXECUTADO: não há navegador neste ambiente |
| Teste em aparelho real (Galaxy A01 Core) | NÃO EXECUTADO |
| Leitor de tela real | NÃO EXECUTADO |
