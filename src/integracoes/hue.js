'use strict';

/**
 * Integração local Philips Hue (bridge, API v1, zero dependências).
 *
 * O `username` é a chave gerada pela bridge no pareamento — quem guarda
 * é o usuário (config/env), nunca o código. Sem username, só `parear()`
 * funciona, e ele exige apertar o botão físico da bridge: se o botão
 * não foi pressionado, a bridge recusa (erro 101) e nós lançamos um
 * erro claro. Nada de pareamento fingido.
 */

function normalizarHost(host) {
  if (!host || typeof host !== 'string' || !host.trim()) {
    throw new TypeError('Hue: informe o host/IP da bridge (ex.: "192.168.0.60").');
  }
  let h = host.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(h)) h = 'http://' + h;
  let url;
  try {
    url = new URL(h);
  } catch {
    throw new TypeError(`Hue: host inválido: ${host}`);
  }
  if (url.username || url.password) {
    throw new TypeError('Hue: não coloque usuário/senha no host.');
  }
  return url.origin;
}

function validarId(id, rotulo) {
  const s = String(id);
  if (!/^[A-Za-z0-9_-]+$/.test(s)) {
    throw new TypeError(`Hue: ${rotulo} inválido: ${id}`);
  }
  return s;
}

function validarFaixa(nome, valor, min, max) {
  if (!Number.isInteger(valor) || valor < min || valor > max) {
    throw new RangeError(`Hue: ${nome} deve ser inteiro entre ${min} e ${max} (recebido: ${valor}).`);
  }
}

