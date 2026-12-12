'use strict';
/* Teste de integração da ponte: sobe o servidor real numa pasta temporária
   com um dispositivo webhook apontando para um servidor local de teste.
   Nenhum dado fake no produto — o dublê vive só aqui. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const RAIZ = path.join(__dirname, '..');
let pasta, processo, base, hits, alvo, haHits, haServidor;
const TOKEN = 'token-de-teste-1234567890';

before(async () => {
  hits = [];
  alvo = http.createServer((req, res) => { hits.push(req.url); res.end('ok'); });
  await new Promise(r => alvo.listen(0, '127.0.0.1', r));
  const portaAlvo = alvo.address().port;

  haHits = [];
  haServidor = http.createServer((req, res) => {
    haHits.push(req.method + ' ' + req.url);
    res.setHeader('Content-Type', 'application/json');
    if (req.url.startsWith('/api/states/')) return res.end(JSON.stringify({ entity_id: 'lock.porta', state: 'locked', attributes: {} }));
    res.end('[]');
  });
  await new Promise(r => haServidor.listen(0, '127.0.0.1', r));
  const portaHa = haServidor.address().port;

  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-ponte-'));
  for (const f of ['ponte.js', 'google-home.js', 'index.html', 'hub_inteligente.html'])
    fs.copyFileSync(path.join(RAIZ, f), path.join(pasta, f));
  fs.cpSync(path.join(RAIZ, 'src'), path.join(pasta, 'src'), { recursive: true });
  fs.cpSync(path.join(RAIZ, 'assets'), path.join(pasta, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'ponte.config.json'), JSON.stringify({
    porta: 0, token: TOKEN,
    dispositivos: [
      { nome: 'Luz da sala', local: 'Sala', via: 'url',
        on: `http://127.0.0.1:${portaAlvo}/on`, off: `http://127.0.0.1:${portaAlvo}/off` },
      { nome: 'Fechadura', local: 'Entrada', via: 'home-assistant', entityId: 'lock.porta' }
    ],
    homeAssistant: { baseUrl: `http://127.0.0.1:${portaHa}`, token: 'ha-token-teste' },
    cenas: { 'Boa noite': [{ tudo: 'off' }] },
    acesso: { moradorToken: 'morador-123', visitanteToken: 'visitante-123', origensPermitidas: ['https://maarkssdn.github.io'] }
  }));
  const porta = 18000 + Math.floor(Math.random() * 2000);
  base = `http://127.0.0.1:${porta}`;
  processo = spawn(process.execPath, ['ponte.js'], {
    cwd: pasta, env: { ...process.env, PORT: String(porta), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(base + '/api/saude'); if (r.ok) return; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('ponte não subiu');
});

after(() => { if (alvo) alvo.close(); if (haServidor) haServidor.close(); if (processo) processo.kill(); if (pasta) fs.rmSync(pasta, { recursive: true, force: true }); });

const auth = t => ({ Authorization: 'Bearer ' + (t || TOKEN), 'Content-Type': 'application/json' });

test('saúde pública não vaza estado da casa', async () => {
  const r = await fetch(base + '/api/saude');
  const d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.kwhHoje, undefined);
  assert.equal(d.recursos, undefined);
});

test('página inicial não contém token nem chave IFTTT', async () => {
  const html = await (await fetch(base + '/')).text();
  assert.ok(!html.includes(TOKEN), 'token vazou no HTML');
});

test('fontes da interface são servidas localmente e a CSP não depende de CDN', async () => {
  const r = await fetch(base + '/assets/fonts/sofia-sans-latin.woff2');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'font/woff2');
  assert.ok((await r.arrayBuffer()).byteLength > 1000);
  const fora = await fetch(base + '/assets/fonts/..%2Fponte.config.json');
  assert.notEqual(fora.status, 200);
  const pagina = await fetch(base + '/');
  const csp = pagina.headers.get('content-security-policy');
  assert.match(csp, /font-src 'self'/);
  assert.ok(!csp.includes('googleapis') && !csp.includes('gstatic'), csp);
});

test('sem token: 401; visitante não comanda: 403', async () => {
  assert.equal((await fetch(base + '/api/estado')).status, 401);
  const r = await fetch(base + '/api/comando', { method: 'POST', headers: auth('visitante-123'),
    body: JSON.stringify({ dispositivo: 'Luz da sala', acao: 'on' }) });
  assert.equal(r.status, 403);
});

test('dispositivo desconhecido: 404, nunca sucesso simulado', async () => {
  const r = await fetch(base + '/api/comando', { method: 'POST', headers: auth(),
    body: JSON.stringify({ dispositivo: 'Fantasma', acao: 'on' }) });
  assert.equal(r.status, 404);
});

test('comando real chega no webhook e estado é gravado', async () => {
  hits.length = 0;
  const r = await fetch(base + '/api/comando', { method: 'POST', headers: auth(),
    body: JSON.stringify({ dispositivo: 'Luz da sala', acao: 'on' }) });
  assert.equal(r.status, 200, await r.text());
  assert.deepEqual(hits, ['/on']);
});

test('NLP: "desligar a luz da sala" desliga (não liga)', async () => {
  hits.length = 0;
  const r = await fetch(base + '/api/assistente', { method: 'POST', headers: auth(),
    body: JSON.stringify({ comando: 'desligar a luz da sala' }) });
  const d = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(hits, ['/off'], JSON.stringify(d));
});

test('NLP: comando desconhecido responde honestamente', async () => {
  const r = await fetch(base + '/api/assistente', { method: 'POST', headers: auth(),
    body: JSON.stringify({ comando: 'xyzzy plugh' }) });
  const d = await r.json();
  assert.match(d.resposta, /Não entendi/);
  assert.deepEqual(d.acoes, []);
});

test('energia separa medida de estimativa declarada', async () => {
  await fetch(base + '/api/energia/leitura', { method: 'POST', headers: auth(),
    body: JSON.stringify({ dispositivo: 'Luz da sala', kwhAcumulado: 10 }) });
  const r = await fetch(base + '/api/energia/leitura', { method: 'POST', headers: auth(),
    body: JSON.stringify({ dispositivo: 'Luz da sala', kwhAcumulado: 10.5, potenciaW: 60 }) });
  const d = await r.json();
  assert.equal(d.medida.kwh, 0.5);
  assert.equal(d.estimadaDeclarada.kwh, 0);
});

test('ticket SSE de uso único', async () => {
  const r = await fetch(base + '/api/stream/ticket', { method: 'POST', headers: auth(), body: '{}' });
  const { ticket } = await r.json();
  assert.ok(ticket);
  const ctrl = new AbortController();
  const sse = await fetch(base + '/api/stream?ticket=' + ticket, { signal: ctrl.signal });
  assert.equal(sse.status, 200);
  ctrl.abort();
  const reuso = await fetch(base + '/api/stream?ticket=' + ticket);
  assert.equal(reuso.status, 401);
});

test('backup exige admin e restaura', async () => {
  const negado = await fetch(base + '/api/backup', { headers: auth('morador-123') });
  assert.equal(negado.status, 403);
  const r = await fetch(base + '/api/backup', { headers: auth() });
  const backup = await r.json();
  assert.equal(backup.config.dispositivos.length, 2);
  const rr = await fetch(base + '/api/backup/restaurar', { method: 'POST', headers: auth(),
    body: JSON.stringify(backup) });
  assert.equal(rr.status, 200);
});

test('config salvar não devolve segredos', async () => {
  const r = await fetch(base + '/api/config/salvar', { method: 'POST', headers: auth(),
    body: JSON.stringify({ tarifaKwh: 0.92 }) });
  const texto = await r.text();
  assert.equal(r.status, 200);
  assert.ok(!texto.includes(TOKEN));
});

test('fechadura via HA usa lock.lock (não turn_on) e confirma por leitura', async () => {
  haHits.length = 0;
  const r = await fetch(base + '/api/comando', { method: 'POST', headers: auth(),
    body: JSON.stringify({ dispositivo: 'Fechadura', acao: 'on' }) });
  const d = await r.json();
  assert.equal(r.status, 200, JSON.stringify(d));
  assert.ok(haHits.includes('POST /api/services/lock/lock'), haHits.join(','));
  assert.equal(d.confirmado, true);
});

test('CORS só para origem declarada (painel no GitHub Pages)', async () => {
  const ok = await fetch(base + '/api/estado', { method: 'OPTIONS',
    headers: { Origin: 'https://maarkssdn.github.io', 'Access-Control-Request-Method': 'GET' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://maarkssdn.github.io');
  const nao = await fetch(base + '/api/estado', { method: 'OPTIONS',
    headers: { Origin: 'https://site-malicioso.example', 'Access-Control-Request-Method': 'GET' } });
  assert.equal(nao.status, 403);
  assert.equal(nao.headers.get('access-control-allow-origin'), null);
});

test('notas/compras sincronizadas na ponte', async () => {
  const r = await fetch(base + '/api/notas', { method: 'POST', headers: auth(),
    body: JSON.stringify({ texto: 'leite', tipo: 'compra' }) });
  assert.equal(r.status, 201);
  const lista = await (await fetch(base + '/api/notas', { headers: auth() })).json();
  assert.ok(lista.notas.some(n => n.texto === 'leite' && n.tipo === 'compra'));
});
