'use strict';

/**
 * Integração local Shelly (zero dependências, Node >= 18).
 *
 * - Geração 2+: RPC HTTP em POST /rpc (Switch.Set, Switch.GetStatus,
 *   Sys.GetStatus).
 * - Geração 1: REST em GET /relay/:canal?turn=on|off e GET /status.
 *
 * A geração é detectada de verdade: tenta o RPC Gen2 e, se o aparelho
 * responder que não conhece o método/rota, cai para a API Gen1. Se as
 * duas falharem, o erro é lançado — nunca um estado inventado.
 *
 * Energia só é reportada quando o aparelho mede: `potenciaW` (W) e
 * `energiaKwh` vêm de apower/aenergy (Gen2) ou meters (Gen1); quando o
 * modelo não mede, os campos vêm `null` (sem estimativa).
 */

function normalizarHost(host) {
  if (!host || typeof host !== 'string' || !host.trim()) {
    throw new TypeError('Shelly: informe o host/IP do aparelho (ex.: "192.168.0.50").');
  }
  let h = host.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(h)) h = 'http://' + h;
  let url;
  try {
    url = new URL(h);
  } catch {
    throw new TypeError(`Shelly: host inválido: ${host}`);
  }
  if (url.username || url.password) {
    throw new TypeError('Shelly: não coloque usuário/senha no host.');
  }
  return url.origin;
}

