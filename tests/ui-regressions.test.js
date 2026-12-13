'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.resolve(__dirname, '..');
const INDEX_HTML = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const HUB_HTML = fs.readFileSync(path.join(RAIZ, 'hub_inteligente.html'), 'utf8');
const TOKENS_CSS = fs.readFileSync(path.join(RAIZ, 'ui', 'tokens.css'), 'utf8');

function extrairScript(html) {
  const scripts = [...html.matchAll(/<script src="(ui\/[a-z]+\.js)" defer><\/script>/g)];
  assert.deepEqual(scripts.map(m => m[1]), ['ui/icons.js', 'ui/components.js', 'ui/app.js']);
  return scripts.map(m => fs.readFileSync(path.join(RAIZ, m[1]), 'utf8')).join('\n');
}

test('UI: index.html e hub_inteligente.html estão idênticos', () => {
  assert.equal(INDEX_HTML, HUB_HTML, 'index.html e hub_inteligente.html divergiram');
});

test('UI: conjunto de módulos compila sem erros de sintaxe', () => {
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

test('UI Segurança: safeArithmeticEval calcula expressões válidas e rejeita entradas perigosas', () => {
  const ctx = { document: { addEventListener() {}, getElementById() { return null; } } };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(RAIZ, 'ui/components.js'), 'utf8'), ctx);
  const fn = ctx.HubUI.safeArithmeticEval;

  assert.equal(fn('2 + 3 * 4'), 14);
  assert.equal(fn('(2 + 3) * 4'), 20);
  assert.equal(fn('10,5 / 2'), 5.25);
  assert.equal(fn('-5 + 12'), 7);
  assert.equal(fn('10 / 0'), null);
  assert.equal(fn('process.exit(1)'), null);
  assert.equal(fn('2 + (3'), null);
  assert.equal(fn(''), null);
});

test('UI Arquitetura e Acessibilidade: elementos essenciais e hooks preservados', () => {
  const idsObrigatorios = [
    'main-content', 'dialog-modal', 'bento-grid', 'modal', 'toasts',
    'time', 'date', 'greeting', 'weather', 'battery-widget', 'sse-status',
    'btn-mic', 'btn-theme', 'btn-full', 'btn-config',
    'ai-input', 'ai-send', 'scenes', 'search-results',
    'room-bar', 'devices', 'stat-devices', 'energy-medida', 'sensores-list', 'presenca-status',
    'sp-login', 'roku-status', 'history-log', 'energy-bars', 'btn-modo-visita', 'btn-fonte-grande', 'btn-contraste',
    'btn-limpar-local', 'cfg-save', 'cfg-devices'
  ];
  for (const id of idsObrigatorios) {
    assert.ok(INDEX_HTML.includes(`id="${id}"`), `ID obrigatório ausente: ${id}`);
  }
  assert.ok(INDEX_HTML.includes('class="skip-link"'), 'Skip link ausente');
  assert.ok(TOKENS_CSS.includes('prefers-reduced-motion'), 'Suporte a prefers-reduced-motion ausente');
  assert.ok(TOKENS_CSS.includes('body.alto-contraste'), 'Regra de alto contraste ausente');
  assert.ok(fs.readFileSync(path.join(RAIZ, 'ui/layout.css'), 'utf8').includes('body.modo-visita [data-visitor-hide="true"]'), 'Seletor de modo visita ausente');
  assert.ok(INDEX_HTML.includes('href="ui/tokens.css"'), 'Link para ui/tokens.css ausente');
});

test('UI Design Tokens: ui/tokens.css contém temas Dark, Light e Alto Contraste', () => {
  assert.ok(TOKENS_CSS.includes(':root'), 'Bloco :root ausente em tokens.css');
  assert.ok(TOKENS_CSS.includes('html[data-theme="light"]'), 'Tema claro ausente em tokens.css');
  assert.ok(TOKENS_CSS.includes('body.alto-contraste'), 'Tema alto contraste ausente em tokens.css');
  assert.ok(TOKENS_CSS.includes('--bg-canvas:'), 'Token --bg-canvas ausente');
  assert.ok(TOKENS_CSS.includes('--btn-primary-bg:'), 'Token --btn-primary-bg ausente');
  assert.ok(TOKENS_CSS.includes('--c-sky:'), 'Token --c-sky ausente');
  assert.ok(TOKENS_CSS.includes('prefers-reduced-motion'), 'Tokens de movimento reduzido ausentes');
});

test('UI: navegação equivalente no desktop e no celular, com áreas restritas', () => {
  for (const view of ['overview', 'rooms', 'energy', 'automations', 'media', 'system']) {
    const buttons = [...INDEX_HTML.matchAll(/<button [^>]*data-view="([^"]+)"[^>]*>/g)].filter(m => m[1] === view);
    assert.equal(buttons.length, 2);
    for (const [tag] of buttons) {
      assert.equal(tag.includes('data-visitor-hide="true"'), ['automations', 'system'].includes(view));
    }
  }
});

test('UI Ponte: módulos em cache no service worker', () => {
  const ponteSrc = fs.readFileSync(path.join(RAIZ, 'ponte.js'), 'utf8');
  assert.ok(ponteSrc.includes("rota.startsWith('/ui/')"));
  assert.ok(ponteSrc.includes('hub-v7'));
  for (const [, asset] of INDEX_HTML.matchAll(/(?:href|src)="(ui\/[^"]+)"/g)) {
    assert.ok(ponteSrc.includes("'/" + asset + "'"), asset);
  }
});

test('UI: Só controles compartilha os comandos do painel e preserva os seis destinos', () => {
  for (const id of ['btn-controls', 'btn-screen', 'screen-modal', 'zoom-in', 'zoom-out', 'keep-screen',
    'devices', 'sp-prev', 'sp-play', 'sp-next', 'radio-player', 'radio-resume', 'radio-parar']) {
    assert.equal(INDEX_HTML.split('id="' + id + '"').length, 2, id);
  }
  assert.deepEqual([...INDEX_HTML.matchAll(/data-control="(\w+)"/g)].map(m => m[1]), ['devices', 'audio', 'tv']);
  for (const key of ['PowerOn', 'PowerOff', 'InputTuner', 'ChannelDown', 'ChannelUp']) {
    assert.ok(INDEX_HTML.includes('data-key="' + key + '"'), key);
  }
  assert.equal((INDEX_HTML.match(/class="filter-pill"/g) || []).length, 6);
});

test('UI: texto colorido nos temas e no alto contraste', () => {
  const inks = [...TOKENS_CSS.matchAll(/--(?:text-(?:primary|secondary|placeholder)|ink-[a-z]+|[a-z-]+-fg):\s*(#[a-f0-9]+);/gi)];
  assert.ok(inks.length >= 12);
  for (const [declaration, ink] of inks) {
    assert.doesNotMatch(ink, /^#(?:0{3}|0{6}|f{3}|f{6})$/i, declaration);
  }
});
