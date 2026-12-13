'use strict';

// Converte os ajustes do painel em parâmetros nativos sem enviar campos arbitrários.
function recursosLuz(dev) {
  const compativel = (dev.via === 'home-assistant' && /^light\./.test(dev.entityId)) ||
    dev.via === 'hue' || (dev.via === 'esphome' && dev.tipoEntidade === 'light') ||
    (dev.via === 'zigbee2mqtt' && (dev.tipoEntidade === 'light' || Array.isArray(dev.ajustesLuz) ||
      /luz|l[aâ]mpada|abajur|lustre|fita|led|spot|ilumina|pendente|arandela|bulb|💡/i.test(dev.nome + ' ' + dev.icone)));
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
  }
  return params;
}

module.exports = { recursosLuz, parametrosLuz };
