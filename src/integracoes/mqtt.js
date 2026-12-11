'use strict';

/**
 * Cliente MQTT 3.1.1 mínimo e real, sem dependências (net/tls do Node).
 *
 * Suporta: CONNECT (usuário/senha, TLS), PUBLISH QoS 0 e 1 (com PUBACK),
 * SUBSCRIBE/UNSUBSCRIBE, PINGREQ/PINGRESP (keepalive), DISCONNECT e
 * remontagem de pacotes fragmentados ou agrupados no fluxo TCP.
 * Não suporta QoS 2 nem sessão persistente — quem precisar disso deve
 * usar um broker/cliente completo; aqui nada é fingido.
 *
 * A senha nunca é registrada em log nem incluída em mensagens de erro.
 */

const net = require('node:net');
const tls = require('node:tls');
const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');

const TIPO = {
  CONNECT: 1, CONNACK: 2, PUBLISH: 3, PUBACK: 4,
  SUBSCRIBE: 8, SUBACK: 9, UNSUBSCRIBE: 10, UNSUBACK: 11,
  PINGREQ: 12, PINGRESP: 13, DISCONNECT: 14,
};

const MOTIVOS_CONNACK = {
  1: 'versão de protocolo recusada pelo broker',
  2: 'clientId recusado pelo broker',
  3: 'broker indisponível',
  4: 'usuário ou senha incorretos',
  5: 'não autorizado pelo broker',
};

function codificarComprimentoRestante(n) {
  const bytes = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    bytes.push(b);
  } while (n > 0);
  return Buffer.from(bytes);
}

function codificarTexto(texto) {
  const dados = Buffer.from(String(texto), 'utf8');
  if (dados.length > 0xffff) throw new Error('Texto MQTT excede 65535 bytes.');
  const cabecalho = Buffer.alloc(2);
  cabecalho.writeUInt16BE(dados.length, 0);
  return Buffer.concat([cabecalho, dados]);
}

function pacote(tipo, flags, corpo) {
  return Buffer.concat([
    Buffer.from([(tipo << 4) | (flags & 0x0f)]),
    codificarComprimentoRestante(corpo.length),
    corpo,
  ]);
}

function validarTopicoPublicacao(topico) {
  if (typeof topico !== 'string' || topico.length === 0) {
    throw new Error('Tópico MQTT de publicação deve ser um texto não vazio.');
  }
  if (topico.includes('+') || topico.includes('#') || topico.includes('\0')) {
    throw new Error(`Tópico MQTT de publicação inválido: ${topico}`);
  }
}

function validarFiltroTopico(filtro) {
  if (typeof filtro !== 'string' || filtro.length === 0) {
    throw new Error('Filtro de tópico MQTT deve ser um texto não vazio.');
  }
  const niveis = filtro.split('/');
  niveis.forEach((nivel, i) => {
    if (nivel.includes('#') && (nivel !== '#' || i !== niveis.length - 1)) {
      throw new Error(`Filtro de tópico MQTT inválido: ${filtro}`);
    }
    if (nivel.includes('+') && nivel !== '+') {
      throw new Error(`Filtro de tópico MQTT inválido: ${filtro}`);
    }
  });
}

