'use strict';

const RE_LUZ = /luz|l[aâ]mpada|abajur|lustre|fita|led|spot|ilumina|pendente|arandela|bulb|izy|💡/i;

// Converte os ajustes do painel em parâmetros nativos sem enviar campos arbitrários.
function recursosLuz(dev) {
  const texto = (dev.nome || '') + ' ' + (dev.icone || '');
  const tuyaLuz = dev.via === 'tuya' && dev.tipoEntidade !== 'switch' && (
    dev.tipoEntidade === 'light' || dev.codigo === 'switch_led' ||
    Array.isArray(dev.ajustesLuz) || RE_LUZ.test(texto)
  );
  const compativel = (dev.via === 'home-assistant' && /^light\./.test(dev.entityId)) ||
    dev.via === 'hue' || (dev.via === 'esphome' && dev.tipoEntidade === 'light') ||
    (dev.via === 'zigbee2mqtt' && (dev.tipoEntidade === 'light' || Array.isArray(dev.ajustesLuz) || RE_LUZ.test(texto))) ||
    tuyaLuz;
  if (!compativel) return [];
  const recursos = ['brilho', 'cor'];
  return Array.isArray(dev.ajustesLuz) ? recursos.filter(r => dev.ajustesLuz.includes(r)) : recursos;
}

function matizESaturacao([r, g, b]) {
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (!delta) return { hue: 0, sat: 0 };
  const h = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { hue: Math.round(((h + 6) % 6) * 65535 / 6), sat: Math.round(delta * 254 / max) };
}

function rgbParaTuyaHsv([r, g, b], brilhoPct) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * (((bn - rn) / delta) + 2);
    else h = 60 * (((rn - gn) / delta) + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : Math.round((delta / max) * 1000);
  const vBase = brilhoPct !== undefined ? brilhoPct / 100 : max;
  const v = Math.max(10, Math.min(1000, Math.round(vBase * 1000)));
  return { h: Math.round(h) % 360, s, v };
}

function parametrosLuz(dev, { brilho, cor }) {
  const recursos = recursosLuz(dev);
  if (brilho === undefined && cor === undefined) throw new Error('Escolha o brilho ou a cor.');
  if (brilho !== undefined && (!Number.isInteger(brilho) || brilho < 1 || brilho > 100))
    throw new Error('O brilho deve ser um número inteiro de 1 a 100.');
  if (cor !== undefined && (typeof cor !== 'string' || !/^#[0-9a-f]{6}$/i.test(cor) || cor === '#000000'))
    throw new Error('Use uma cor RGB válida. Para apagar, use Desligar.');
  if ((brilho !== undefined && !recursos.includes('brilho')) || (cor && !recursos.includes('cor')))
    throw new Error('Ajuste indisponível para este dispositivo.');
  const rgb = cor && cor.slice(1).match(/../g).map(par => parseInt(par, 16));
  const params = {};
  switch (dev.via) {
    case 'home-assistant':
      if (brilho) params.brightness_pct = brilho;
      if (rgb) params.rgb_color = rgb;
      break;
    case 'hue':
      if (brilho) params.bri = Math.round(brilho * 254 / 100);
      if (rgb) Object.assign(params, matizESaturacao(rgb));
      break;
    case 'zigbee2mqtt':
      if (brilho) params.brightness = Math.round(brilho * 254 / 100);
      if (rgb) params.color = { hex: cor };
      break;
    case 'esphome':
      if (brilho) params.brightness = Math.round(brilho * 255 / 100);
      if (rgb) [params.r, params.g, params.b] = rgb;
      break;
    case 'tuya': {
      const commands = [];
      if (rgb) {
        commands.push({ code: 'work_mode', value: 'colour' });
        commands.push({ code: 'colour_data_v2', value: rgbParaTuyaHsv(rgb, brilho) });
      } else if (brilho) {
        commands.push({ code: 'bright_value_v2', value: Math.round(10 + (brilho / 100) * 990) });
      }
      params.commands = commands;
      break;
    }
  }
  return params;
}

module.exports = { recursosLuz, parametrosLuz, rgbParaTuyaHsv };
