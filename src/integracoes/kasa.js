'use strict';

/**
 * Integração TP-Link Kasa (protocolo local, porta 9999) — Node puro.
 *
 * Dispositivos Kasa (tomadas, lâmpadas, interruptores) aceitam comandos
 * JSON cifrados com XOR de chave rolante (chave inicial 171), precedidos
 * de um cabeçalho de 4 bytes com o tamanho (big-endian), via TCP na
 * porta 9999 da rede local. Sem nuvem, sem conta, sem dependências.
 *
 * Comandos usados:
 *   {"system":{"get_sysinfo":{}}}                 informações e estado do relé
 *   {"emeter":{"get_realtime":{}}}                energia medida (modelos com medição)
 *   {"system":{"set_relay_state":{"state":1|0}}}  ligar/desligar o relé
 *
 * Uso:
 *   const { ClienteKasa } = require('./kasa');
 *   const tomada = new ClienteKasa({ host: '192.168.0.60' });
 *   const info = await tomada.info();
 *   await tomada.ligar();
 *   const energia = await tomada.energia(); // lança erro se o modelo não mede
 */

const net = require('node:net');

const CHAVE_INICIAL = 171;
const PORTA_PADRAO = 9999;
const TAMANHO_MAXIMO = 1024 * 1024; // 1 MiB: resposta Kasa é pequena; acima disso é erro.

/**
 * Cifra texto/Buffer com o XOR rolante do Kasa.
 * Com `comCabecalho` (padrão), prefixa o tamanho em 4 bytes big-endian,
 * pronto para enviar no socket.
 */
function criptografar(entrada, { comCabecalho = true } = {}) {
  const puro = Buffer.isBuffer(entrada) ? entrada : Buffer.from(String(entrada), 'utf8');
  const cifrado = Buffer.alloc(puro.length);
  let chave = CHAVE_INICIAL;
  for (let i = 0; i < puro.length; i++) {
    const byte = puro[i] ^ chave;
    cifrado[i] = byte;
    chave = byte;
  }
  if (!comCabecalho) return cifrado;
  const cabecalho = Buffer.alloc(4);
  cabecalho.writeUInt32BE(cifrado.length, 0);
  return Buffer.concat([cabecalho, cifrado]);
}

/**
 * Decifra um Buffer cifrado do Kasa. Aceita com ou sem o cabeçalho de
 * 4 bytes (detectado comparando o tamanho declarado com o recebido).
 */
function descriptografar(entrada) {
  let cifrado = Buffer.isBuffer(entrada) ? entrada : Buffer.from(entrada);
  if (cifrado.length >= 4 && cifrado.readUInt32BE(0) === cifrado.length - 4) {
    cifrado = cifrado.subarray(4);
  }
  const puro = Buffer.alloc(cifrado.length);
  let chave = CHAVE_INICIAL;
  for (let i = 0; i < cifrado.length; i++) {
    puro[i] = cifrado[i] ^ chave;
    chave = cifrado[i];
  }
  return puro;
}

class ClienteKasa {
  /**
   * @param {object} config
   * @param {string} config.host IP/hostname do dispositivo na rede local.
   * @param {number} [config.porta=9999]
   * @param {number} [config.timeoutMs=5000]
   */
  constructor(config = {}) {
    if (!config.host || typeof config.host !== 'string') {
      throw new Error('Kasa: informe o host do dispositivo (IP ou hostname na rede local).');
    }
    this.host = config.host.trim();
    this.porta = Number(config.porta) > 0 ? Number(config.porta) : PORTA_PADRAO;
    this.timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : 5000;
  }

