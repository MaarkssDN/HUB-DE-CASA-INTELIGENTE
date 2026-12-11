'use strict';

// Testes com servidores HTTP locais que imitam as respostas REAIS dos
// aparelhos (formatos documentados Shelly Gen1/Gen2 e Hue API v1).
// São dublês só dentro da suíte — o produto nunca simula dispositivo.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { Shelly } = require('../src/integracoes/shelly');
const { Hue } = require('../src/integracoes/hue');

async function subirServidor(handler) {
  const servidor = http.createServer(handler);
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${servidor.address().port}`;
  return {
    host,
    fechar: () => new Promise((resolve) => servidor.close(resolve)),
  };
}

function lerCorpo(req) {
  return new Promise((resolve) => {
    let dados = '';
    req.on('data', (p) => { dados += p; });
    req.on('end', () => resolve(dados ? JSON.parse(dados) : null));
  });
}

function json(res, status, corpo) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(corpo));
}

/* ---------------- Shelly Gen2 ---------------- */

test('Shelly Gen2: detecta, lê estado com energia e comanda com confirmação', async (t) => {
  let ligado = false;
  const srv = await subirServidor(async (req, res) => {
    assert.equal(req.url, '/rpc');
    const corpo = await lerCorpo(req);
    if (corpo.method === 'Sys.GetStatus') {
      return json(res, 200, { id: corpo.id, result: { mac: 'AABBCCDDEEFF', uptime: 3600 } });
    }
    if (corpo.method === 'Switch.Set') {
      ligado = corpo.params.on;
      return json(res, 200, { id: corpo.id, result: { was_on: !ligado } });
    }
    if (corpo.method === 'Switch.GetStatus') {
      return json(res, 200, {
        id: corpo.id,
        result: {
          id: 0, output: ligado, apower: ligado ? 42.5 : 0,
          aenergy: { total: 1500 }, voltage: 220.1, current: 0.19,
          temperature: { tC: 31.5 },
        },
      });
    }
    return json(res, 200, { id: corpo.id, error: { code: -32601, message: 'Method not found' } });
  });
  t.after(srv.fechar);

  const shelly = new Shelly({ host: srv.host });
  assert.equal(await shelly.detectarGeracao(), 2);

  const antes = await shelly.estado();
  assert.equal(antes.ligado, false);
  assert.equal(antes.energiaKwh, 1.5); // 1500 Wh -> 1,5 kWh

  const depois = await shelly.ligar();
  assert.equal(depois.ligado, true);
  assert.equal(depois.potenciaW, 42.5);
  assert.equal(depois.tensaoV, 220.1);

  const saude = await shelly.saude();
  assert.equal(saude.ok, true);
  assert.equal(saude.geracao, 2);
});

/* ---------------- Shelly Gen1 (fallback honesto) ---------------- */

test('Shelly Gen1: RPC desconhecido cai para /relay e /status', async (t) => {
  let ligado = true;
  const srv = await subirServidor(async (req, res) => {
    if (req.url === '/rpc') {
      const corpo = await lerCorpo(req);
      return json(res, 200, {
        id: corpo.id,
        error: { code: -32601, message: 'Method not found' },
      });
    }
    if (req.url.startsWith('/relay/0?turn=')) {
      ligado = req.url.endsWith('turn=on');
      return json(res, 200, { ison: ligado, has_timer: false });
    }
    if (req.url === '/status') {
      return json(res, 200, {
        relays: [{ ison: ligado }],
        meters: [{ power: ligado ? 60 : 0, total: 120000 }], // Watt-minuto
        mac: '112233445566',
        uptime: 7200,
      });
    }
    return json(res, 404, {});
  });
  t.after(srv.fechar);

  const shelly = new Shelly({ host: `http://${srv.host}` });
  assert.equal(await shelly.detectarGeracao(), 1);

  const desligado = await shelly.desligar();
  assert.equal(desligado.ligado, false);
  assert.equal(desligado.geracao, 1);
  assert.equal(desligado.energiaKwh, 2); // 120000 W·min / 60000 = 2 kWh
});

test('Shelly sem medição: energia vem null, nunca estimada', async (t) => {
  const srv = await subirServidor(async (req, res) => {
    const corpo = await lerCorpo(req);
    if (corpo.method === 'Sys.GetStatus') return json(res, 200, { id: corpo.id, result: {} });
    return json(res, 200, { id: corpo.id, result: { id: 0, output: true } });
  });
  t.after(srv.fechar);

  const estado = await new Shelly({ host: srv.host }).estado();
  assert.equal(estado.ligado, true);
  assert.equal(estado.potenciaW, null);
  assert.equal(estado.energiaKwh, null);
});

test('Shelly inacessível: erro lançado e saude() honesta', async (t) => {
  const srv = await subirServidor((req, res) => json(res, 500, { erro: 'quebrado' }));
  t.after(srv.fechar);

  const shelly = new Shelly({ host: srv.host, timeoutMs: 1000 });
  await assert.rejects(() => shelly.estado(), /Shelly/);
  const saude = await shelly.saude();
  assert.equal(saude.ok, false);
  assert.match(saude.erro, /Shelly/);
});

