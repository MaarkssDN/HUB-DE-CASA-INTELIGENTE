'use strict';

/**
 * Integração Zigbee2MQTT sobre o cliente MQTT do hub.
 *
 * Protocolo real do Zigbee2MQTT:
 *  - lista de dispositivos: mensagem retida em `<base>/bridge/devices`
 *    (JSON com friendly_name, ieee_address, definition, supported...);
 *  - comando: publicar JSON em `<base>/<friendly_name>/set`
 *    (ex.: {"state":"ON","brightness":180});
 *  - estado: mensagens JSON em `<base>/<friendly_name>`.
 *
 * Nada é inventado: sem broker/Zigbee2MQTT respondendo, as operações
 * rejeitam com erro (timeout), nunca retornam sucesso fingido.
 */

const { ClienteMqtt } = require('./mqtt');

class Zigbee2Mqtt {
  /**
   * @param {object} opcoes
   * @param {ClienteMqtt} [opcoes.clienteMqtt] cliente já criado (conectado ou não)
   * @param {object} [opcoes.mqtt] opções para criar o ClienteMqtt (host, porta...)
   * @param {string} [opcoes.topicoBase='zigbee2mqtt']
   * @param {number} [opcoes.timeoutMs=10000]
   */
  constructor(opcoes = {}) {
    this.topicoBase = (opcoes.topicoBase || 'zigbee2mqtt').replace(/\/+$/, '');
    if (!this.topicoBase || this.topicoBase.includes('+') || this.topicoBase.includes('#')) {
      throw new Error('Zigbee2Mqtt: "topicoBase" inválido.');
    }
    this.timeoutMs = opcoes.timeoutMs || 10000;
    if (opcoes.clienteMqtt) {
      this.cliente = opcoes.clienteMqtt;
      this._clienteProprio = false;
    } else if (opcoes.mqtt) {
      this.cliente = new ClienteMqtt(opcoes.mqtt);
      this._clienteProprio = true;
    } else {
      throw new Error('Zigbee2Mqtt: informe "clienteMqtt" ou opções "mqtt" (host do broker).');
    }
  }

  /** Conecta ao broker MQTT, se ainda não estiver conectado. */
  async conectar() {
    if (!this.cliente.conectado) await this.cliente.conectar();
    return this;
  }

  /** Fecha a conexão MQTT apenas se ela foi criada por esta instância. */
  async fechar() {
    if (this._clienteProprio) await this.cliente.fechar();
  }

  /**
   * Lista os dispositivos reais publicados pelo Zigbee2MQTT em
   * `<base>/bridge/devices`. Rejeita se nada chegar dentro do timeout.
   * @returns {Promise<Array<object>>} itens como publicados (friendly_name etc.)
   */
  async listarDispositivos(opcoes = {}) {
    await this.conectar();
    const timeoutMs = opcoes.timeoutMs || this.timeoutMs;
    const topico = `${this.topicoBase}/bridge/devices`;
    return new Promise((resolver, rejeitar) => {
      let assinatura = null;
      let encerrado = false;
      const encerrar = async (acao) => {
        if (encerrado) return;
        encerrado = true;
        clearTimeout(temporizador);
        if (assinatura) {
          try { await this.cliente.desassinar(assinatura); } catch { /* já encerrando */ }
        }
        acao();
      };
      const temporizador = setTimeout(() => {
        encerrar(() => rejeitar(new Error(
          `Zigbee2MQTT não publicou a lista de dispositivos em "${topico}" `
          + `dentro de ${timeoutMs} ms. Verifique se ele está rodando e `
          + 'conectado ao mesmo broker MQTT.',
        )));
      }, timeoutMs);

      this.cliente.assinar(topico, (mensagem) => {
        let dispositivos;
        try {
          dispositivos = JSON.parse(mensagem.texto);
        } catch {
          encerrar(() => rejeitar(new Error(
            `Zigbee2MQTT publicou JSON inválido em "${topico}".`,
          )));
          return;
        }
        if (!Array.isArray(dispositivos)) {
          encerrar(() => rejeitar(new Error(
            `Zigbee2MQTT publicou formato inesperado em "${topico}" (esperado uma lista).`,
          )));
          return;
        }
        encerrar(() => resolver(dispositivos));
      }, { qos: 1 }).then((a) => {
        assinatura = a;
        if (encerrado) this.cliente.desassinar(a).catch(() => {});
      }).catch((erro) => {
        encerrar(() => rejeitar(erro));
      });
    });
  }

