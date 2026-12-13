'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.resolve(__dirname, '..');
const INDEX_HTML = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const HUB_HTML = fs.readFileSync(path.join(RAIZ, 'hub_inteligente.html'), 'utf8');
const TOKENS_CSS = fs.readFileSync(path.join(RAIZ, 'src', 'design', 'tokens.css'), 'utf8');

function extrairScript(html) {
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, 'Bloco <script> principal não encontrado');
  return m[1];
}

test('UI: index.html e hub_inteligente.html estão idênticos', () => {
  assert.equal(INDEX_HTML, HUB_HTML, 'index.html e hub_inteligente.html divergiram');
});

test('UI: script inline compila sem erros de sintaxe', () => {
  const codigo = extrairScript(INDEX_HTML);
  assert.doesNotThrow(() => new vm.Script(codigo, { filename: 'index.html#script' }));
});

test('UI Segurança: sem Function(), eval() nem confirm()/prompt()/alert() nativos no script', () => {
  const codigo = extrairScript(INDEX_HTML);
  assert.equal(/\bFunction\s*\(/.test(codigo), false, 'Function() proibido por CSP estrita');
  assert.equal(/\beval\s*\(/.test(codigo), false, 'eval() proibido');
  assert.equal(/(?<![.\w])confirm\s*\(/.test(codigo), false, 'confirm() nativo deve usar hubConfirm()');
  assert.equal(/(?<![.\w])prompt\s*\(/.test(codigo), false, 'prompt() nativo deve usar hubPrompt()');
  assert.equal(/(?<![.\w])alert\s*\(/.test(codigo), false, 'alert() nativo proibido');
});

test('UI Segurança: avaliarAritmetica calcula expressões válidas e rejeita entradas perigosas', () => {
  const codigo = extrairScript(INDEX_HTML);
  const m = codigo.match(/function avaliarAritmetica\(expr\)\{[\s\S]*?\n\}/);
  assert.ok(m, 'Função avaliarAritmetica não encontrada');
  const fn = vm.runInNewContext('(' + m[0] + ')');

  assert.equal(fn('2 + 3 * 4'), 14);
  assert.equal(fn('(2 + 3) * 4'), 20);
  assert.equal(fn('10,5 / 2'), 5.25);
  assert.equal(fn('-5 + 12'), 7);
  assert.throws(() => fn('10 / 0'));
  assert.throws(() => fn('process.exit(1)'));
  assert.throws(() => fn('2 + (3'));
  assert.throws(() => fn(''));
});

test('UI Arquitetura e Acessibilidade: elementos essenciais e hooks preservados', () => {
  const idsObrigatorios = [
    'main-workspace', 'sr-announcer', 'hub-dialog', 'modal', 'toasts',
    'time', 'date', 'greeting', 'weather', 'battery-widget', 'sse-status',
    'btn-mic', 'btn-theme', 'btn-full', 'btn-config',
    'ai-input', 'ai-send', 'scenes', 'global-search', 'search-results',
    'room-bar', 'devices', 'summary-devices', 'summary-energy',
    'summary-sensors', 'summary-presence',
    'pane-music', 'pane-tv', 'pane-ai', 'pane-system', 'pane-notes',
    'energia-grafico', 'btn-modo-visita', 'btn-fonte-grande', 'btn-contraste',
    'btn-limpar-local', 'cfg-save', 'cfg-devices'
  ];
  for (const id of idsObrigatorios) {
    assert.ok(INDEX_HTML.includes(`id="${id}"`), `ID obrigatório ausente: ${id}`);
  }
  assert.ok(INDEX_HTML.includes('class="skip-link"'), 'Skip link ausente');
  assert.ok(INDEX_HTML.includes('prefers-reduced-motion'), 'Suporte a prefers-reduced-motion ausente');
  assert.ok(INDEX_HTML.includes('body.alto-contraste'), 'Regra de alto contraste ausente');
  assert.ok(INDEX_HTML.includes('body.modo-visita .tab[data-pane="system"]'), 'Seletor de modo visita ausente');
  assert.ok(INDEX_HTML.includes('href="/design/tokens.css"'), 'Link para /design/tokens.css ausente');
});

test('UI Design Tokens: src/design/tokens.css contém temas Dark, Light e Alto Contraste', () => {
  assert.ok(TOKENS_CSS.includes(':root'), 'Bloco :root ausente em tokens.css');
  assert.ok(TOKENS_CSS.includes('html[data-theme="light"]'), 'Tema claro ausente em tokens.css');
  assert.ok(TOKENS_CSS.includes('body.alto-contraste'), 'Tema alto contraste ausente em tokens.css');
  assert.ok(TOKENS_CSS.includes('--bg:'), 'Token --bg ausente');
  assert.ok(TOKENS_CSS.includes('--brand:'), 'Token --brand ausente');
  assert.ok(TOKENS_CSS.includes('--cyan:'), 'Token --cyan ausente');
  assert.ok(TOKENS_CSS.includes('prefers-reduced-motion'), 'Tokens de movimento reduzido ausentes');
});

test('UI Tema Cromático: cards Spotify (verde), Roku (roxo), Amazon Music (azul) e fontes sem preto/branco', () => {
  assert.ok(INDEX_HTML.includes('class="panel-group card-spotify"'), 'Card verde do Spotify ausente');
  assert.ok(INDEX_HTML.includes('class="panel-group card-amazon"'), 'Card azul do Amazon Music ausente');
  assert.ok(INDEX_HTML.includes('class="panel-group card-roku"'), 'Card roxo da Roku ausente');
  const textTokens = [...TOKENS_CSS.matchAll(/--text[^:]*:\s*([^;]+);/g)].map((m) => m[1].trim().toLowerCase());
  assert.ok(textTokens.length >= 6, 'Tokens de texto cromáticos ausentes');
  for (const cor of textTokens) {
    assert.notEqual(cor, '#fff', 'Cor de texto branca pura proibida');
    assert.notEqual(cor, '#ffffff', 'Cor de texto branca pura proibida');
    assert.notEqual(cor, '#000', 'Cor de texto preta pura proibida');
    assert.notEqual(cor, '#000000', 'Cor de texto preta pura proibida');
  }
});

test('UI Ponte: rota /design/tokens.css e cache SW v5 configurados em ponte.js', () => {
  const ponteSrc = fs.readFileSync(path.join(RAIZ, 'ponte.js'), 'utf8');
  assert.ok(ponteSrc.includes("rota === '/design/tokens.css'"), 'Rota /design/tokens.css ausente em ponte.js');
  assert.ok(ponteSrc.includes('hub-v5'), 'Versão de cache hub-v5 ausente em ponte.js');
});
