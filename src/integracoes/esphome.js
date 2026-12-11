'use strict';

/**
 * Integração ESPHome (web_server REST) — Node puro, zero dependências.
 *
 * O componente `web_server` do ESPHome expõe, na rede local:
 *   GET  /                              página do dispositivo
 *   GET  /<tipo>/<id>                   estado da entidade (JSON quando disponível)
 *   POST /<tipo>/<id>/<acao>?params     comando (ex.: /switch/rele/turn_on,
 *                                       /light/luz/turn_on?brightness=128,
 *                                       /button/reiniciar/press)
 * Tipos comuns: switch, light, sensor, binary_sensor, text_sensor, cover,
 * fan, climate, number, select, button, lock, siren, valve.
 *
 * Honestidade: não existe endpoint oficial de listagem de entidades no
 * web_server. `listarEntidades()` portanto (a) consulta as entidades
 * configuradas pelo usuário, uma a uma, ou (b) sem configuração, faz parse
 * da página raiz procurando referências /<tipo>/<id> e devolve só o que
 * encontrou (pode ser lista vazia). Nada é inventado.
 *
 * Uso:
 *   const { ClienteESPHome } = require('./esphome');
 *   const esp = new ClienteESPHome({ host: '192.168.0.50' });
 *   await esp.saude();
 *   await esp.comandar('switch', 'rele_sala', 'turn_on');
 *   const estado = await esp.lerSensor('sensor', 'temperatura');
 */

const TIPOS_VALIDOS = new Set([
  'switch', 'light', 'sensor', 'binary_sensor', 'text_sensor', 'cover',
  'fan', 'climate', 'number', 'select', 'button', 'lock', 'siren',
  'valve', 'date', 'time', 'datetime', 'text',
]);

const PADRAO_SEGMENTO = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function validarSegmento(valor, nome) {
  const texto = String(valor == null ? '' : valor).trim();
  if (!PADRAO_SEGMENTO.test(texto)) {
    throw new Error(`ESPHome: ${nome} inválido: ${JSON.stringify(valor)}`);
  }
  return texto;
}

function validarTipo(tipo) {
  const texto = validarSegmento(tipo, 'tipo');
  if (!TIPOS_VALIDOS.has(texto)) {
    throw new Error(`ESPHome: tipo de entidade não suportado: ${JSON.stringify(tipo)}`);
  }
  return texto;
}

class ClienteESPHome {
  /**
   * @param {object} config
   * @param {string} config.host IP/hostname ou URL base (http://...).
   * @param {number} [config.porta=80] Porta do web_server (se host não tiver).
   * @param {number} [config.timeoutMs=5000]
   * @param {string} [config.usuario] Usuário do web_server (auth básica).
   * @param {string} [config.senha] Senha do web_server (auth básica).
   * @param {Array<{tipo:string,id:string,nome?:string}>} [config.entidades]
   *        Entidades configuradas pelo usuário para listarEntidades().
   */
  constructor(config = {}) {
    if (!config.host || typeof config.host !== 'string') {
      throw new Error('ESPHome: informe o host do dispositivo (IP ou hostname na rede local).');
    }
    const bruto = config.host.trim().replace(/\/+$/, '');
    const comEsquema = /^https?:\/\//i.test(bruto) ? bruto : `http://${bruto}`;
    const url = new URL(comEsquema);
    if (!url.port && config.porta) url.port = String(config.porta);
    this.baseUrl = url.toString().replace(/\/+$/, '');
    this.timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : 5000;
    this.entidadesConfiguradas = Array.isArray(config.entidades) ? config.entidades : [];
    this.cabecalhos = { Accept: 'application/json, text/html;q=0.8, */*;q=0.5' };
    if (config.usuario) {
      const credencial = Buffer.from(`${config.usuario}:${config.senha || ''}`).toString('base64');
      this.cabecalhos.Authorization = `Basic ${credencial}`;
    }
  }

