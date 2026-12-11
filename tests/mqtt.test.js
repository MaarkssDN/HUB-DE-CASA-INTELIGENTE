'use strict';

/**
 * Testes do cliente MQTT e da integração Zigbee2MQTT.
 * O broker abaixo é um dublê MÍNIMO que existe somente nesta suíte de
 * testes — o produto fala com um broker MQTT real (Mosquitto etc.).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { ClienteMqtt, topicoCorresponde } = require('../src/integracoes/mqtt');
const { Zigbee2Mqtt } = require('../src/integracoes/zigbee2mqtt');

// ---------- broker MQTT mínimo, só para os testes ----------

function codificarRestante(n) {
  const bytes = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    bytes.push(b);
  } while (n > 0);
  return Buffer.from(bytes);
}

function pacote(tipo, flags, corpo) {
  return Buffer.concat([
    Buffer.from([(tipo << 4) | flags]),
    codificarRestante(corpo.length),
    corpo,
  ]);
}

function textoBuf(texto) {
  const dados = Buffer.from(texto, 'utf8');
  const cab = Buffer.alloc(2);
  cab.writeUInt16BE(dados.length, 0);
  return Buffer.concat([cab, dados]);
}

function lerTexto(corpo, pos) {
  const tam = corpo.readUInt16BE(pos);
  return { valor: corpo.subarray(pos + 2, pos + 2 + tam).toString('utf8'), proximo: pos + 2 + tam };
}

function criarBroker(opcoes = {}) {
  const clientes = new Set();
  const retidas = new Map(); // topico -> {payload, qos}
  let proximoId = 1;

  const servidor = net.createServer((socket) => {
    const cliente = { socket, assinaturas: [], buffer: Buffer.alloc(0) };
    clientes.add(cliente);
    socket.on('error', () => {});
    socket.on('close', () => clientes.delete(cliente));

    const enviarPublish = (topico, payload, qos, retain) => {
      const partes = [textoBuf(topico)];
      if (qos === 1) {
        const id = Buffer.alloc(2);
        id.writeUInt16BE(proximoId = proximoId >= 0xffff ? 1 : proximoId + 1, 0);
        partes.push(id);
      }
      partes.push(payload);
      const dados = pacote(3, (qos << 1) | (retain ? 1 : 0), Buffer.concat(partes));
      if (opcoes.fragmentar) {
        // Entrega o pacote em pedaços para exercitar a remontagem no cliente.
        let pos = 0;
        const enviarPedaco = () => {
          if (pos >= dados.length || socket.destroyed) return;
          const fim = Math.min(dados.length, pos + 3);
          socket.write(dados.subarray(pos, fim));
          pos = fim;
          setTimeout(enviarPedaco, 5);
        };
        enviarPedaco();
      } else {
        socket.write(dados);
      }
    };
    cliente.enviarPublish = enviarPublish;

    socket.on('data', (dados) => {
      cliente.buffer = Buffer.concat([cliente.buffer, dados]);
      for (;;) {
        if (cliente.buffer.length < 2) return;
        let restante = 0;
        let multiplicador = 1;
        let pos = 1;
        let completo = false;
        while (pos < cliente.buffer.length && pos <= 4) {
          const byte = cliente.buffer[pos++];
          restante += (byte & 0x7f) * multiplicador;
          multiplicador *= 128;
          if ((byte & 0x80) === 0) { completo = true; break; }
        }
        if (!completo || cliente.buffer.length < pos + restante) return;
        const cabecalho = cliente.buffer[0];
        const corpo = cliente.buffer.subarray(pos, pos + restante);
        cliente.buffer = cliente.buffer.subarray(pos + restante);
        tratar(cliente, cabecalho >> 4, cabecalho & 0x0f, corpo);
      }
    });

    function tratar(cli, tipo, flags, corpo) {
      if (tipo === 1) { // CONNECT
        const rc = opcoes.recusarAuth ? 4 : 0;
        cli.socket.write(pacote(2, 0, Buffer.from([0, rc])));
        if (rc !== 0) cli.socket.end();
      } else if (tipo === 8) { // SUBSCRIBE
        const id = corpo.readUInt16BE(0);
        const { valor: filtro, proximo } = lerTexto(corpo, 2);
        const qos = corpo[proximo];
        cli.assinaturas.push({ filtro, qos });
        const idBuf = Buffer.alloc(2);
        idBuf.writeUInt16BE(id, 0);
        cli.socket.write(pacote(9, 0, Buffer.concat([idBuf, Buffer.from([qos])])));
        for (const [topico, retida] of retidas) {
          if (topicoCorresponde(filtro, topico)) {
            cli.enviarPublish(topico, retida.payload, Math.min(qos, retida.qos), true);
          }
        }
      } else if (tipo === 10) { // UNSUBSCRIBE
        const id = corpo.readUInt16BE(0);
        const { valor: filtro } = lerTexto(corpo, 2);
        cli.assinaturas = cli.assinaturas.filter((a) => a.filtro !== filtro);
        const idBuf = Buffer.alloc(2);
        idBuf.writeUInt16BE(id, 0);
        cli.socket.write(pacote(11, 0, idBuf));
      } else if (tipo === 3) { // PUBLISH
        const qos = (flags >> 1) & 0x03;
        const { valor: topico, proximo } = lerTexto(corpo, 0);
        let pos = proximo;
        if (qos === 1) {
          const idBuf = Buffer.from(corpo.subarray(pos, pos + 2));
          pos += 2;
          cli.socket.write(pacote(4, 0, idBuf)); // PUBACK
        }
        const payload = Buffer.from(corpo.subarray(pos));
        if (flags & 0x01) retidas.set(topico, { payload, qos });
        if (opcoes.aoPublicar) opcoes.aoPublicar(topico, payload.toString('utf8'));
        for (const outro of clientes) {
          for (const assinatura of outro.assinaturas) {
            if (topicoCorresponde(assinatura.filtro, topico)) {
              outro.enviarPublish(topico, payload, Math.min(qos, assinatura.qos), false);
            }
          }
        }
      } else if (tipo === 12) { // PINGREQ
        cli.socket.write(pacote(13, 0, Buffer.alloc(0)));
      } else if (tipo === 14) { // DISCONNECT
        cli.socket.end();
      }
      // PUBACK do cliente (tipo 4): nada a fazer no dublê.
    }
  });

  return new Promise((resolver) => {
    servidor.listen(0, '127.0.0.1', () => {
      resolver({
        porta: servidor.address().port,
        retidas,
        fechar: () => new Promise((res) => {
          for (const cli of clientes) cli.socket.destroy();
          servidor.close(() => res());
        }),
      });
    });
  });
}

function comTimeout(promessa, ms, descricao) {
  return Promise.race([
    promessa,
    new Promise((_, rejeitar) => setTimeout(
      () => rejeitar(new Error(`Timeout no teste: ${descricao}`)), ms,
    )),
  ]);
}

// ---------- testes ----------

test('MQTT: conectar, assinar, publicar QoS 1 e receber (pacote fragmentado)', async () => {
  const broker = await criarBroker({ fragmentar: true });
  const cliente = new ClienteMqtt({
    host: '127.0.0.1', porta: broker.porta, usuario: 'hub', senha: 'segredo-de-teste',
    clientId: 'teste-1', keepAliveSegundos: 5, timeoutMs: 3000,
  });
  try {
    await cliente.conectar();
    assert.equal(cliente.conectado, true);

    const recebida = new Promise((resolver) => {
      cliente.assinar('casa/sala/luz', resolver, { qos: 1 });
    });
    // Garante que a assinatura chegou ao broker antes de publicar.
    await new Promise((r) => setTimeout(r, 50));
    await cliente.publicar('casa/sala/luz', { state: 'ON' }, { qos: 1 });

    const mensagem = await comTimeout(recebida, 3000, 'recebimento da mensagem');
    assert.equal(mensagem.topico, 'casa/sala/luz');
    assert.deepEqual(JSON.parse(mensagem.texto), { state: 'ON' });
    assert.equal(mensagem.qos, 1);
  } finally {
    await cliente.fechar();
    await broker.fechar();
  }
});

test('MQTT: curinga + entrega e QoS 0 publica sem esperar PUBACK', async () => {
  const broker = await criarBroker();
  const cliente = await ClienteMqtt.conectar({
    host: '127.0.0.1', porta: broker.porta, clientId: 'teste-2', timeoutMs: 3000,
  });
  try {
    const recebida = new Promise((resolver) => cliente.assinar('casa/+/temperatura', resolver));
    await new Promise((r) => setTimeout(r, 50));
    await cliente.publicar('casa/quarto/temperatura', '23.5', { qos: 0 });
    const mensagem = await comTimeout(recebida, 3000, 'curinga +');
    assert.equal(mensagem.texto, '23.5');
  } finally {
    await cliente.fechar();
    await broker.fechar();
  }
});

test('MQTT: autenticação recusada rejeita sem vazar a senha', async () => {
  const broker = await criarBroker({ recusarAuth: true });
  const cliente = new ClienteMqtt({
    host: '127.0.0.1', porta: broker.porta,
    usuario: 'hub', senha: 'nao-pode-aparecer', timeoutMs: 3000,
  });
  try {
    await assert.rejects(cliente.conectar(), (erro) => {
      assert.match(erro.message, /usuário ou senha incorretos/);
      assert.ok(!erro.message.includes('nao-pode-aparecer'));
      return true;
    });
  } finally {
    await cliente.fechar();
    await broker.fechar();
  }
});

test('MQTT: tópico inválido e QoS 2 são recusados antes de enviar', async () => {
  const broker = await criarBroker();
  const cliente = await ClienteMqtt.conectar({
    host: '127.0.0.1', porta: broker.porta, timeoutMs: 3000,
  });
  try {
    await assert.rejects(cliente.publicar('casa/#', 'x'), /inválido/);
    await assert.rejects(cliente.publicar('casa/luz', 'x', { qos: 2 }), /QoS 0 e 1/);
    await assert.rejects(cliente.assinar('casa/#/luz', () => {}), /inválido/);
  } finally {
    await cliente.fechar();
    await broker.fechar();
  }
});

test('Zigbee2MQTT: listar dispositivos, comandar e ouvir estados', async () => {
  const publicacoes = [];
  const broker = await criarBroker({
    aoPublicar: (topico, payload) => publicacoes.push({ topico, payload }),
  });
  // Mensagem retida como o Zigbee2MQTT real publica em bridge/devices.
  broker.retidas.set('zigbee2mqtt/bridge/devices', {
    payload: Buffer.from(JSON.stringify([
      { friendly_name: 'Coordinator', type: 'Coordinator' },
      { friendly_name: 'Luz da sala', type: 'Router', supported: true },
    ])),
    qos: 1,
  });

  const z2m = new Zigbee2Mqtt({
    mqtt: { host: '127.0.0.1', porta: broker.porta, clientId: 'teste-z2m', timeoutMs: 3000 },
    timeoutMs: 3000,
  });
  try {
    const dispositivos = await z2m.listarDispositivos();
    assert.equal(dispositivos.length, 2);
    assert.equal(dispositivos[1].friendly_name, 'Luz da sala');

    const estadoRecebido = new Promise((resolver) => {
      z2m.ouvirEstados((evento) => {
        if (evento.dispositivo === 'Luz da sala') resolver(evento);
      });
    });
    await new Promise((r) => setTimeout(r, 50));

    await z2m.comandar('Luz da sala', { state: 'ON', brightness: 180 });
    const comando = publicacoes.find((p) => p.topico === 'zigbee2mqtt/Luz da sala/set');
    assert.ok(comando, 'comando deveria ter sido publicado no tópico /set');
    assert.deepEqual(JSON.parse(comando.payload), { state: 'ON', brightness: 180 });

    // Estado publicado pelo dispositivo (via outro cliente MQTT).
    const outro = await ClienteMqtt.conectar({
      host: '127.0.0.1', porta: broker.porta, clientId: 'teste-dispositivo', timeoutMs: 3000,
    });
    await outro.publicar('zigbee2mqtt/Luz da sala', { state: 'ON', brightness: 180 }, { qos: 1 });
    await outro.fechar();

    const evento = await comTimeout(estadoRecebido, 3000, 'estado do dispositivo');
    assert.deepEqual(evento.estado, { state: 'ON', brightness: 180 });

    await assert.rejects(z2m.comandar('nome/com/barra', { state: 'ON' }), /inválido/);
    await assert.rejects(z2m.comandar('Luz da sala', {}), /objeto não vazio/);
  } finally {
    await z2m.fechar();
    await broker.fechar();
  }
});

test('Zigbee2MQTT: sem bridge/devices, listar rejeita (nada fingido)', async () => {
  const broker = await criarBroker();
  const z2m = new Zigbee2Mqtt({
    mqtt: { host: '127.0.0.1', porta: broker.porta, timeoutMs: 3000 },
    timeoutMs: 400,
  });
  try {
    await assert.rejects(z2m.listarDispositivos(), /não publicou a lista/);
  } finally {
    await z2m.fechar();
    await broker.fechar();
  }
});
