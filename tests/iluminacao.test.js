'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recursosLuz, parametrosLuz } = require('../src/iluminacao');

test('Luz: converte brilho e cor na escala de cada integração', () => {
  const ajuste = { brilho: 60, cor: '#00ff00' };
  assert.deepEqual(parametrosLuz({ via: 'hue' }, ajuste), { bri: 152, hue: 21845, sat: 254 });
  assert.deepEqual(parametrosLuz({ via: 'hue' }, { cor: '#ffffff' }), { hue: 0, sat: 0 });
  assert.deepEqual(parametrosLuz({ via: 'zigbee2mqtt', nome: 'Luz' }, ajuste),
    { brightness: 152, color: { hex: '#00ff00' } });
  assert.deepEqual(parametrosLuz({ via: 'esphome', tipoEntidade: 'light' }, ajuste),
    { brightness: 153, r: 0, g: 255, b: 0 });
  assert.deepEqual(parametrosLuz({ via: 'tuya', nome: 'Lâmpada Izy Sala', codigo: 'switch_led' }, ajuste), {
    commands: [
      { code: 'work_mode', value: 'colour' },
      { code: 'colour_data_v2', value: { h: 120, s: 1000, v: 600 } }
    ]
  });
  assert.deepEqual(parametrosLuz({ via: 'tuya', nome: 'Lâmpada Positivo' }, { brilho: 50 }), {
    commands: [{ code: 'bright_value_v2', value: 505 }]
  });
});

test('Luz: não envia campos ausentes nem converte interruptores em lâmpadas RGB', () => {
  const dimmer = { via: 'hue', ajustesLuz: ['brilho'] };
  assert.deepEqual(parametrosLuz(dimmer, { brilho: 100 }), { bri: 254 });
  assert.throws(() => parametrosLuz(dimmer, { cor: '#ffdd33' }));
  assert.deepEqual(recursosLuz({ via: 'home-assistant', entityId: 'switch.luz' }), []);
  assert.deepEqual(recursosLuz({ via: 'esphome', tipoEntidade: 'switch' }), []);
  assert.deepEqual(recursosLuz({ via: 'zigbee2mqtt', nome: 'Tomada' }), []);
  assert.deepEqual(recursosLuz({ via: 'tuya', nome: 'Tomada Positivo', codigo: 'switch_1' }), []);
  assert.deepEqual(recursosLuz({ via: 'tuya', nome: 'Lâmpada Izy', codigo: 'switch_led' }), ['brilho', 'cor']);
});
