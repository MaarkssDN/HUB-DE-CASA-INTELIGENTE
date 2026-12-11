'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { horariosSolares } = require('../src/solar.js');

test('Ribeirão Preto: nascer antes do meio-dia UTC e pôr depois', () => {
  const { nascer, porDoSol } = horariosSolares(new Date('2026-12-11T12:00:00Z'), -21.17, -47.81);
  // UTC-3: nascer ~05:30 local = 08:30Z; pôr ~18:45 local = 21:45Z (tolerância ampla)
  assert.ok(nascer.getUTCHours() >= 7 && nascer.getUTCHours() <= 10, nascer.toISOString());
  assert.ok(porDoSol.getUTCHours() >= 20 && porDoSol.getUTCHours() <= 23, porDoSol.toISOString());
  assert.ok(nascer < porDoSol);
});

test('validação de coordenadas', () => {
  assert.throws(() => horariosSolares(new Date(), 999, 0));
  assert.throws(() => horariosSolares(new Date(), 0, 999));
});
