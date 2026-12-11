'use strict';

/**
 * Testes das integrações ESPHome e Kasa com servidores locais de teste:
 * HTTP real para o ESPHome e TCP real com a cifra XOR do Kasa.
 * A cifra é reimplementada aqui, de forma independente, para o servidor
 * de teste validar o que o cliente envia (e vice-versa).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');

const { ClienteESPHome } = require('../src/integracoes/esphome');
const { ClienteKasa, criptografar, descriptografar } = require('../src/integracoes/kasa');

/* ---------- utilidades ---------- */

function ouvir(servidor) {
  return new Promise((resolve) => servidor.listen(0, '127.0.0.1', () => resolve(servidor.address().port)));
}

function fechar(servidor) {
  return new Promise((resolve) => {
    if (typeof servidor.closeAllConnections === 'function') servidor.closeAllConnections();
    servidor.close(() => resolve());
  });
}

/* Cifra XOR do Kasa, reimplementada para o servidor de teste. */
function cifrarKasa(texto) {
  const puro = Buffer.from(texto, 'utf8');
  const cifrado = Buffer.alloc(puro.length);
  let chave = 171;
  for (let i = 0; i < puro.length; i++) {
    cifrado[i] = puro[i] ^ chave;
    chave = cifrado[i];
  }
  const cabecalho = Buffer.alloc(4);
  cabecalho.writeUInt32BE(cifrado.length, 0);
  return Buffer.concat([cabecalho, cifrado]);
}

function decifrarKasa(buffer) {
  const cifrado = buffer.subarray(4);
  const puro = Buffer.alloc(cifrado.length);
  let chave = 171;
  for (let i = 0; i < cifrado.length; i++) {
    puro[i] = cifrado[i] ^ chave;
    chave = cifrado[i];
  }
  return puro.toString('utf8');
}

/* ---------- ESPHome ---------- */

async function servidorESPHome(t) {
  const chamadas = [];
  const servidor = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    chamadas.push({ metodo: req.method, caminho: url.pathname, query: Object.fromEntries(url.searchParams) });
    const json = (status, dados) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(dados));
    };
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><a href="/switch/rele_sala">Relé</a><a href="/sensor/temperatura">Temp</a></html>');
    } else if (url.pathname === '/sensor/temperatura') {
      json(200, { id: 'sensor-temperatura', value: 24.5, state: '24.5 °C' });
    } else if (url.pathname === '/switch/rele_sala' && req.method === 'GET') {
      json(200, { id: 'switch-rele_sala', state: 'OFF', value: false });
    } else if (url.pathname === '/switch/rele_sala/turn_on' && req.method === 'POST') {
      json(200, { id: 'switch-rele_sala', state: 'ON', value: true });
    } else if (url.pathname === '/light/luz_sala/turn_on' && req.method === 'POST') {
      json(200, { id: 'light-luz_sala', state: 'ON', brightness: Number(url.searchParams.get('brightness')) });
    } else if (url.pathname === '/sensor/lento') {
      setTimeout(() => json(200, { value: 1 }), 400);
    } else {
      json(404, { erro: 'entidade não encontrada' });
    }
  });
  const porta = await ouvir(servidor);
  t.after(() => fechar(servidor));
  return { porta, chamadas };
}

test('ESPHome: saude, comandar e lerSensor com estado real', async (t) => {
  const { porta, chamadas } = await servidorESPHome(t);
  const esp = new ClienteESPHome({ host: '127.0.0.1', porta });

  const saude = await esp.saude();
  assert.equal(saude.ok, true);
  assert.equal(saude.status, 200);

  const comando = await esp.comandar('switch', 'rele_sala', 'turn_on');
  assert.equal(comando.ok, true);
  assert.equal(comando.resposta.state, 'ON');

  const luz = await esp.comandar('light', 'luz_sala', 'turn_on', { brightness: 200 });
  assert.equal(luz.resposta.brightness, 200);
  assert.deepEqual(chamadas.at(-1), {
    metodo: 'POST', caminho: '/light/luz_sala/turn_on', query: { brightness: '200' },
  });

  const sensor = await esp.lerSensor('sensor', 'temperatura');
  assert.equal(sensor.value, 24.5);
});

test('ESPHome: listarEntidades configuradas e via parse da raiz', async (t) => {
  const { porta } = await servidorESPHome(t);

  const configurado = new ClienteESPHome({
    host: '127.0.0.1',
    porta,
    entidades: [
      { tipo: 'sensor', id: 'temperatura', nome: 'Temperatura' },
      { tipo: 'switch', id: 'rele_sala' },
      { tipo: 'sensor', id: 'inexistente' },
    ],
  });
  const lista = await configurado.listarEntidades();
  assert.equal(lista.length, 3);
  assert.equal(lista[0].ok, true);
  assert.equal(lista[0].estado.value, 24.5);
  assert.equal(lista[1].estado.state, 'OFF');
  assert.equal(lista[2].ok, false);
  assert.match(lista[2].erro, /404/);

  const semConfig = new ClienteESPHome({ host: '127.0.0.1', porta });
  const daRaiz = await semConfig.listarEntidades();
  assert.deepEqual(
    daRaiz.map((e) => `${e.tipo}/${e.id}`).sort(),
    ['sensor/temperatura', 'switch/rele_sala'],
  );
});