  async _requisitar(caminho, { metodo = 'GET', params } = {}) {
    const url = new URL(this.baseUrl + caminho);
    if (params && typeof params === 'object') {
      for (const [chave, valor] of Object.entries(params)) {
        if (valor === undefined || valor === null) continue;
        url.searchParams.set(chave, String(valor));
      }
    }
    const controle = new AbortController();
    const temporizador = setTimeout(() => controle.abort(), this.timeoutMs);
    let resposta;
    try {
      resposta = await fetch(url, {
        method: metodo,
        headers: this.cabecalhos,
        signal: controle.signal,
        redirect: 'manual',
      });
    } catch (erro) {
      if (erro && erro.name === 'AbortError') {
        throw new Error(`ESPHome: timeout de ${this.timeoutMs}ms em ${metodo} ${url.pathname} (${this.baseUrl}).`);
      }
      throw new Error(`ESPHome: falha de rede em ${metodo} ${url.pathname} (${this.baseUrl}): ${erro.message}`);
    } finally {
      clearTimeout(temporizador);
    }
    const texto = await resposta.text().catch(() => '');
    let dados = texto;
    if (texto) {
      try { dados = JSON.parse(texto); } catch { /* mantém texto puro */ }
    }
    if (resposta.status >= 400) {
      const detalhe = typeof dados === 'string' ? dados.slice(0, 200) : JSON.stringify(dados).slice(0, 200);
      throw new Error(`ESPHome: HTTP ${resposta.status} em ${metodo} ${url.pathname}${detalhe ? ` — ${detalhe}` : ''}`);
    }
    return { status: resposta.status, dados, texto };
  }

  /** Verifica se o web_server responde na raiz. Lança erro se não responder. */
  async saude() {
    const inicio = Date.now();
    const { status } = await this._requisitar('/');
    return { ok: true, status, baseUrl: this.baseUrl, tempoMs: Date.now() - inicio };
  }

  /**
   * Lista entidades reais: as configuradas (consultando o estado de cada
   * uma) ou, sem configuração, as referências /<tipo>/<id> encontradas na
   * página raiz. Entidade configurada que falhar vem com `erro` preenchido,
   * sem derrubar a listagem inteira.
   */
  async listarEntidades() {
    if (this.entidadesConfiguradas.length > 0) {
      const resultado = [];
      for (const entidade of this.entidadesConfiguradas) {
        const tipo = validarTipo(entidade.tipo);
        const id = validarSegmento(entidade.id, 'id');
        const item = { tipo, id, nome: entidade.nome || id };
        try {
          item.estado = await this.lerSensor(tipo, id);
          item.ok = true;
        } catch (erro) {
          item.ok = false;
          item.erro = erro.message;
        }
        resultado.push(item);
      }
      return resultado;
    }
    const { texto } = await this._requisitar('/');
    const encontradas = new Map();
    const tipos = [...TIPOS_VALIDOS].join('|');
    const padrao = new RegExp(`(?:^|["'/\\s])(${tipos})/([A-Za-z0-9][A-Za-z0-9_-]*)`, 'g');
    let casamento;
    while ((casamento = padrao.exec(texto || '')) !== null) {
      const [, tipo, id] = casamento;
      encontradas.set(`${tipo}/${id}`, { tipo, id, nome: id });
    }
    return [...encontradas.values()];
  }

  /**
   * Envia comando real: POST /<tipo>/<id>/<acao> com params como query
   * (é assim que o web_server recebe brightness, position etc.).
   * Ex.: comandar('light', 'luz_sala', 'turn_on', { brightness: 200 })
   */
  async comandar(tipo, id, acao, params = {}) {
    const caminho = `/${validarTipo(tipo)}/${validarSegmento(id, 'id')}/${validarSegmento(acao, 'acao')}`;
    const { status, dados } = await this._requisitar(caminho, { metodo: 'POST', params });
    return { ok: true, status, resposta: dados };
  }

  /** Lê o estado real de uma entidade: GET /<tipo>/<id>. Lança erro se falhar. */
  async lerSensor(tipo, id) {
    const caminho = `/${validarTipo(tipo)}/${validarSegmento(id, 'id')}`;
    const { dados } = await this._requisitar(caminho);
    return dados;
  }

  /** Alias genérico de lerSensor para entidades que não são sensores. */
  async lerEntidade(tipo, id) {
    return this.lerSensor(tipo, id);
  }
}

function criarClienteESPHome(config) {
  return new ClienteESPHome(config);
}

module.exports = { ClienteESPHome, ESPHome: ClienteESPHome, criarClienteESPHome, TIPOS_VALIDOS };
