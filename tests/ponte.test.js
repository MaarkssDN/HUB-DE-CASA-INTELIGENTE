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
const chamadasLuz = [];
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
    if (req.url === '/api/states/light.escritorio') {
      return res.end(JSON.stringify({ state: 'on', attributes: { supported_color_modes: ['rgb'] } }));
    }
    if (req.url === '/api/services/light/turn_on') {
      let corpo = '';
      req.on('data', chunk => { corpo += chunk; });
      req.on('end', () => { chamadasLuz.push(JSON.parse(corpo)); res.end('[]'); });
      return;
    }
    if (req.url.startsWith('/api/states/')) return res.end(JSON.stringify({ entity_id: 'lock.porta', state: 'locked', attributes: {} }));
    res.end('[]');
  });
  await new Promise(r => haServidor.listen(0, '127.0.0.1', r));
  const portaHa = haServidor.address().port;

  pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-ponte-'));
  for (const f of ['ponte.js', 'google-home.js', 'index.html', 'hub_inteligente.html'])
    fs.copyFileSync(path.join(RAIZ, f), path.join(pasta, f));
  fs.cpSync(path.join(RAIZ, 'src'), path.join(pasta, 'src'), { recursive: true });
  if (fs.existsSync(path.join(RAIZ, 'ui')))
    fs.cpSync(path.join(RAIZ, 'ui'), path.join(pasta, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'ponte.config.json'), JSON.stringify({
    porta: 0, token: TOKEN,
    dispositivos: [
      { nome: 'Luz da sala', local: 'Sala', via: 'url',
        on: `http://127.0.0.1:${portaAlvo}/on`, off: `http://127.0.0.1:${portaAlvo}/off` },
      { nome: 'Fechadura', local: 'Entrada', via: 'home-assistant', entityId: 'lock.porta' },
      { nome: 'Escritório', via: 'home-assistant', entityId: 'light.escritorio' }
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

after(async () => {
  if (alvo) alvo.close();
  if (haServidor) haServidor.close();
  if (processo) {
    await new Promise(resolve => {
      if (processo.exitCode !== null || processo.killed) return resolve();
      processo.once('exit', resolve);
      processo.kill();
      setTimeout(resolve, 1500);
    });
  }
  if (pasta) {
    for (let i = 0; i < 5; i++) {
      try { fs.rmSync(pasta, { recursive: true, force: true }); break; }
      catch { await new Promise(r => setTimeout(r, 120)); }
    }
  }
});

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
  assert.equal(backup.config.dispositivos.length, 3);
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

test('serve módulos estáticos /ui/* e bloqueia path traversal', async () => {
  const css = await fetch(base + '/ui/tokens.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type') || '', /text\/css/);
  const js = await fetch(base + '/ui/app.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type') || '', /text\/javascript/);
  const trav = await fetch(base + '/ui/../ponte.config.json');
  assert.equal(trav.status, 404);
});

test('automações aceitam esquema horario e solar com acao=dispositivo e estado', async () => {
  const r = await fetch(base + '/api/automacoes', {
    method: 'POST', headers: auth(),
    body: JSON.stringify({
      automacoes: [
        { nome: 'Sala noite', tipo: 'horario', hora: '19:30', acao: 'dispositivo', estado: 'on', alvo: 'Luz da sala', dias: [1,2,3,4,5], ativo: true },
        { nome: 'Manhã solar', tipo: 'solar', evento: 'nascer', acao: 'dispositivo', estado: 'off', alvo: 'Luz da sala', dias: [0,1,2,3,4,5,6], ativo: true }
      ]
    })
  });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.automacoes.length, 2);
});

test('Ajuste de luz usa apenas parâmetros válidos e não presume confirmação de cor', async () => {
  const enviar = (campos, token = TOKEN) => fetch(base + '/api/comando', {
    method: 'POST', headers: auth(token),
    body: JSON.stringify({ dispositivo: 'Escritório', acao: 'luz', ...campos })
  });
  chamadasLuz.length = 0;
  const antes = hits.length;
  assert.equal((await enviar({ brilho: 60 }, 'visitante-123')).status, 403);
  assert.equal((await enviar({ dispositivo: 'Luz da sala', cor: '#0088ff' })).status, 400);
  assert.equal(hits.length, antes);
  for (const invalido of [{}, { brilho: 0 }, { brilho: 101 }, { brilho: 4.5 }, { cor: 'azul' }, { cor: '#000000' }])
    assert.equal((await enviar(invalido)).status, 400);
  assert.equal(chamadasLuz.length, 0);
  const resp = await enviar({ brilho: 45, cor: '#0088FF', entity_id: 'light.outra' });
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).confirmado, false);
  assert.deepEqual(chamadasLuz, [{ entity_id: 'light.escritorio', brightness_pct: 45, rgb_color: [0, 136, 255] }]);
});
