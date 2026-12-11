'use strict';

/* Testes do cliente Home Assistant.
   O servidor HTTP local abaixo é um dublê SOMENTE da suíte de testes:
   ele imita as rotas documentadas da REST API para verificar caminho,
   header Authorization, corpo e tratamento de erro. Nenhum dado dele
   vai para o produto. */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { criarCliente, ErroHomeAssistant } = require('../src/integracoes/home-assistant');

const TOKEN = 'token-de-teste-nao-e-real';

/** Sobe um servidor local efêmero; `manipulador(req, res, corpo)` responde. */
async function subirServidor(t, manipulador) {
  const requisicoes = [];
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      requisicoes.push({ metodo: req.method, url: req.url, headers: req.headers, corpo });
      manipulador(req, res, corpo);
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => servidor.close(resolve)));
  const { port } = servidor.address();
  return { baseUrl: `http://127.0.0.1:${port}`, requisicoes };
}

function responderJson(res, status, dados) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(dados));
}

/** Rotas felizes imitando a REST API documentada do Home Assistant. */
function apiFeliz(req, res) {
  if (req.url === '/api/') return responderJson(res, 200, { message: 'API running.' });
  if (req.url === '/api/states') {
    return responderJson(res, 200, [
      { entity_id: 'light.sala', state: 'on', attributes: {} },
      { entity_id: 'switch.cafeteira', state: 'off', attributes: {} },
    ]);
  }
  if (req.url === '/api/states/light.sala') {
    return responderJson(res, 200, { entity_id: 'light.sala', state: 'on', attributes: { brightness: 200 } });
  }
  if (req.url.startsWith('/api/services/')) {
    return responderJson(res, 200, [{ entity_id: 'light.sala', state: 'off', attributes: {} }]);
  }
  if (req.url.startsWith('/api/history/period/')) {
    return responderJson(res, 200, [[{ entity_id: 'light.sala', state: 'on' }]]);
  }
  return responderJson(res, 404, { message: 'rota desconhecida' });
}

test('saude, listarEstados e estado chamam as rotas certas com o token só no header', async (t) => {
  const { baseUrl, requisicoes } = await subirServidor(t, apiFeliz);
  const cliente = criarCliente({ baseUrl: `${baseUrl}/`, token: TOKEN });

  assert.deepEqual(await cliente.saude(), { message: 'API running.' });
  const estados = await cliente.listarEstados();
  assert.equal(estados.length, 2);
  assert.equal(estados[0].entity_id, 'light.sala');

  const sala = await cliente.estado('light.sala');
  assert.equal(sala.state, 'on');
  assert.equal(sala.attributes.brightness, 200);

  assert.deepEqual(requisicoes.map((r) => `${r.metodo} ${r.url}`), [
    'GET /api/',
    'GET /api/states',
    'GET /api/states/light.sala',
  ]);
  for (const r of requisicoes) {
    assert.equal(r.headers.authorization, `Bearer ${TOKEN}`);
    assert.ok(!r.url.includes(TOKEN), 'token nunca vai na URL');
  }
});

test('ligar/desligar/alternar usam o domínio da entidade; chamarServico envia os dados', async (t) => {
  const { baseUrl, requisicoes } = await subirServidor(t, apiFeliz);
  const cliente = criarCliente({ baseUrl, token: TOKEN });

  await cliente.ligar('light.sala');
  await cliente.desligar('switch.cafeteira');
  await cliente.alternar('light.sala');
  const alterados = await cliente.chamarServico('light', 'turn_on', {
    entity_id: 'light.sala',
    brightness_pct: 50,
  });
  assert.equal(alterados[0].entity_id, 'light.sala');

  assert.deepEqual(requisicoes.map((r) => `${r.metodo} ${r.url}`), [
    'POST /api/services/light/turn_on',
    'POST /api/services/switch/turn_off',
    'POST /api/services/light/toggle',
    'POST /api/services/light/turn_on',
  ]);
  assert.deepEqual(JSON.parse(requisicoes[0].corpo), { entity_id: 'light.sala' });
  assert.deepEqual(JSON.parse(requisicoes[3].corpo), { entity_id: 'light.sala', brightness_pct: 50 });
  assert.match(requisicoes[0].headers['content-type'], /application\/json/);
});

test('historico monta o período e o filtro de entidade', async (t) => {
  const { baseUrl, requisicoes } = await subirServidor(t, apiFeliz);
  const cliente = criarCliente({ baseUrl, token: TOKEN });

  const historico = await cliente.historico('light.sala', '2026-12-11T00:00:00Z');
  assert.equal(historico[0][0].state, 'on');
  assert.equal(
    requisicoes[0].url,
    '/api/history/period/2026-12-11T00%3A00%3A00.000Z?filter_entity_id=light.sala',
  );
});