class Hue {
  /**
   * @param {{host: string, username?: string, timeoutMs?: number, fetchImpl?: Function}} opcoes
   *   username pode faltar apenas para chamar parear().
   */
  constructor({ host, username, timeoutMs = 5000, fetchImpl } = {}) {
    this.base = normalizarHost(host);
    this.username = username ? String(username).trim() : null;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new TypeError('Hue: timeoutMs deve ser positivo.');
    }
    this.timeoutMs = timeoutMs;
    this._fetch = fetchImpl || globalThis.fetch;
    if (typeof this._fetch !== 'function') {
      throw new Error('Hue: fetch indisponível (exige Node >= 18).');
    }
  }

  _exigirUsername() {
    if (!this.username) {
      throw new Error(
        'Hue: sem username configurado. Aperte o botão da bridge e chame parear() ' +
          'para gerar um, depois guarde-o na configuração do hub.'
      );
    }
    return encodeURIComponent(this.username);
  }

  async _requisitar(caminho, { metodo = 'GET', corpo } = {}) {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), this.timeoutMs);
    let resposta;
    try {
      resposta = await this._fetch(this.base + caminho, {
        method: metodo,
        headers: corpo !== undefined ? { 'content-type': 'application/json' } : undefined,
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
        signal: controle.signal,
      });
    } catch (e) {
      if (e && (e.name === 'AbortError' || controle.signal.aborted)) {
        const erro = new Error(
          `Hue ${this.base}: tempo esgotado após ${this.timeoutMs} ms em ${metodo} ${caminho}.`
        );
        erro.code = 'ETIMEDOUT';
        throw erro;
      }
      throw new Error(`Hue ${this.base}: falha de rede em ${metodo} ${caminho}: ${e.message}`, {
        cause: e,
      });
    } finally {
      clearTimeout(timer);
    }
    const texto = await resposta.text();
    let dados = null;
    if (texto) {
      try {
        dados = JSON.parse(texto);
      } catch {
        dados = null;
      }
    }
    if (!resposta.ok) {
      throw new Error(`Hue ${this.base}: HTTP ${resposta.status} em ${metodo} ${caminho}: ${texto.slice(0, 200)}`);
    }
    // A API v1 devolve erros como [{error:{type,address,description}}],
    // mesmo com HTTP 200.
    const erros = Array.isArray(dados) ? dados.filter((d) => d && d.error) : [];
    if (erros.length) {
      const primeiro = erros[0].error;
      const erro = new Error(
        `Hue ${this.base}: erro ${primeiro.type} em ${primeiro.address || caminho}: ${primeiro.description}`
      );
      erro.hueType = primeiro.type;
      erro.erros = erros.map((d) => d.error);
      throw erro;
    }
    return dados;
  }

  /**
   * Pareamento real: POST /api {devicetype}. Exige o botão físico da
   * bridge pressionado nos últimos ~30 s; sem isso a bridge responde
   * erro 101 e lançamos instrução clara. Em sucesso, guarda e devolve
   * o username gerado (o chamador persiste na configuração).
   */
  async parear(nomeApp = 'hub-casa-inteligente') {
    if (!nomeApp || typeof nomeApp !== 'string' || nomeApp.length > 40) {
      throw new TypeError('Hue.parear: nomeApp deve ser texto de até 40 caracteres.');
    }
    let dados;
    try {
      dados = await this._requisitar('/api', {
        metodo: 'POST',
        corpo: { devicetype: nomeApp },
      });
    } catch (e) {
      if (e.hueType === 101) {
        throw new Error(
          'Hue: botão da bridge não pressionado. Aperte o botão físico da bridge ' +
            'e tente parear de novo em até 30 segundos.',
          { cause: e }
        );
      }
      throw e;
    }
    const sucesso = Array.isArray(dados) ? dados.find((d) => d && d.success) : null;
    if (!sucesso || !sucesso.success.username) {
      throw new Error(`Hue ${this.base}: pareamento sem username na resposta da bridge.`);
    }
    this.username = sucesso.success.username;
    return this.username;
  }

  /** Atalho: pareia e devolve {username} pronto para salvar na config. */
  static async parear(opcoes) {
    const hue = new Hue(opcoes);
    const username = await hue.parear(opcoes && opcoes.nomeApp);
    return { username, host: hue.base };
  }

  _normalizarLuz(id, luz) {
    const st = (luz && luz.state) || {};
    return {
      id: String(id),
      nome: luz && luz.name ? luz.name : null,
      tipo: luz && luz.type ? luz.type : null,
      modelo: luz && luz.modelid ? luz.modelid : null,
      ligado: typeof st.on === 'boolean' ? st.on : null,
      brilho: typeof st.bri === 'number' ? st.bri : null, // 1–254
      hue: typeof st.hue === 'number' ? st.hue : null, // 0–65535
      sat: typeof st.sat === 'number' ? st.sat : null, // 0–254
      ct: typeof st.ct === 'number' ? st.ct : null, // 153–500 mired
      alcancavel: typeof st.reachable === 'boolean' ? st.reachable : null,
    };
  }

  /** Lista as luzes reais da bridge. */
  async listarLuzes() {
    const dados = await this._requisitar(`/api/${this._exigirUsername()}/lights`);
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
      throw new Error(`Hue ${this.base}: resposta inesperada ao listar luzes.`);
    }
    return Object.entries(dados).map(([id, luz]) => this._normalizarLuz(id, luz));
  }

  /** Estado atual de uma luz. */
  async estadoLuz(id) {
    const luzId = validarId(id, 'id da luz');
    const dados = await this._requisitar(`/api/${this._exigirUsername()}/lights/${luzId}`);
    return this._normalizarLuz(luzId, dados);
  }

  /**
   * Define o estado da luz e confirma relendo da bridge.
   * @param {string|number} id
   * @param {{on?: boolean, bri?: number, hue?: number, sat?: number, ct?: number}} estado
   */
  async definirLuz(id, estado = {}) {
    const luzId = validarId(id, 'id da luz');
    const corpo = {};
    if (estado.on !== undefined) {
      if (typeof estado.on !== 'boolean') throw new TypeError('Hue.definirLuz: "on" deve ser boolean.');
      corpo.on = estado.on;
    }
    if (estado.bri !== undefined) { validarFaixa('bri', estado.bri, 1, 254); corpo.bri = estado.bri; }
    if (estado.hue !== undefined) { validarFaixa('hue', estado.hue, 0, 65535); corpo.hue = estado.hue; }
    if (estado.sat !== undefined) { validarFaixa('sat', estado.sat, 0, 254); corpo.sat = estado.sat; }
    if (estado.ct !== undefined) { validarFaixa('ct', estado.ct, 153, 500); corpo.ct = estado.ct; }
    if (!Object.keys(corpo).length) {
      throw new TypeError('Hue.definirLuz: informe ao menos um de on, bri, hue, sat, ct.');
    }
    await this._requisitar(`/api/${this._exigirUsername()}/lights/${luzId}/state`, {
      metodo: 'PUT',
      corpo,
    });
    return this.estadoLuz(luzId);
  }

  /** Grupos/ambientes reais da bridge. */
  async listarGrupos() {
    const dados = await this._requisitar(`/api/${this._exigirUsername()}/groups`);
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
      throw new Error(`Hue ${this.base}: resposta inesperada ao listar grupos.`);
    }
    return Object.entries(dados).map(([id, grupo]) => ({
      id: String(id),
      nome: grupo && grupo.name ? grupo.name : null,
      tipo: grupo && grupo.type ? grupo.type : null,
      luzes: grupo && Array.isArray(grupo.lights) ? grupo.lights.map(String) : [],
      ligado:
        grupo && grupo.state && typeof grupo.state.any_on === 'boolean'
          ? grupo.state.any_on
          : null,
      todasLigadas:
        grupo && grupo.state && typeof grupo.state.all_on === 'boolean'
          ? grupo.state.all_on
          : null,
    }));
  }

  /** Configuração da bridge (valida também o username). */
  async config() {
    return this._requisitar(`/api/${this._exigirUsername()}/config`);
  }

  /**
   * Saúde da conexão. Não lança: {ok:false, erro} quando a bridge não
   * responde ou o username é recusado — estado honesto para a UI.
   */
  async saude() {
    try {
      const cfg = await this.config();
      return {
        ok: true,
        host: this.base,
        nome: cfg.name || null,
        modelo: cfg.modelid || null,
        versaoApi: cfg.apiversion || null,
        versaoSoftware: cfg.swversion || null,
      };
    } catch (e) {
      return { ok: false, host: this.base, erro: e.message };
    }
  }
}

function criarHue(opcoes) {
  return new Hue(opcoes);
}

module.exports = { Hue, criarHue };
