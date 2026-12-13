'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');

function loadBrowserModule(relPath) {
  const listeners = {};
  const ctx = {
    window: {},
    document: {
      addEventListener: (ev, fn) => { listeners[ev] = fn; },
      getElementById: () => null
    },
    TextEncoder,
    setTimeout,
    clearTimeout,
    URL
  };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(RAIZ, relPath), 'utf8'), ctx, { filename: relPath });
  return ctx;
}

test('index.html e hub_inteligente.html permanecem idênticos', () => {
  const a = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const b = fs.readFileSync(path.join(RAIZ, 'hub_inteligente.html'), 'utf8');
  assert.equal(a, b, 'index.html e hub_inteligente.html divergiram');
});

test('HubUI.safeArithmeticEval avalia expressões válidas sem eval e rejeita inválidas', () => {
  const { HubUI } = loadBrowserModule('ui/components.js');
  assert.equal(HubUI.safeArithmeticEval('12 * 4'), 48);
  assert.equal(HubUI.safeArithmeticEval('(10 + 5) / 3'), 5);
  assert.equal(HubUI.safeArithmeticEval('2,5 + 1,5'), 4);
  assert.equal(HubUI.safeArithmeticEval('10 / 0'), null);
  assert.equal(HubUI.safeArithmeticEval('process.exit(1)'), null);
});

test('HubUI.renderQrSvg gera SVG QR local válido sem chamadas externas', () => {
  const { HubUI } = loadBrowserModule('ui/components.js');
  const svg = HubUI.renderQrSvg('http://127.0.0.1:8099', 180);
  assert.ok(svg && svg.startsWith('<svg ') && svg.includes('<rect '), 'SVG QR local esperado');
});

test('HubIcons classifica iluminação e gera SVGs sem emojis', () => {
  const { HubIcons } = loadBrowserModule('ui/icons.js');
  assert.equal(HubIcons.isLightingDevice({ nome: 'Luz da sala' }), true);
  assert.equal(HubIcons.isLightingDevice({ nome: 'Geladeira' }), false);
  const s = HubIcons.forDevice({ nome: 'Luz da cozinha' });
  assert.ok(s.startsWith('<svg ') && s.includes('aria-hidden="true"'));
});