test('401 lança ErroHomeAssistant com status, sem vazar o token', async (t) => {
  const { baseUrl } = await subirServidor(t, (req, res) =>
    responderJson(res, 401, { message: `Unauthorized: ${TOKEN}` }));
  const cliente = criarCliente({ baseUrl, token: TOKEN });

  await assert.rejects(cliente.saude(), (erro) => {
    assert.ok(erro instanceof ErroHomeAssistant);
    assert.equal(erro.status, 401);
    assert.equal(erro.codigo, 'HTTP');
    assert.ok(!erro.message.includes(TOKEN), 'mensagem de erro não pode conter o token');
    return true;
  });
});

test('404 de entidade inexistente lança erro com status (sem sucesso fingido)', async (t) => {
  const { baseUrl } = await subirServidor(t, apiFeliz);
  const cliente = criarCliente({ baseUrl, token: TOKEN });

  await assert.rejects(cliente.estado('light.inexistente'), (erro) => {
    assert.ok(erro instanceof ErroHomeAssistant);
    assert.equal(erro.status, 404);
    return true;
  });
});

test('timeout lança erro com codigo TIMEOUT e status 0', async (t) => {
  const { baseUrl } = await subirServidor(t, (req, res) => {
    setTimeout(() => responderJson(res, 200, { message: 'tarde demais' }), 300);
  });
  const cliente = criarCliente({ baseUrl, token: TOKEN, timeoutMs: 50 });

  await assert.rejects(cliente.saude(), (erro) => {
    assert.ok(erro instanceof ErroHomeAssistant);
    assert.equal(erro.codigo, 'TIMEOUT');
    assert.equal(erro.status, 0);
    return true;
  });
});

test('erro de rede (porta fechada) lança erro com codigo REDE e status 0', async () => {
  // Porta 1 no loopback: nenhum servidor escutando, conexão recusada.
  const clienteSemServidor = criarCliente({
    baseUrl: 'http://127.0.0.1:1',
    token: TOKEN,
    timeoutMs: 2000,
  });
  await assert.rejects(clienteSemServidor.saude(), (erro) => {
    assert.ok(erro instanceof ErroHomeAssistant);
    assert.equal(erro.codigo, 'REDE');
    assert.equal(erro.status, 0);
    assert.ok(!erro.message.includes(TOKEN));
    return true;
  });
});

test('validação de entrada rejeita configuração e argumentos inválidos', async (t) => {
  const { baseUrl } = await subirServidor(t, apiFeliz);

  const invalidos = [
    () => criarCliente(),
    () => criarCliente({ token: TOKEN }),
    () => criarCliente({ baseUrl }),
    () => criarCliente({ baseUrl: 'nao-e-url', token: TOKEN }),
    () => criarCliente({ baseUrl: 'ftp://192.168.0.10', token: TOKEN }),
    () => criarCliente({ baseUrl: 'http://usuario:senha@192.168.0.10:8123', token: TOKEN }),
    () => criarCliente({ baseUrl, token: '   ' }),
    () => criarCliente({ baseUrl, token: TOKEN, timeoutMs: 0 }),
    () => criarCliente({ baseUrl, token: TOKEN, timeoutMs: -5 }),
    () => criarCliente({ baseUrl, token: TOKEN, fetchImpl: 'fetch' }),
  ];
  for (const tentar of invalidos) {
    assert.throws(tentar, (erro) => erro instanceof ErroHomeAssistant && erro.codigo === 'VALIDACAO');
  }

  const cliente = criarCliente({ baseUrl, token: TOKEN });
  await assert.rejects(cliente.estado('sem-dominio'), /entityId inválido/);
  await assert.rejects(cliente.estado(''), /entityId inválido/);
  await assert.rejects(cliente.ligar('light.'), /entityId inválido/);
  await assert.rejects(cliente.chamarServico('light', 'turn on'), /servico inválido/);
  await assert.rejects(cliente.chamarServico('light', 'turn_on', ['light.sala']), /objeto/);
  await assert.rejects(cliente.historico('light.sala', 'ontem'), /inicioISO inválido/);
  await assert.rejects(cliente.historico('light.sala'), /inicioISO é obrigatório/);
});

test('fetchImpl injetado é usado (sem rede)', async () => {
  const chamadas = [];
  const cliente = criarCliente({
    baseUrl: 'http://homeassistant.local:8123',
    token: TOKEN,
    fetchImpl: async (url, opcoes) => {
      chamadas.push({ url, opcoes });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ message: 'API running.' }),
      };
    },
  });

  assert.deepEqual(await cliente.saude(), { message: 'API running.' });
  assert.equal(chamadas[0].url, 'http://homeassistant.local:8123/api/');
  assert.equal(chamadas[0].opcoes.headers.Authorization, `Bearer ${TOKEN}`);
});