test('Shelly timeout: lança ETIMEDOUT sem fingir estado', async (t) => {
  const srv = await subirServidor(() => { /* nunca responde */ });
  t.after(() => srv.fechar().catch(() => {}));

  const shelly = new Shelly({ host: srv.host, timeoutMs: 150 });
  await assert.rejects(
    () => shelly.estado(),
    (e) => e.code === 'ETIMEDOUT' && /tempo esgotado/.test(e.message)
  );
});

/* ---------------- Hue ---------------- */

function bridgeHue({ usernameValido = 'chave-do-usuario', botaoPressionado = true } = {}) {
  const luz = {
    state: { on: false, bri: 128, hue: 8000, sat: 200, ct: 300, reachable: true },
    name: 'Luz da sala', type: 'Extended color light', modelid: 'LCT015',
  };
  return async (req, res) => {
    if (req.method === 'POST' && req.url === '/api') {
      await lerCorpo(req);
      if (!botaoPressionado) {
        return json(res, 200, [{
          error: { type: 101, address: '', description: 'link button not pressed' },
        }]);
      }
      return json(res, 200, [{ success: { username: 'username-gerado-pela-bridge' } }]);
    }
    if (!req.url.startsWith(`/api/${usernameValido}/`)) {
      return json(res, 200, [{
        error: { type: 1, address: req.url, description: 'unauthorized user' },
      }]);
    }
    const rota = req.url.slice(`/api/${usernameValido}`.length);
    if (req.method === 'GET' && rota === '/lights') return json(res, 200, { 1: luz });
    if (req.method === 'GET' && rota === '/lights/1') return json(res, 200, luz);
    if (req.method === 'PUT' && rota === '/lights/1/state') {
      const corpo = await lerCorpo(req);
      Object.assign(luz.state, corpo);
      return json(res, 200, Object.keys(corpo).map((k) => ({
        success: { [`/lights/1/state/${k}`]: corpo[k] },
      })));
    }
    if (req.method === 'GET' && rota === '/groups') {
      return json(res, 200, {
        1: { name: 'Sala', type: 'Room', lights: ['1'], state: { any_on: luz.state.on, all_on: luz.state.on } },
      });
    }
    if (req.method === 'GET' && rota === '/config') {
      return json(res, 200, { name: 'Bridge da sala', modelid: 'BSB002', apiversion: '1.60.0', swversion: '1953188020' });
    }
    return json(res, 404, {});
  };
}

test('Hue: lista, lê, define com confirmação, grupos e saúde', async (t) => {
  const srv = await subirServidor(bridgeHue());
  t.after(srv.fechar);

  const hue = new Hue({ host: srv.host, username: 'chave-do-usuario' });

  const luzes = await hue.listarLuzes();
  assert.equal(luzes.length, 1);
  assert.equal(luzes[0].nome, 'Luz da sala');
  assert.equal(luzes[0].ligado, false);
  assert.equal(luzes[0].alcancavel, true);

  const definida = await hue.definirLuz(1, { on: true, bri: 254, ct: 250 });
  assert.equal(definida.ligado, true);
  assert.equal(definida.brilho, 254);
  assert.equal(definida.ct, 250);

  const grupos = await hue.listarGrupos();
  assert.equal(grupos[0].nome, 'Sala');
  assert.equal(grupos[0].ligado, true);

  const saude = await hue.saude();
  assert.equal(saude.ok, true);
  assert.equal(saude.modelo, 'BSB002');
});

test('Hue: parear sem botão pressionado dá erro claro (101)', async (t) => {
  const srv = await subirServidor(bridgeHue({ botaoPressionado: false }));
  t.after(srv.fechar);

  const hue = new Hue({ host: srv.host });
  await assert.rejects(() => hue.parear(), /botão físico da bridge/);
  assert.equal(hue.username, null);
});

test('Hue: parear com botão pressionado devolve username real da bridge', async (t) => {
  const srv = await subirServidor(bridgeHue({ botaoPressionado: true }));
  t.after(srv.fechar);

  const { username } = await Hue.parear({ host: srv.host });
  assert.equal(username, 'username-gerado-pela-bridge');
});

test('Hue: username errado e validações lançam erro', async (t) => {
  const srv = await subirServidor(bridgeHue());
  t.after(srv.fechar);

  const hue = new Hue({ host: srv.host, username: 'chave-errada' });
  await assert.rejects(() => hue.listarLuzes(), /unauthorized user/);
  const saude = await hue.saude();
  assert.equal(saude.ok, false);

  const ok = new Hue({ host: srv.host, username: 'chave-do-usuario' });
  await assert.rejects(() => ok.definirLuz(1, { bri: 999 }), RangeError);
  await assert.rejects(() => ok.definirLuz('../config', { on: true }), TypeError);
  await assert.rejects(() => new Hue({ host: srv.host }).listarLuzes(), /sem username/);
});

test('Hue timeout: lança ETIMEDOUT', async (t) => {
  const srv = await subirServidor(() => { /* nunca responde */ });
  t.after(() => srv.fechar().catch(() => {}));

  const hue = new Hue({ host: srv.host, username: 'x', timeoutMs: 150 });
  await assert.rejects(
    () => hue.listarLuzes(),
    (e) => e.code === 'ETIMEDOUT' && /tempo esgotado/.test(e.message)
  );
});