class Shelly {
  /**
   * @param {{host: string, canal?: number, timeoutMs?: number, fetchImpl?: Function}} opcoes
   *   host: IP/hostname (com ou sem http:// e porta).
   *   canal: saída/relé (0 por padrão; aparelhos multicanal usam 0,1,...).
   */
  constructor({ host, canal = 0, timeoutMs = 5000, fetchImpl } = {}) {
    this.base = normalizarHost(host);
    if (!Number.isInteger(canal) || canal < 0) {
      throw new TypeError('Shelly: canal deve ser um inteiro >= 0.');
    }
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new TypeError('Shelly: timeoutMs deve ser positivo.');
    }
    this.canal = canal;
    this.timeoutMs = timeoutMs;
    this._fetch = fetchImpl || globalThis.fetch;
    if (typeof this._fetch !== 'function') {
      throw new Error('Shelly: fetch indisponível (exige Node >= 18).');
    }
    this.geracao = null; // 1 | 2, preenchido após a detecção real
    this._rpcId = 0;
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
          `Shelly ${this.base}: tempo esgotado após ${this.timeoutMs} ms em ${metodo} ${caminho}.`
        );
        erro.code = 'ETIMEDOUT';
        throw erro;
      }
      throw new Error(`Shelly ${this.base}: falha de rede em ${metodo} ${caminho}: ${e.message}`, {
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
    return { status: resposta.status, ok: resposta.ok, dados, texto };
  }

  /** Chamada RPC Gen2. Lança erro com `metodoDesconhecido` quando o aparelho não é Gen2. */
  async _rpc(metodoRpc, params) {
    const { status, dados, texto } = await this._requisitar('/rpc', {
      metodo: 'POST',
      corpo: { id: ++this._rpcId, method: metodoRpc, params: params || {} },
    });
    if (dados && dados.error) {
      const { code, message } = dados.error;
      const erro = new Error(`Shelly ${this.base}: RPC ${metodoRpc} recusado (${code}): ${message}`);
      // -32601 = método não encontrado (JSON-RPC): sinal de aparelho Gen1.
      erro.metodoDesconhecido = code === -32601 || /not found|unknown/i.test(String(message));
      throw erro;
    }
    if (status === 404 || status === 405) {
      const erro = new Error(`Shelly ${this.base}: sem rota /rpc (HTTP ${status}) — não é Gen2.`);
      erro.metodoDesconhecido = true;
      throw erro;
    }
    if (!dados || !('result' in dados)) {
      throw new Error(
        `Shelly ${this.base}: resposta RPC inesperada (HTTP ${status}): ${texto.slice(0, 200)}`
      );
    }
    return dados.result;
  }

  async _gen1(caminho) {
    const { status, dados, texto } = await this._requisitar(caminho);
    if (status !== 200 || !dados || typeof dados !== 'object') {
      throw new Error(
        `Shelly ${this.base}: Gen1 ${caminho} falhou (HTTP ${status}): ${texto.slice(0, 200)}`
      );
    }
    return dados;
  }

  /**
   * Detecta a geração falando com o aparelho. Cacheia após o sucesso.
   * @returns {Promise<1|2>}
   */
  async detectarGeracao() {
    if (this.geracao) return this.geracao;
    let erroGen2;
    try {
      await this._rpc('Sys.GetStatus');
      this.geracao = 2;
      return 2;
    } catch (e) {
      erroGen2 = e;
      // Timeout/rede: aparelho inacessível — não adianta tentar Gen1 e
      // mascarar a causa. Só cai para Gen1 se ele respondeu "não conheço".
      if (!e.metodoDesconhecido) throw e;
    }
    try {
      await this._gen1('/status');
      this.geracao = 1;
      return 1;
    } catch (e) {
      throw new Error(
        `Shelly ${this.base}: não respondeu como Gen2 (${erroGen2.message}) nem como Gen1 (${e.message}).`,
        { cause: e }
      );
    }
  }

  _normalizarGen2(st) {
    return {
      ligado: typeof st.output === 'boolean' ? st.output : null,
      potenciaW: typeof st.apower === 'number' ? st.apower : null,
      // aenergy.total vem em Wh.
      energiaKwh:
        st.aenergy && typeof st.aenergy.total === 'number' ? st.aenergy.total / 1000 : null,
      tensaoV: typeof st.voltage === 'number' ? st.voltage : null,
      correnteA: typeof st.current === 'number' ? st.current : null,
      temperaturaC:
        st.temperature && typeof st.temperature.tC === 'number' ? st.temperature.tC : null,
      geracao: 2,
      canal: this.canal,
    };
  }

  _normalizarGen1(status, relay) {
    const rele =
      relay || (Array.isArray(status.relays) ? status.relays[this.canal] : undefined) || {};
    const medidor = Array.isArray(status.meters) ? status.meters[this.canal] : undefined;
    return {
      ligado: typeof rele.ison === 'boolean' ? rele.ison : null,
      potenciaW: medidor && typeof medidor.power === 'number' ? medidor.power : null,
      // meters[].total do Gen1 vem em Watt-minuto.
      energiaKwh: medidor && typeof medidor.total === 'number' ? medidor.total / 60000 : null,
      tensaoV: null, // Gen1 /status não reporta tensão por canal
      correnteA: null,
      temperaturaC:
        status.temperature && typeof status.temperature.tC === 'number'
          ? status.temperature.tC
          : typeof status.tmp === 'object' && status.tmp && typeof status.tmp.tC === 'number'
            ? status.tmp.tC
            : null,
      geracao: 1,
      canal: this.canal,
    };
  }

  /** Estado atual confirmado pelo aparelho. */
  async estado() {
    const geracao = await this.detectarGeracao();
    if (geracao === 2) {
      const st = await this._rpc('Switch.GetStatus', { id: this.canal });
      return this._normalizarGen2(st);
    }
    const status = await this._gen1('/status');
    return this._normalizarGen1(status);
  }

  /**
   * Liga/desliga e confirma relendo o estado do aparelho.
   * @param {boolean} ligado
   */
  async definir(ligado) {
    if (typeof ligado !== 'boolean') {
      throw new TypeError('Shelly.definir: informe true (ligar) ou false (desligar).');
    }
    const geracao = await this.detectarGeracao();
    if (geracao === 2) {
      await this._rpc('Switch.Set', { id: this.canal, on: ligado });
    } else {
      const relay = await this._gen1(`/relay/${this.canal}?turn=${ligado ? 'on' : 'off'}`);
      if (typeof relay.ison === 'boolean' && relay.ison !== ligado) {
        throw new Error(
          `Shelly ${this.base}: comando ${ligado ? 'ligar' : 'desligar'} não confirmado pelo aparelho.`
        );
      }
    }
    const confirmado = await this.estado();
    if (confirmado.ligado !== ligado) {
      throw new Error(
        `Shelly ${this.base}: estado após o comando é ${confirmado.ligado}, esperado ${ligado}.`
      );
    }
    return confirmado;
  }

  ligar() {
    return this.definir(true);
  }

  desligar() {
    return this.definir(false);
  }

  /** Informações do sistema (Gen2: Sys.GetStatus; Gen1: /status resumido). */
  async infoSistema() {
    const geracao = await this.detectarGeracao();
    if (geracao === 2) return { geracao, ...(await this._rpc('Sys.GetStatus')) };
    const s = await this._gen1('/status');
    return {
      geracao,
      mac: s.mac || null,
      wifi: s.wifi_sta || null,
      uptimeSeg: typeof s.uptime === 'number' ? s.uptime : null,
      firmware: s.update && s.update.old_version ? s.update.old_version : null,
      temAtualizacao: !!(s.update && s.update.has_update),
    };
  }

  /**
   * Saúde da conexão. Não lança: devolve {ok:false, erro} quando o
   * aparelho não responde — estado honesto para a UI.
   */
  async saude() {
    try {
      const geracao = await this.detectarGeracao();
      const estado = await this.estado();
      return { ok: true, geracao, host: this.base, ligado: estado.ligado };
    } catch (e) {
      return { ok: false, geracao: this.geracao, host: this.base, erro: e.message };
    }
  }
}

function criarShelly(opcoes) {
  return new Shelly(opcoes);
}

module.exports = { Shelly, criarShelly };
