'use strict';

/* =============================================================================
   INTEGRAÇÃO HOME ASSISTANT (REST API)
   Cliente real, zero dependências, Node >= 18.

   - Token de longa duração do usuário, enviado SOMENTE no header
     Authorization (nunca na URL, nunca em log).
   - Nenhum sucesso fingido: resposta não-2xx, timeout e erro de rede
     lançam ErroHomeAssistant com `status` (HTTP, ou 0 para rede/timeout)
     e `codigo` legível por máquina.
   - Sem estado inventado: os métodos devolvem exatamente o que a API
     do Home Assistant respondeu.
   ========================================================================== */

const TIMEOUT_PADRAO_MS = 10000;
const TIMEOUT_MAXIMO_MS = 120000;

const RE_ENTIDADE = /^[a-zA-Z][a-zA-Z0-9_]*\.[a-zA-Z0-9_]+$/;
const RE_NOME = /^[a-zA-Z][a-zA-Z0-9_]*$/;

class ErroHomeAssistant extends Error {
  /**
   * @param {string} mensagem Mensagem em pt-BR, sem segredos.
   * @param {{status?: number, codigo?: string, causa?: unknown}} [opcoes]
   */
  constructor(mensagem, opcoes = {}) {
    super(mensagem);
    this.name = 'ErroHomeAssistant';
    this.status = typeof opcoes.status === 'number' ? opcoes.status : 0;
    this.codigo = opcoes.codigo || 'ERRO';
    if (opcoes.causa !== undefined) this.cause = opcoes.causa;
  }
}

function erroValidacao(mensagem) {
  return new ErroHomeAssistant(mensagem, { status: 0, codigo: 'VALIDACAO' });
}

function validarBaseUrl(baseUrl) {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
    throw erroValidacao('baseUrl do Home Assistant é obrigatória (ex.: http://192.168.0.10:8123).');
  }
  let url;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    throw erroValidacao('baseUrl do Home Assistant inválida: não é uma URL válida.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw erroValidacao('baseUrl do Home Assistant deve usar http:// ou https://.');
  }
  if (url.username || url.password) {
    throw erroValidacao('baseUrl não deve conter usuário/senha; use o token no header Authorization.');
  }
  if (url.search || url.hash) {
    throw erroValidacao('baseUrl não deve conter query string nem fragmento.');
  }
  // Remove barras finais para montar os caminhos sem duplicar "/".
  return url.toString().replace(/\/+$/, '');
}

function validarToken(token) {
  if (typeof token !== 'string' || !token.trim()) {
    throw erroValidacao('token do Home Assistant é obrigatório (token de longa duração do usuário).');
  }
  return token.trim();
}

function validarTimeout(timeoutMs) {
  if (timeoutMs === undefined) return TIMEOUT_PADRAO_MS;
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) ||
      timeoutMs <= 0 || timeoutMs > TIMEOUT_MAXIMO_MS) {
    throw erroValidacao(`timeoutMs deve ser um número entre 1 e ${TIMEOUT_MAXIMO_MS}.`);
  }
  return timeoutMs;
}

function validarEntidade(entityId) {
  if (typeof entityId !== 'string' || !RE_ENTIDADE.test(entityId.trim())) {
    throw erroValidacao(`entityId inválido: esperado "dominio.objeto" (ex.: light.sala).`);
  }
  return entityId.trim();
}

function validarNome(valor, rotulo) {
  if (typeof valor !== 'string' || !RE_NOME.test(valor.trim())) {
    throw erroValidacao(`${rotulo} inválido: use apenas letras, números e "_", começando por letra.`);
  }
  return valor.trim();
}

function validarDados(dados) {
  if (dados === undefined) return {};
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
    throw erroValidacao('dados do serviço deve ser um objeto (ex.: { entity_id: "light.sala" }).');
  }
  return dados;
}

function validarInicio(inicioISO) {
  if (typeof inicioISO !== 'string' || !inicioISO.trim()) {
    throw erroValidacao('inicioISO é obrigatório (data/hora ISO 8601, ex.: 2026-12-11T00:00:00Z).');
  }
  const data = new Date(inicioISO.trim());
  if (Number.isNaN(data.getTime())) {
    throw erroValidacao('inicioISO inválido: não é uma data/hora ISO 8601 válida.');
  }
  return data.toISOString();
}

/**
 * Cria um cliente da REST API do Home Assistant.
 *
 * @param {object} opcoes
 * @param {string} opcoes.baseUrl Ex.: "http://192.168.0.10:8123"
 * @param {string} opcoes.token Token de longa duração do usuário.
 * @param {Function} [opcoes.fetchImpl] fetch alternativo (testes/ambiente).
 * @param {number} [opcoes.timeoutMs] Timeout por requisição (padrão 10000).
 * @returns {{saude: Function, listarEstados: Function, estado: Function,
 *   chamarServico: Function, ligar: Function, desligar: Function,
 *   alternar: Function, historico: Function}}
 */
