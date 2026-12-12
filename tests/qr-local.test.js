'use strict';
/* QR do modo visita: gerado no próprio aparelho, sem serviço externo.
   A matriz de referência abaixo foi conferida por um decodificador independente
   (formato BCH, síndromes Reed-Solomon zeradas e conteúdo em modo byte igual ao texto). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.resolve(__dirname, '..');
const HTML = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');

function carregarQRLocal() {
  const m = HTML.match(/(const QRLocal = \(\(\) => \{[\s\S]*?\n\}\)\(\);)/);
  assert.ok(m, 'QRLocal não encontrado no index.html');
  const ctx = {};
  vm.runInNewContext(m[1] + '\nthis.QRLocal = QRLocal;', ctx);
  return ctx.QRLocal;
}

const REFERENCIA = [
  "1111111000111010001111111",
  "1000001000111001001000001",
  "1011101011001010101011101",
  "1011101010000100001011101",
  "1011101011110010001011101",
  "1000001010110001001000001",
  "1111111010101010101111111",
  "0000000011011001000000000",
  "1011111001001101101111100",
  "0001100100001110010000010",
  "1101011001100101001101011",
  "1111100010111000100010001",
  "0101001000011100001110111",
  "1101000001100110000001010",
  "1011001000011001010101011",
  "1001110011110001000001001",
  "1011011000011100111110100",
  "0000000011001010100011100",
  "1111111001000000101011111",
  "1000001010010001100011011",
  "1011101010011101111111100",
  "1011101011011111101110111",
  "1011101010000000010000101",
  "1000001001001010101111001",
  "1111111010010101011111111"
];

test('QR: nenhum serviço externo de QR no painel', () => {
  for (const arquivo of ['index.html', 'hub_inteligente.html']) {
    const html = fs.readFileSync(path.join(RAIZ, arquivo), 'utf8');
    assert.doesNotMatch(html, /qrserver|chart\.googleapis|quickchart/i, arquivo + ' ainda chama serviço externo de QR');
  }
});

test('QR: matriz gerada igual à referência conferida', () => {
  const QR = carregarQRLocal();
  const g = QR.gerar('http://192.168.0.10:8099/');
  assert.equal(g.versao, 2);
  assert.deepEqual(Array.from(g.modulos, r => Array.from(r, x => (x ? 1 : 0)).join('')), REFERENCIA);
});

test('QR: padrões fixos e bits de formato válidos em várias versões', () => {
  const QR = carregarQRLocal();
  const FORMATO_M = ['101010000010010','101000100100101','101111001111100','101101101001011',
    '100010111111001','100000011001110','100111110010111','100101010100000'];
  const textos = ['http://10.0.0.2:8099/', 'http://192.168.15.120:8099/index.html',
    'https://hub.exemplo-tailscale.ts.net:8099/hub_inteligente.html?x=' + 'a'.repeat(120)];
  for (const t of textos) {
    const g = QR.gerar(t);
    const M = g.modulos, n = M.length;
    assert.equal(n, 17 + 4 * g.versao);
    const finder = (r0, c0) => {
      for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
        const esc = i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4);
        assert.equal(!!M[r0 + i][c0 + j], esc, 'finder em ' + r0 + ',' + c0);
      }
    };
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
    for (let k = 8; k < n - 8; k++) assert.equal(!!M[6][k], k % 2 === 0, 'timing');
    const f = [0, 1, 2, 3, 4, 5, 7, 8].map(j => M[8][j]).concat([7, 5, 4, 3, 2, 1, 0].map(i => M[i][8]))
      .map(x => (x ? 1 : 0)).join('');
    assert.equal(f, FORMATO_M[g.mascara], 'bits de formato (correção M)');
  }
});

test('QR: texto longo demais gera erro visível, não QR quebrado', () => {
  const QR = carregarQRLocal();
  assert.throws(() => QR.gerar('x'.repeat(400)), /longo demais/);
});

test('QR: SVG autocontido, sem endereço externo', () => {
  const svg = carregarQRLocal().svg('http://192.168.0.10:8099/');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(svg.replace('http://www.w3.org/2000/svg', ''), /https?:/);
});