test('ESPHome: erro HTTP, timeout e validação lançam erro', async (t) => {
  const { porta } = await servidorESPHome(t);
  const esp = new ClienteESPHome({ host: '127.0.0.1', porta });
  await assert.rejects(() => esp.lerSensor('sensor', 'inexistente'), /HTTP 404/);
  await assert.rejects(() => esp.comandar('switch', '../segredo', 'turn_on'), /inválido/);
  await assert.rejects(() => esp.lerSensor('tipo_errado', 'x'), /não suportado/);

  const impaciente = new ClienteESPHome({ host: '127.0.0.1', porta, timeoutMs: 50 });
  await assert.rejects(() => impaciente.lerSensor('sensor', 'lento'), /timeout/);
});

/* ---------- Kasa ---------- */

async function servidorKasa(t, responder) {
  const comandos = [];
  const servidor = net.createServer((socket) => {
    let recebido = Buffer.alloc(0);
    socket.on('data', (trecho) => {
      recebido = Buffer.concat([recebido, trecho]);
      if (recebido.length < 4) return;
      const tamanho = recebido.readUInt32BE(0);
      if (recebido.length - 4 < tamanho) return;
      const comando = JSON.parse(decifrarKasa(recebido.subarray(0, 4 + tamanho)));
      comandos.push(comando);
      const resposta = responder(comando);
      if (resposta === null) return; // silêncio: testa timeout
      socket.end(cifrarKasa(JSON.stringify(resposta)));
    });
    socket.on('error', () => {});
  });
  const porta = await ouvir(servidor);
  t.after(() => fechar(servidor));
  return { porta, comandos };
}

function respostaKasa(comando, { comEmeter = true } = {}) {
  if (comando.system && comando.system.get_sysinfo) {
    return { system: { get_sysinfo: { err_code: 0, alias: 'Tomada da sala', model: 'HS110', relay_state: 1 } } };
  }
  if (comando.system && comando.system.set_relay_state) {
    return { system: { set_relay_state: { err_code: 0 } } };
  }
  if (comando.emeter && comando.emeter.get_realtime) {
    return comEmeter
      ? { emeter: { get_realtime: { err_code: 0, voltage_mv: 127000, current_ma: 500, power_mw: 63500, total_wh: 1234 } } }
      : { emeter: { get_realtime: { err_code: -1 } } };
  }
  return { system: { get_sysinfo: { err_code: -2 } } };
}

test('Kasa: cifra XOR bate com a implementação independente', () => {
  const texto = JSON.stringify({ system: { get_sysinfo: {} } });
  assert.equal(decifrarKasa(criptografar(texto)), texto);
  assert.equal(descriptografar(cifrarKasa(texto)).toString('utf8'), texto);
  assert.equal(criptografar(texto)[4], texto.charCodeAt(0) ^ 171);
});

test('Kasa: info, energia, ligar e desligar com comandos reais', async (t) => {
  const { porta, comandos } = await servidorKasa(t, (c) => respostaKasa(c));
  const kasa = new ClienteKasa({ host: '127.0.0.1', porta });

  const info = await kasa.info();
  assert.equal(info.alias, 'Tomada da sala');
  assert.equal(info.relay_state, 1);

  const energia = await kasa.energia();
  assert.equal(energia.power_mw, 63500);
  assert.equal(energia.total_wh, 1234);

  assert.deepEqual(await kasa.ligar(), { ok: true, ligado: true });
  assert.deepEqual(await kasa.desligar(), { ok: true, ligado: false });

  assert.deepEqual(comandos, [
    { system: { get_sysinfo: {} } },
    { emeter: { get_realtime: {} } },
    { system: { set_relay_state: { state: 1 } } },
    { system: { set_relay_state: { state: 0 } } },
  ]);
});

test('Kasa: err_code, timeout e conexão recusada lançam erro', async (t) => {
  const semEmeter = await servidorKasa(t, (c) => respostaKasa(c, { comEmeter: false }));
  const kasa = new ClienteKasa({ host: '127.0.0.1', porta: semEmeter.porta });
  await assert.rejects(() => kasa.energia(), /err_code -1/);

  const mudo = await servidorKasa(t, () => null);
  const impaciente = new ClienteKasa({ host: '127.0.0.1', porta: mudo.porta, timeoutMs: 100 });
  await assert.rejects(() => impaciente.info(), /timeout/);

  // Porta fechada: abre e fecha um servidor para obter uma porta livre.
  const temporario = net.createServer();
  const portaFechada = await ouvir(temporario);
  await fechar(temporario);
  const semDispositivo = new ClienteKasa({ host: '127.0.0.1', porta: portaFechada, timeoutMs: 1000 });
  await assert.rejects(() => semDispositivo.info(), /falha de rede/);
});