/** Verdadeiro se `topico` casa com o filtro MQTT (curingas + e #). */
function topicoCorresponde(filtro, topico) {
  const f = filtro.split('/');
  const t = topico.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

class ClienteMqtt extends EventEmitter {
  /**
   * @param {object} opcoes
   * @param {string} opcoes.host
   * @param {number} [opcoes.porta] padrão 1883 (8883 com TLS)
   * @param {string} [opcoes.usuario]
   * @param {string} [opcoes.senha]
   * @param {string} [opcoes.clientId]
   * @param {boolean} [opcoes.usarTls]
   * @param {boolean} [opcoes.rejeitarCertificadoInvalido=true]
   * @param {number} [opcoes.keepAliveSegundos=60] 0 desativa
   * @param {number} [opcoes.timeoutMs=10000]
   */
  constructor(opcoes = {}) {
    super();
    if (!opcoes.host || typeof opcoes.host !== 'string') {
      throw new Error('ClienteMqtt: "host" é obrigatório.');
    }
    this.host = opcoes.host;
    this.usarTls = Boolean(opcoes.usarTls);
    this.porta = opcoes.porta || (this.usarTls ? 8883 : 1883);
    this.usuario = opcoes.usuario;
    this.senha = opcoes.senha;
    this.clientId = opcoes.clientId
      || `hub-casa-${crypto.randomBytes(6).toString('hex')}`;
    this.rejeitarCertificadoInvalido = opcoes.rejeitarCertificadoInvalido !== false;
    this.keepAliveSegundos = opcoes.keepAliveSegundos === undefined
      ? 60 : opcoes.keepAliveSegundos;
    this.timeoutMs = opcoes.timeoutMs || 10000;

    this._socket = null;
    this._buffer = Buffer.alloc(0);
    this._conectado = false;
    this._fechando = false;
    this._proximoId = 1;
    this._pendentes = new Map(); // id -> {resolver, rejeitar, tipo}
    this._assinaturas = []; // {filtro, callback}
    this._temporizadorKeepAlive = null;
    this._aguardandoPing = false;
  }

  get conectado() { return this._conectado; }

  /** Atalho: cria o cliente e já conecta. */
  static async conectar(opcoes) {
    const cliente = new ClienteMqtt(opcoes);
    await cliente.conectar();
    return cliente;
  }

  conectar() {
    if (this._conectado) return Promise.resolve(this);
    if (this._socket) return Promise.reject(new Error('ClienteMqtt: conexão já em andamento.'));
    this._fechando = false;

    return new Promise((resolver, rejeitar) => {
      let resolvido = false;
      const falhar = (erro) => {
        if (!resolvido) { resolvido = true; rejeitar(erro); }
      };
      const temporizador = setTimeout(() => {
        falhar(new Error(`Tempo esgotado conectando ao broker MQTT ${this.host}:${this.porta}.`));
        if (this._socket) this._socket.destroy();
      }, this.timeoutMs);

      const aoConectarTransporte = () => {
        this._enviarConnect();
      };

      this._socket = this.usarTls
        ? tls.connect({
          host: this.host,
          port: this.porta,
          servername: this.host,
          rejectUnauthorized: this.rejeitarCertificadoInvalido,
        }, aoConectarTransporte)
        : net.connect({ host: this.host, port: this.porta }, aoConectarTransporte);

      this._socket.on('data', (dados) => {
        try {
          this._receber(dados, (erroConnack) => {
            clearTimeout(temporizador);
            if (erroConnack) { falhar(erroConnack); this._socket.destroy(); return; }
            if (!resolvido) { resolvido = true; resolver(this); }
          });
        } catch (erro) {
          clearTimeout(temporizador);
          falhar(erro);
          this.emit('erro', erro);
          this._socket.destroy();
        }
      });

      this._socket.on('error', (erro) => {
        clearTimeout(temporizador);
        const limpo = new Error(`Erro na conexão MQTT com ${this.host}:${this.porta}: ${erro.message}`);
        falhar(limpo);
        if (this._conectado) this.emit('erro', limpo);
      });

      this._socket.on('close', () => {
        clearTimeout(temporizador);
        const estavaConectado = this._conectado;
        this._conectado = false;
        this._pararKeepAlive();
        const erro = new Error('Conexão MQTT encerrada.');
        for (const pendente of this._pendentes.values()) pendente.rejeitar(erro);
        this._pendentes.clear();
        if (!resolvido) falhar(erro);
        this._socket = null;
        if (estavaConectado || this._fechando) this.emit('fechado');
      });
    });
  }

  _enviarConnect() {
    let flags = 0x02; // sessão limpa
    if (this.usuario !== undefined) flags |= 0x80;
    if (this.senha !== undefined) flags |= 0x40;
    const keepAlive = Buffer.alloc(2);
    keepAlive.writeUInt16BE(Math.min(this.keepAliveSegundos, 0xffff), 0);
    const partes = [
      codificarTexto('MQTT'),
      Buffer.from([4, flags]),
      keepAlive,
      codificarTexto(this.clientId),
    ];
    if (this.usuario !== undefined) partes.push(codificarTexto(this.usuario));
    if (this.senha !== undefined) partes.push(codificarTexto(this.senha));
    this._escrever(pacote(TIPO.CONNECT, 0, Buffer.concat(partes)));
  }

  _escrever(dados) {
    if (!this._socket || this._socket.destroyed) {
      throw new Error('Cliente MQTT não está conectado.');
    }
    this._socket.write(dados);
  }

  _novoId() {
    const id = this._proximoId;
    this._proximoId = this._proximoId >= 0xffff ? 1 : this._proximoId + 1;
    return id;
  }

  _aguardarResposta(id, tipo, descricao) {
    return new Promise((resolver, rejeitar) => {
      const temporizador = setTimeout(() => {
        this._pendentes.delete(id);
        rejeitar(new Error(`Tempo esgotado aguardando ${descricao} do broker MQTT.`));
      }, this.timeoutMs);
      this._pendentes.set(id, {
        tipo,
        resolver: (valor) => { clearTimeout(temporizador); resolver(valor); },
        rejeitar: (erro) => { clearTimeout(temporizador); rejeitar(erro); },
      });
    });
  }

  /**
   * Publica uma mensagem. QoS 1 só resolve após o PUBACK do broker.
   * @param {string} topico
   * @param {string|Buffer|object} payload objeto é serializado em JSON
   * @param {{qos?:0|1, retain?:boolean}} [opcoes]
   */
  async publicar(topico, payload, opcoes = {}) {
    validarTopicoPublicacao(topico);
    const qos = opcoes.qos || 0;
    if (qos !== 0 && qos !== 1) {
      throw new Error('ClienteMqtt suporta apenas QoS 0 e 1.');
    }
    if (!this._conectado) throw new Error('Cliente MQTT não está conectado.');
    let corpoPayload;
    if (Buffer.isBuffer(payload)) corpoPayload = payload;
    else if (typeof payload === 'string') corpoPayload = Buffer.from(payload, 'utf8');
    else if (payload === undefined || payload === null) corpoPayload = Buffer.alloc(0);
    else corpoPayload = Buffer.from(JSON.stringify(payload), 'utf8');

    const flags = (qos << 1) | (opcoes.retain ? 0x01 : 0);
    const partes = [codificarTexto(topico)];
    let id = null;
    if (qos === 1) {
      id = this._novoId();
      const idBuf = Buffer.alloc(2);
      idBuf.writeUInt16BE(id, 0);
      partes.push(idBuf);
    }
    partes.push(corpoPayload);
    const confirmacao = qos === 1
      ? this._aguardarResposta(id, TIPO.PUBACK, 'PUBACK') : null;
    this._escrever(pacote(TIPO.PUBLISH, flags, Buffer.concat(partes)));
    if (confirmacao) await confirmacao;
  }

  /**
   * Assina um filtro de tópico. Resolve após o SUBACK; rejeita se o
   * broker recusar (código 0x80). Callback recebe
   * {topico, payload:Buffer, texto, qos, retain}.
   */
  async assinar(filtro, callback, opcoes = {}) {
    validarFiltroTopico(filtro);
    if (typeof callback !== 'function') {
      throw new Error('ClienteMqtt.assinar: callback é obrigatório.');
    }
    const qos = opcoes.qos === undefined ? 1 : opcoes.qos;
    if (qos !== 0 && qos !== 1) throw new Error('ClienteMqtt suporta apenas QoS 0 e 1.');
    if (!this._conectado) throw new Error('Cliente MQTT não está conectado.');

    const assinatura = { filtro, callback };
    this._assinaturas.push(assinatura);
    const id = this._novoId();
    const idBuf = Buffer.alloc(2);
    idBuf.writeUInt16BE(id, 0);
    const corpo = Buffer.concat([idBuf, codificarTexto(filtro), Buffer.from([qos])]);
    try {
      const confirmacao = this._aguardarResposta(id, TIPO.SUBACK, 'SUBACK');
      this._escrever(pacote(TIPO.SUBSCRIBE, 0x02, corpo));
      const concedido = await confirmacao;
      if (concedido === 0x80) {
        throw new Error(`Broker MQTT recusou a assinatura de "${filtro}".`);
      }
    } catch (erro) {
      this._assinaturas = this._assinaturas.filter((a) => a !== assinatura);
      throw erro;
    }
    return assinatura;
  }

  /** Remove uma assinatura feita com assinar() (objeto retornado ou filtro+callback). */
  async desassinar(assinaturaOuFiltro, callback) {
    const alvo = typeof assinaturaOuFiltro === 'string'
      ? this._assinaturas.find((a) => a.filtro === assinaturaOuFiltro
        && (!callback || a.callback === callback))
      : assinaturaOuFiltro;
    if (!alvo) return false;
    this._assinaturas = this._assinaturas.filter((a) => a !== alvo);
    const aindaAssinado = this._assinaturas.some((a) => a.filtro === alvo.filtro);
    if (!aindaAssinado && this._conectado) {
      const id = this._novoId();
      const idBuf = Buffer.alloc(2);
      idBuf.writeUInt16BE(id, 0);
      const corpo = Buffer.concat([idBuf, codificarTexto(alvo.filtro)]);
      const confirmacao = this._aguardarResposta(id, TIPO.UNSUBACK, 'UNSUBACK');
      this._escrever(pacote(TIPO.UNSUBSCRIBE, 0x02, corpo));
      await confirmacao;
    }
    return true;
  }

  /** Envia DISCONNECT e encerra o socket. */
  fechar() {
    if (!this._socket) return Promise.resolve();
    this._fechando = true;
    const socket = this._socket;
    return new Promise((resolver) => {
      const temporizador = setTimeout(() => {
        socket.destroy();
        resolver();
      }, 2000);
      socket.once('close', () => { clearTimeout(temporizador); resolver(); });
      try {
        if (this._conectado) socket.write(pacote(TIPO.DISCONNECT, 0, Buffer.alloc(0)));
      } catch { /* socket já caído: o fechamento abaixo resolve */ }
      socket.end();
    });
  }

  _iniciarKeepAlive() {
    this._pararKeepAlive();
    if (!this.keepAliveSegundos) return;
    const intervalo = Math.max(1000, (this.keepAliveSegundos * 1000) / 2);
    this._temporizadorKeepAlive = setInterval(() => {
      if (!this._conectado || !this._socket) return;
      if (this._aguardandoPing) {
        const erro = new Error('Broker MQTT não respondeu ao PINGREQ (keepalive).');
        this.emit('erro', erro);
        this._socket.destroy();
        return;
      }
      this._aguardandoPing = true;
      try {
        this._escrever(pacote(TIPO.PINGREQ, 0, Buffer.alloc(0)));
      } catch (erro) {
        this.emit('erro', erro);
      }
    }, intervalo);
    if (this._temporizadorKeepAlive.unref) this._temporizadorKeepAlive.unref();
  }

  _pararKeepAlive() {
    if (this._temporizadorKeepAlive) clearInterval(this._temporizadorKeepAlive);
    this._temporizadorKeepAlive = null;
    this._aguardandoPing = false;
  }

  _receber(dados, aoConnack) {
    this._buffer = Buffer.concat([this._buffer, dados]);
    for (;;) {
      if (this._buffer.length < 2) return;
      // Comprimento restante: inteiro variável de 1 a 4 bytes.
      let multiplicador = 1;
      let restante = 0;
      let pos = 1;
      let completo = false;
      while (pos < this._buffer.length && pos <= 4) {
        const byte = this._buffer[pos++];
        restante += (byte & 0x7f) * multiplicador;
        multiplicador *= 128;
        if ((byte & 0x80) === 0) { completo = true; break; }
        if (pos > 4) throw new Error('Pacote MQTT malformado: comprimento restante inválido.');
      }
      if (!completo) return; // aguardando mais bytes do cabeçalho
      if (this._buffer.length < pos + restante) return; // pacote fragmentado
      const cabecalho = this._buffer[0];
      const corpo = this._buffer.subarray(pos, pos + restante);
      this._buffer = this._buffer.subarray(pos + restante);
      this._processarPacote(cabecalho >> 4, cabecalho & 0x0f, corpo, aoConnack);
    }
  }

  _processarPacote(tipo, flags, corpo, aoConnack) {
    switch (tipo) {
      case TIPO.CONNACK: {
        if (corpo.length < 2) throw new Error('CONNACK malformado do broker MQTT.');
        const codigo = corpo[1];
        if (codigo !== 0) {
          aoConnack(new Error(
            `Broker MQTT recusou a conexão: ${MOTIVOS_CONNACK[codigo] || `código ${codigo}`}.`,
          ));
          return;
        }
        this._conectado = true;
        this._iniciarKeepAlive();
        this.emit('conectado');
        aoConnack(null);
        return;
      }
      case TIPO.PUBLISH: {
        const qos = (flags >> 1) & 0x03;
        if (qos === 2) throw new Error('Mensagem MQTT QoS 2 recebida: não suportado por este cliente.');
        if (corpo.length < 2) throw new Error('PUBLISH malformado do broker MQTT.');
        const tamTopico = corpo.readUInt16BE(0);
        if (corpo.length < 2 + tamTopico) throw new Error('PUBLISH malformado do broker MQTT.');
        const topico = corpo.subarray(2, 2 + tamTopico).toString('utf8');
        let pos = 2 + tamTopico;
        let id = null;
        if (qos === 1) {
          if (corpo.length < pos + 2) throw new Error('PUBLISH QoS 1 malformado do broker MQTT.');
          id = corpo.readUInt16BE(pos);
          pos += 2;
        }
        const payload = Buffer.from(corpo.subarray(pos));
        if (qos === 1) {
          const idBuf = Buffer.alloc(2);
          idBuf.writeUInt16BE(id, 0);
          this._escrever(pacote(TIPO.PUBACK, 0, idBuf));
        }
        const mensagem = {
          topico,
          payload,
          texto: payload.toString('utf8'),
          qos,
          retain: Boolean(flags & 0x01),
        };
        this.emit('mensagem', mensagem);
        for (const assinatura of [...this._assinaturas]) {
          if (topicoCorresponde(assinatura.filtro, topico)) {
            try {
              assinatura.callback(mensagem);
            } catch (erro) {
              this.emit('erro', erro);
            }
          }
        }
        return;
      }
      case TIPO.PUBACK:
      case TIPO.UNSUBACK: {
        if (corpo.length < 2) throw new Error('Confirmação MQTT malformada do broker.');
        const pendente = this._pendentes.get(corpo.readUInt16BE(0));
        if (pendente && pendente.tipo === tipo) {
          this._pendentes.delete(corpo.readUInt16BE(0));
          pendente.resolver();
        }
        return;
      }
      case TIPO.SUBACK: {
        if (corpo.length < 3) throw new Error('SUBACK malformado do broker MQTT.');
        const id = corpo.readUInt16BE(0);
        const pendente = this._pendentes.get(id);
        if (pendente && pendente.tipo === TIPO.SUBACK) {
          this._pendentes.delete(id);
          pendente.resolver(corpo[2]);
        }
        return;
      }
      case TIPO.PINGRESP:
        this._aguardandoPing = false;
        return;
      default:
        throw new Error(`Pacote MQTT inesperado do broker (tipo ${tipo}).`);
    }
  }
}

module.exports = { ClienteMqtt, topicoCorresponde };