function criarCliente(opcoes = {}) {
  if (opcoes === null || typeof opcoes !== 'object' || Array.isArray(opcoes)) {
    throw erroValidacao('criarCliente espera um objeto { baseUrl, token, fetchImpl?, timeoutMs? }.');
  }
  const base = validarBaseUrl(opcoes.baseUrl);
  const token = validarToken(opcoes.token);
  const timeoutMs = validarTimeout(opcoes.timeoutMs);
  const fetchImpl = opcoes.fetchImpl === undefined ? globalThis.fetch : opcoes.fetchImpl;
  if (typeof fetchImpl !== 'function') {
    throw erroValidacao('fetchImpl deve ser uma função (ou use Node >= 18, que já traz fetch).');
  }

  // Garante que o token nunca vaze numa mensagem de erro, mesmo se o
  // servidor o ecoar no corpo da resposta.
  const semToken = (texto) => String(texto).split(token).join('[token omitido]');

  async function requisitar(caminho, { metodo = 'GET', corpo } = {}) {
    const controlador = new AbortController();
    let estourouTimeout = false;
    const temporizador = setTimeout(() => {
      estourouTimeout = true;
      controlador.abort();
    }, timeoutMs);

    let resposta;
    try {
      resposta = await fetchImpl(base + caminho, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
        signal: controlador.signal,
      });
    } catch (erro) {
      if (estourouTimeout || (erro && erro.name === 'AbortError')) {
        throw new ErroHomeAssistant(
          `Home Assistant não respondeu em ${timeoutMs} ms (${metodo} ${caminho}).`,
          { status: 0, codigo: 'TIMEOUT', causa: erro },
        );
      }
      throw new ErroHomeAssistant(
        semToken(`Falha de rede ao falar com o Home Assistant (${metodo} ${caminho}): ${erro && erro.message ? erro.message : erro}`),
        { status: 0, codigo: 'REDE', causa: erro },
      );
    } finally {
      clearTimeout(temporizador);
    }

    const texto = await resposta.text().catch(() => '');
    let dados = null;
    if (texto) {
      try {
        dados = JSON.parse(texto);
      } catch {
        dados = undefined; // sinaliza "corpo não-JSON"
      }
    }

    if (!resposta.ok) {
      const detalhe = dados && typeof dados === 'object' && typeof dados.message === 'string'
        ? dados.message
        : texto.slice(0, 500);
      throw new ErroHomeAssistant(
        semToken(`Home Assistant respondeu HTTP ${resposta.status} (${metodo} ${caminho})${detalhe ? `: ${detalhe}` : ''}`),
        { status: resposta.status, codigo: 'HTTP' },
      );
    }

    if (dados === undefined) {
      throw new ErroHomeAssistant(
        `Home Assistant respondeu HTTP ${resposta.status} com corpo não-JSON (${metodo} ${caminho}).`,
        { status: resposta.status, codigo: 'RESPOSTA_INVALIDA' },
      );
    }
    return dados;
  }

  /** GET /api/ — confirma que a API está no ar e o token é aceito. */
  async function saude() {
    return requisitar('/api/');
  }

  /** GET /api/states — estados atuais de todas as entidades. */
  async function listarEstados() {
    return requisitar('/api/states');
  }

  /** GET /api/states/<entity_id> — estado atual de uma entidade. */
  async function estado(entityId) {
    const id = validarEntidade(entityId);
    return requisitar(`/api/states/${encodeURIComponent(id)}`);
  }

  /**
   * POST /api/services/<dominio>/<servico>
   * Devolve a lista de estados alterados que a API retornou.
   */
  async function chamarServico(dominio, servico, dados) {
    const dom = validarNome(dominio, 'dominio');
    const srv = validarNome(servico, 'servico');
    const corpo = validarDados(dados);
    return requisitar(`/api/services/${encodeURIComponent(dom)}/${encodeURIComponent(srv)}`, {
      metodo: 'POST',
      corpo,
    });
  }

  function servicoDaEntidade(entityId, servico) {
    const id = validarEntidade(entityId);
    const dominio = id.slice(0, id.indexOf('.'));
    return chamarServico(dominio, servico, { entity_id: id });
  }

  /** <dominio>.turn_on para a entidade. */
  async function ligar(entityId) {
    return servicoDaEntidade(entityId, 'turn_on');
  }

  /** <dominio>.turn_off para a entidade. */
  async function desligar(entityId) {
    return servicoDaEntidade(entityId, 'turn_off');
  }

  /** <dominio>.toggle para a entidade. */
  async function alternar(entityId) {
    return servicoDaEntidade(entityId, 'toggle');
  }

  /**
   * GET /api/history/period/<inicio>?filter_entity_id=<entity_id>
   * Histórico real registrado pelo recorder do Home Assistant.
   */
  async function historico(entityId, inicioISO) {
    const id = validarEntidade(entityId);
    const inicio = validarInicio(inicioISO);
    const caminho = `/api/history/period/${encodeURIComponent(inicio)}` +
      `?filter_entity_id=${encodeURIComponent(id)}`;
    return requisitar(caminho);
  }

  return Object.freeze({
    saude,
    listarEstados,
    estado,
    chamarServico,
    ligar,
    desligar,
    alternar,
    historico,
  });
}

module.exports = { criarCliente, ErroHomeAssistant };