  /**
   * Envia um comando real ao dispositivo:
   * publica JSON em `<base>/<friendlyName>/set` com QoS 1 (aguarda PUBACK).
   * Ex.: comandar('Luz da sala', { state: 'ON', brightness: 180 })
   * A confirmação de estado vem depois, via ouvirEstados().
   */
  async comandar(friendlyName, comando) {
    if (typeof friendlyName !== 'string' || friendlyName.trim() === ''
      || friendlyName.includes('/') || friendlyName.includes('+')
      || friendlyName.includes('#')) {
      throw new Error(`Zigbee2Mqtt: nome de dispositivo inválido: ${friendlyName}`);
    }
    if (!comando || typeof comando !== 'object' || Array.isArray(comando)
      || Object.keys(comando).length === 0) {
      throw new Error('Zigbee2Mqtt.comandar: comando deve ser um objeto não vazio, ex.: { state: "ON" }.');
    }
    await this.conectar();
    const topico = `${this.topicoBase}/${friendlyName}/set`;
    await this.cliente.publicar(topico, JSON.stringify(comando), { qos: 1 });
    return { topico, comando };
  }

  /**
   * Ouve os estados reais publicados em `<base>/<friendly_name>`.
   * Callback recebe {dispositivo, estado, texto, retain}; `estado` é o
   * JSON já interpretado (ou null se a mensagem não for JSON).
   * Retorna uma função assíncrona para parar de ouvir.
   */
  async ouvirEstados(callback) {
    if (typeof callback !== 'function') {
      throw new Error('Zigbee2Mqtt.ouvirEstados: callback é obrigatório.');
    }
    await this.conectar();
    const assinatura = await this.cliente.assinar(`${this.topicoBase}/+`, (mensagem) => {
      const dispositivo = mensagem.topico.slice(this.topicoBase.length + 1);
      if (!dispositivo || dispositivo.includes('/')) return;
      let estado = null;
      try { estado = JSON.parse(mensagem.texto); } catch { estado = null; }
      callback({
        dispositivo,
        estado,
        texto: mensagem.texto,
        retain: mensagem.retain,
      });
    }, { qos: 1 });
    return async () => { await this.cliente.desassinar(assinatura); };
  }

  /**
   * Ouve a disponibilidade de um dispositivo
   * (`<base>/<friendly_name>/availability`, payload "online"/"offline"
   * ou JSON {"state":"online"} conforme a configuração do Zigbee2MQTT).
   * Retorna função assíncrona para parar de ouvir.
   */
  async ouvirDisponibilidade(friendlyName, callback) {
    if (typeof callback !== 'function') {
      throw new Error('Zigbee2Mqtt.ouvirDisponibilidade: callback é obrigatório.');
    }
    await this.conectar();
    const topico = `${this.topicoBase}/${friendlyName}/availability`;
    const assinatura = await this.cliente.assinar(topico, (mensagem) => {
      let estado = mensagem.texto.trim();
      try {
        const json = JSON.parse(mensagem.texto);
        if (json && typeof json.state === 'string') estado = json.state;
      } catch { /* payload texto puro, como publicado */ }
      callback({ dispositivo: friendlyName, disponibilidade: estado, texto: mensagem.texto });
    }, { qos: 1 });
    return async () => { await this.cliente.desassinar(assinatura); };
  }
}

module.exports = { Zigbee2Mqtt };