  /**
   * Envia um comando JSON e devolve a resposta já decifrada e parseada.
   * Lança erro em timeout, falha de rede, resposta inválida ou truncada.
   */
  enviar(comando) {
    const carga = criptografar(JSON.stringify(comando));
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.porta });
      let recebido = Buffer.alloc(0);
      let encerrado = false;
      const terminar = (erro, valor) => {
        if (encerrado) return;
        encerrado = true;
        clearTimeout(temporizador);
        socket.destroy();
        if (erro) reject(erro);
        else resolve(valor);
      };
      const temporizador = setTimeout(() => {
        terminar(new Error(`Kasa: timeout de ${this.timeoutMs}ms aguardando resposta de ${this.host}:${this.porta}.`));
      }, this.timeoutMs);

      socket.on('connect', () => socket.write(carga));
      socket.on('data', (trecho) => {
        recebido = Buffer.concat([recebido, trecho]);
        if (recebido.length > TAMANHO_MAXIMO + 4) {
          terminar(new Error('Kasa: resposta maior que o esperado; conexão encerrada.'));
          return;
        }
        if (recebido.length < 4) return;
        const tamanho = recebido.readUInt32BE(0);
        if (tamanho > TAMANHO_MAXIMO) {
          terminar(new Error(`Kasa: tamanho de resposta inválido (${tamanho} bytes).`));
          return;
        }
        if (recebido.length - 4 < tamanho) return; // aguarda o restante
        const texto = descriptografar(recebido.subarray(4, 4 + tamanho)).toString('utf8');
        try {
          terminar(null, JSON.parse(texto));
        } catch {
          terminar(new Error(`Kasa: resposta não é JSON válido: ${texto.slice(0, 200)}`));
        }
      });
      socket.on('error', (erro) => {
        terminar(new Error(`Kasa: falha de rede com ${this.host}:${this.porta}: ${erro.message}`));
      });
      socket.on('close', () => {
        if (!encerrado) {
          terminar(new Error(`Kasa: conexão fechada por ${this.host}:${this.porta} sem resposta completa.`));
        }
      });
    });
  }

  /** Extrai a seção da resposta e transforma err_code != 0 em erro lançado. */
  _secao(resposta, modulo, comando) {
    const secao = resposta && resposta[modulo] && resposta[modulo][comando];
    if (!secao || typeof secao !== 'object') {
      throw new Error(`Kasa: resposta sem ${modulo}.${comando}: ${JSON.stringify(resposta).slice(0, 200)}`);
    }
    if (secao.err_code) {
      throw new Error(`Kasa: dispositivo retornou err_code ${secao.err_code} em ${modulo}.${comando}.`);
    }
    return secao;
  }

  /** Informações reais do dispositivo (modelo, alias, relay_state etc.). */
  async info() {
    const resposta = await this.enviar({ system: { get_sysinfo: {} } });
    return this._secao(resposta, 'system', 'get_sysinfo');
  }

  /** Saúde = conseguir ler o sysinfo de verdade. Lança erro se não responder. */
  async saude() {
    const inicio = Date.now();
    const info = await this.info();
    return { ok: true, host: this.host, porta: this.porta, tempoMs: Date.now() - inicio, info };
  }

  /**
   * Energia medida em tempo real (voltage_mv, current_ma, power_mw,
   * total_wh nos modelos com medição). Modelo sem medição retorna
   * err_code e aqui isso vira erro — nunca um número inventado.
   */
  async energia() {
    const resposta = await this.enviar({ emeter: { get_realtime: {} } });
    return this._secao(resposta, 'emeter', 'get_realtime');
  }

  /** Liga (true) ou desliga (false) o relé. Lança erro se o dispositivo recusar. */
  async definirRele(ligado) {
    const estado = ligado ? 1 : 0;
    const resposta = await this.enviar({ system: { set_relay_state: { state: estado } } });
    this._secao(resposta, 'system', 'set_relay_state');
    return { ok: true, ligado: Boolean(ligado) };
  }

  async ligar() {
    return this.definirRele(true);
  }

  async desligar() {
    return this.definirRele(false);
  }
}

function criarClienteKasa(config) {
  return new ClienteKasa(config);
}

module.exports = {
  ClienteKasa,
  Kasa: ClienteKasa,
  criarClienteKasa,
  criptografar,
  descriptografar,
  CHAVE_INICIAL,
  PORTA_PADRAO,
};
