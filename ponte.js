#!/usr/bin/env node
/* =============================================================================
   PONTE DO HUB RESIDENCIAL INTELIGENTE
   Roda em um aparelho sempre ligado dentro de casa (Raspberry Pi, mini PC, NAS, celular Android via Termux)
   e executa os comandos que o hub manda de qualquer lugar do mundo.

   Recursos Avançados:
   - Integração com Google Gemini IA para comandos em linguagem natural e raciocínio contextual
   - Motor NLP local resiliente de fallback (funciona mesmo sem internet ou sem chave de IA)
   - Sincronização em tempo real via Server-Sent Events (SSE /api/stream) para múltiplos painéis
   - Motor de Temporizadores e Sleep Timers (desligar aparelhos após X minutos)
   - Motor de Automações por Horário e Regras
   - Registro de Histórico de Atividades
   - Integração completa: Roku, eWeLink Sonoff DIY, Tuya/Positivo/Izy Smart, IFTTT, Webhooks e Google Home

   Requisitos: Node.js 18 ou mais novo. Nenhuma dependência externa.
   Uso:  node ponte.js
   ========================================================================== */
'use strict';

const http   = require('node:http');
const crypto = require('node:crypto');
const fs     = require('node:fs');
const path   = require('node:path');
const dgram  = require('node:dgram');
const os     = require('node:os');

const PASTA          = __dirname;
const ARQ_CONFIG     = path.join(PASTA, 'ponte.config.json');
const ARQ_ESTADO     = path.join(PASTA, 'ponte.estado.json');
const ARQ_TIMERS     = path.join(PASTA, 'ponte.timers.json');
const ARQ_AUTOMACOES = path.join(PASTA, 'ponte.automacoes.json');
const ARQ_HISTORICO  = path.join(PASTA, 'ponte.historico.json');
const ARQ_NOTAS      = path.join(PASTA, 'ponte.notas.json');
const ARQ_ENERGIA_DIAS = path.join(PASTA, 'ponte.energia-dias.json');
const ARQ_ENERGIA    = path.join(PASTA, 'ponte.energia.json');
const ARQ_HUB        = path.join(PASTA, 'hub_inteligente.html');

/* ---------------------------------------------------------------------------
   0. CARREGADOR DE VARIÁVEIS .ENV (NATIVO ZERO-DEPENDENCY)
   -------------------------------------------------------------------------- */
function carregarEnv(){
  const arquivos = ['.env', '.env.local'];
  for (const arq of arquivos){
    const p = path.join(PASTA, arq);
    if (!fs.existsSync(p)) continue;
    try {
      const conteudo = fs.readFileSync(p, 'utf8');
      const linhas = conteudo.split(/\r?\n/);
      for (const linha of linhas){
        const l = linha.trim();
        if (!l || l.startsWith('#')) continue;
        const idx = l.indexOf('=');
        if (idx > -1){
          const k = l.slice(0, idx).trim();
          let v = l.slice(idx + 1).trim();
          if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
            v = v.slice(1, -1);
          }
          if (!process.env[k]) process.env[k] = v;
        }
      }
    } catch {}
  }
}
carregarEnv();

/* ---------------------------------------------------------------------------
   1. CONFIGURAÇÃO
   -------------------------------------------------------------------------- */
const CONFIG_EXEMPLO = {
  porta: 8099,
  token: '',
  gemini: { chave: '' },
  ifttt: { chave: '' },
  roku:  { ip: '' },
  tuya:  {
    clientId: '',
    secret: '',
    regiao: 'https://openapi.tuyaus.com'
  },
  google: { clientId: 'hub-residencial', clientSecret: '' },
  // Sem dispositivos de exemplo: a casa começa vazia e honesta.
  // Cadastre os seus em "dispositivos" (veja docs/GUIA-INSTALACAO.md).
  cenas: {},
  dispositivos: [],
  homeAssistant: { baseUrl: '', token: '' },
  mqtt: { host: '', porta: 1883, usuario: '', senha: '', usarTls: false },
  hue: { ip: '', usuario: '' },
  energia: { tarifaKwh: null },
  localizacao: { latitude: null, longitude: null },
  notificacoes: { webhookUrl: '' },
  presenca: { cenaAoChegar: '', cenaAoSair: '' },
  acesso: { moradorToken: '', visitanteToken: '',
    // Origens do painel hospedado fora da ponte (ex.: GitHub Pages).
    // Lista vazia = só mesma origem. Nunca use '*': é a sua casa.
    origensPermitidas: [] },
  // Sensores lidos de verdade: HA {nome, entityId, alertaQuando} ou
  // MQTT/Zigbee2MQTT {nome, topico, campoJson, alertaQuando}
  sensores: []
};

function salvarJsonAtomico(arquivo, dados, privado = false){
  let destino = arquivo;
  try {
    if (fs.lstatSync(arquivo).isSymbolicLink()){
      destino = path.resolve(path.dirname(arquivo), fs.readlinkSync(arquivo));
    }
  } catch {}
  const tmp = destino + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2));
  if (privado){ try { fs.chmodSync(tmp, 0o600); } catch {} }
  fs.renameSync(tmp, destino);
  if (privado){ try { fs.chmodSync(destino, 0o600); } catch {} }
}

function carregarConfig(){
  if (!fs.existsSync(ARQ_CONFIG)){
    const novo = { ...CONFIG_EXEMPLO, token: crypto.randomBytes(24).toString('base64url') };
    fs.writeFileSync(ARQ_CONFIG, JSON.stringify(novo, null, 2));
    try { fs.chmodSync(ARQ_CONFIG, 0o600); } catch {}
    console.log('\n  Criei ' + ARQ_CONFIG + ' com um token novo.');
  }
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8')); }
  catch (e){ throw new Error('ponte.config.json inválido: ' + e.message); }
  let mudou = false;
  const padrao = (chave, valor) => { if (cfg[chave] === undefined){ cfg[chave] = valor; mudou = true; } };
  if (!cfg.token){ cfg.token = crypto.randomBytes(24).toString('base64url'); mudou = true; }
  padrao('gemini', { chave: '' }); padrao('ifttt', { chave: '' });
  padrao('roku', { ip: '' }); padrao('tuya', { clientId:'', secret:'', regiao:'https://openapi.tuyaus.com' });
  padrao('google', { clientId:'hub-residencial', clientSecret:'' });
  padrao('cenas', {}); padrao('dispositivos', []);
  padrao('homeAssistant', { baseUrl:'', token:'' });
  padrao('mqtt', { host:'', porta:1883, usuario:'', senha:'', usarTls:false });
  padrao('hue', { ip:'', usuario:'' });
  padrao('energia', { tarifaKwh: null });
  padrao('localizacao', { latitude:null, longitude:null });
  padrao('notificacoes', { webhookUrl:'' });
  padrao('presenca', { cenaAoChegar:'', cenaAoSair:'' });
  padrao('acesso', { moradorToken:'', visitanteToken:'', origensPermitidas:[] });
  padrao('sensores', []);
  if (!cfg.google.clientSecret){ cfg.google.clientSecret = crypto.randomBytes(24).toString('base64url'); mudou = true; }
  if (!Array.isArray(cfg.dispositivos)) throw new Error('ponte.config.json: "dispositivos" precisa ser uma lista');
  if (mudou) salvarJsonAtomico(ARQ_CONFIG, cfg, true);
  return cfg;
}

function aplicarEnv(c){
  if (process.env.PONTE_TOKEN) c.token = process.env.PONTE_TOKEN;
  if (process.env.IFTTT_KEY) c.ifttt = { ...c.ifttt, chave: process.env.IFTTT_KEY };
  if (process.env.ROKU_IP) c.roku = { ...c.roku, ip: process.env.ROKU_IP };
  if (process.env.TUYA_CLIENT_ID) c.tuya = { ...c.tuya, clientId: process.env.TUYA_CLIENT_ID };
  if (process.env.TUYA_SECRET) c.tuya = { ...c.tuya, secret: process.env.TUYA_SECRET };
  if (process.env.TUYA_REGION) c.tuya = { ...c.tuya, regiao: process.env.TUYA_REGION };
  if (process.env.GEMINI_API_KEY) c.gemini = { ...c.gemini, chave: process.env.GEMINI_API_KEY };
  if (process.env.HOME_ASSISTANT_URL) c.homeAssistant = { ...c.homeAssistant, baseUrl: process.env.HOME_ASSISTANT_URL };
  if (process.env.HOME_ASSISTANT_TOKEN) c.homeAssistant = { ...c.homeAssistant, token: process.env.HOME_ASSISTANT_TOKEN };
  if (process.env.MQTT_HOST) c.mqtt = { ...c.mqtt, host: process.env.MQTT_HOST };
  return c;
}
let cfg = aplicarEnv(carregarConfig());

const PORTA = Number(process.env.PORT) || cfg.porta || 8099;
const HOST = process.env.HOST || '0.0.0.0';
const VERSAO = '2.0.0';
const INICIO = Date.now();

/* ---------------------------------------------------------------------------
   ESTADOS, TIMERS, AUTOMAÇÕES E HISTÓRICO
   -------------------------------------------------------------------------- */
let estado = {};
try { estado = JSON.parse(fs.readFileSync(ARQ_ESTADO, 'utf8')); } catch {}
const salvarEstado = () => { try { salvarJsonAtomico(ARQ_ESTADO, estado); } catch (e) { console.error('falha ao salvar', ARQ_ESTADO, e.message); } };

let timers = [];
try { timers = JSON.parse(fs.readFileSync(ARQ_TIMERS, 'utf8')); } catch {}
const salvarTimers = () => { try { salvarJsonAtomico(ARQ_TIMERS, timers); } catch (e) { console.error('falha ao salvar', ARQ_TIMERS, e.message); } };

let automacoes = [];
try {
  if (fs.existsSync(ARQ_AUTOMACOES)) automacoes = JSON.parse(fs.readFileSync(ARQ_AUTOMACOES, 'utf8'));
} catch {}
const salvarAutomacoes = () => { try { salvarJsonAtomico(ARQ_AUTOMACOES, automacoes); } catch (e) { console.error('falha ao salvar', ARQ_AUTOMACOES, e.message); } };

let historico = [];
let notas = [];
try { if (fs.existsSync(ARQ_NOTAS)) notas = JSON.parse(fs.readFileSync(ARQ_NOTAS, 'utf8')); } catch {}
if (!Array.isArray(notas)) notas = [];
const salvarNotas = () => { try { salvarJsonAtomico(ARQ_NOTAS, notas.slice(0, 200)); } catch {} };
let energiaDias = {};
try { if (fs.existsSync(ARQ_ENERGIA_DIAS)) energiaDias = JSON.parse(fs.readFileSync(ARQ_ENERGIA_DIAS, 'utf8')); } catch {}
const salvarEnergiaDias = () => { try { salvarJsonAtomico(ARQ_ENERGIA_DIAS, energiaDias); } catch {} };
try {
  if (fs.existsSync(ARQ_HISTORICO)) historico = JSON.parse(fs.readFileSync(ARQ_HISTORICO, 'utf8'));
} catch {}
const salvarHistorico = () => { try { salvarJsonAtomico(ARQ_HISTORICO, historico.slice(0, 500)); } catch (e) { console.error('falha ao salvar', ARQ_HISTORICO, e.message); } };

let modoFerias = false;
let presencaAtual = {};
let sensores = {};
const alertasAtivos = new Set();
let proximoGatilhoFerias = 0;
let energia = {
  data: new Date().toLocaleDateString('pt-BR'),
  tarifaKwh: null,
  dispositivos: {}
};
try {
  if (fs.existsSync(ARQ_ENERGIA)) {
    const salva = JSON.parse(fs.readFileSync(ARQ_ENERGIA, 'utf8'));
    if (salva && salva.data === energia.data) energia = salva;
  }
} catch {}
const salvarEnergia = () => { try { salvarJsonAtomico(ARQ_ENERGIA, energia); } catch (e) { console.error('falha ao salvar', ARQ_ENERGIA, e.message); } };

/* Energia: só medição real conta como consumo.
   - "medida": leitura de medidor do aparelho (Shelly/Kasa/Tuya/HA) registrada
     via registrarLeituraEnergia ou sincronização.
   - "estimadaDeclarada": apenas quando o USUÁRIO declara potenciaDeclaradaWatts
     no dispositivo; rotulada como estimativa, nunca somada à medida. */
function registrarLeituraEnergia(nome, kwhAcumulado, potenciaW){
  if (!nome || !Number.isFinite(kwhAcumulado)) return;
  const hoje = new Date().toLocaleDateString('pt-BR');
  if (energia.data !== hoje){ energia.data = hoje; energia.dispositivos = {}; }
  const atual = energia.dispositivos[nome] || { medidaKwh: 0, ultimaLeituraKwh: null, potenciaW: null, estimadaDeclaradaKwh: 0, segundosDeclarados: 0 };
  if (atual.ultimaLeituraKwh !== null && kwhAcumulado >= atual.ultimaLeituraKwh){
    atual.medidaKwh = Number((atual.medidaKwh + (kwhAcumulado - atual.ultimaLeituraKwh)).toFixed(4));
  }
  atual.ultimaLeituraKwh = kwhAcumulado;
  if (Number.isFinite(potenciaW)) atual.potenciaW = potenciaW;
  atual.atualizadoEm = new Date().toISOString();
  energia.dispositivos[nome] = atual;
  salvarEnergia();
}

setInterval(() => {
  const hoje = new Date().toLocaleDateString('pt-BR');
  if (energia.data !== hoje){ energia.data = hoje; energia.dispositivos = {}; salvarEnergia(); }
  let mudou = false;
  for (const dev of cfg.dispositivos){
    const declarada = Number(dev.potenciaDeclaradaWatts);
    if (!estado[dev.nome] || !Number.isFinite(declarada) || declarada <= 0) continue;
    const atual = energia.dispositivos[dev.nome] || { medidaKwh: 0, ultimaLeituraKwh: null, potenciaW: null, estimadaDeclaradaKwh: 0, segundosDeclarados: 0 };
    atual.segundosDeclarados = (atual.segundosDeclarados || 0) + 10;
    atual.estimadaDeclaradaKwh = Number(((atual.segundosDeclarados / 3600) * (declarada / 1000)).toFixed(4));
    energia.dispositivos[dev.nome] = atual;
    mudou = true;
  }
  if (mudou) salvarEnergia();
}, 10000);

function resumoEnergia(){
  const tarifa = cfg.energia?.tarifaKwh == null ? null : Number(cfg.energia.tarifaKwh);
  let medidaKwh = 0, estimadaDeclaradaKwh = 0;
  const dispositivos = {};
  for (const [nome, d] of Object.entries(energia.dispositivos || {})){
    medidaKwh += d.medidaKwh || 0;
    estimadaDeclaradaKwh += d.estimadaDeclaradaKwh || 0;
    dispositivos[nome] = { ...d };
  }
  energiaDias[energia.data] = Number(medidaKwh.toFixed(3));
  const dias = Object.keys(energiaDias).sort().slice(-7);
  const historicoDias = dias.map(dia => ({ dia, medidaKwh: energiaDias[dia] }));
  return {
    data: energia.data, tarifaKwh: tarifa, dispositivos, historicoDias,
    medida: { kwh: Number(medidaKwh.toFixed(3)), custoReais: tarifa == null ? null : Number((medidaKwh * tarifa).toFixed(2)) },
    estimadaDeclarada: { kwh: Number(estimadaDeclaradaKwh.toFixed(3)), custoReais: tarifa == null ? null : Number((estimadaDeclaradaKwh * tarifa).toFixed(2)) },
    observacao: 'medida = leitura de medidor real; estimadaDeclarada = potência declarada pelo usuário x tempo ligado'
  };
}

// Simulação de presença (Modo Férias)
let ultimoGatilhoFerias = 0;
setInterval(async () => {
  if (!modoFerias) return;
  const agoraObj = new Date();
  const hora = agoraObj.getHours();
  if (hora >= 18 && hora <= 23){
    if (!proximoGatilhoFerias) proximoGatilhoFerias = Date.now() + (20 + Math.random() * 20) * 60000;
    if (Date.now() >= proximoGatilhoFerias){
      ultimoGatilhoFerias = Date.now();
      proximoGatilhoFerias = Date.now() + (20 + Math.random() * 20) * 60000;
      const luzes = cfg.dispositivos.filter(d => /luz|abajur|lampada/.test((d.nome || '').toLowerCase()));
      if (luzes.length){
        const devAleatorio = luzes[Math.floor(Math.random() * luzes.length)];
        const novoEstado = !estado[devAleatorio.nome];
        try {
          await executar(devAleatorio, novoEstado);
          estado[devAleatorio.nome] = novoEstado;
          salvarEstado();
          transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
          adicionarHistorico(`[Modo Férias] Simulação: ${devAleatorio.nome} -> ${novoEstado ? 'ligado' : 'desligado'}`, 'Modo Férias');
        } catch {}
      }
    }
  }
}, 30000);

const { recursosLuz, parametrosLuz } = require('./src/iluminacao');
const CAMPOS_PUBLICOS = ['nome','local','icone','cor','via','entityId','topico','nomeZigbee','luzId','entidadeId','tipoEntidade','canal','favorito'];
function dispositivosPublicos(){
  return (cfg.dispositivos || []).map(d => {
    const o = {};
    for (const c of CAMPOS_PUBLICOS) if (d[c] !== undefined) o[c] = d[c];
    o.ajustesLuz = recursosLuz(d);
    o.estadoConhecido = Object.prototype.hasOwnProperty.call(estado, d.nome);
    return o;
  });
}
const logsRecentes = [];
const agora = () => new Date().toLocaleTimeString('pt-BR');
function registrar(...a){
  const linha = a.map(x => String(x)).join(' ');
  logsRecentes.unshift({ data: new Date().toISOString(), texto: linha });
  if (logsRecentes.length > 300) logsRecentes.length = 300;
  console.log(agora(), ...a);
}
async function notificar(texto){
  const u = cfg.notificacoes?.webhookUrl;
  if (!u) return;
  try {
    await fetch(u, { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ texto, data: new Date().toISOString(), origem:'hub-casa-inteligente' }),
      signal: AbortSignal.timeout(8000) });
  } catch (e){ registrar('notificação falhou:', e.message); }
}

function adicionarHistorico(texto, autor = 'Sistema'){
  const item = {
    id: crypto.randomUUID(),
    data: new Date().toISOString(),
    hora: agora(),
    texto,
    autor
  };
  historico.unshift(item);
  if (historico.length > 500) historico.length = 500;
  salvarHistorico();
  transmitir('historico', item);
}

/* ---------------------------------------------------------------------------
   SERVER-SENT EVENTS (SSE) — SINCRONIZAÇÃO EM TEMPO REAL ENTRE TELAS
   -------------------------------------------------------------------------- */
const sseClientes = new Set();

function transmitir(tipo, dados){
  const mensagem = `event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`;
  for (const res of sseClientes){
    try { res.write(mensagem); } catch { sseClientes.delete(res); }
  }
}

// Keep-alive heartbeat a cada 25s
setInterval(() => {
  for (const res of sseClientes){
    try { res.write(': ping\n\n'); } catch { sseClientes.delete(res); }
  }
}, 25000);

/* ---------------------------------------------------------------------------
   2. TUYA — Positivo Casa Inteligente, Izy Smart e tudo que roda sobre Tuya
   -------------------------------------------------------------------------- */
const Tuya = {
  token: null, expira: 0,

  assinar(metodo, caminho, corpo, accessToken){
    const t = Date.now().toString();
    const nonce = crypto.randomUUID();
    const hashCorpo = crypto.createHash('sha256').update(corpo || '').digest('hex');
    const stringToSign = [metodo, hashCorpo, '', caminho].join('\n');
    const base = cfg.tuya.clientId + (accessToken || '') + t + nonce + stringToSign;
    const sign = crypto.createHmac('sha256', cfg.tuya.secret).update(base).digest('hex').toUpperCase();
    return { client_id: cfg.tuya.clientId, sign, t, nonce, sign_method:'HMAC-SHA256' };
  },

  async pedir(metodo, caminho, corpoObj){
    if (!cfg.tuya.clientId || !cfg.tuya.secret) throw new Error('Tuya não configurada em ponte.config.json');
    const corpo = corpoObj ? JSON.stringify(corpoObj) : '';
    const token = caminho.startsWith('/v1.0/token') ? null : await this.pegarToken();
    const cabecalhos = this.assinar(metodo, caminho, corpo, token);
    if (token) cabecalhos.access_token = token;
    if (corpo) cabecalhos['Content-Type'] = 'application/json';

    const r = await fetch(cfg.tuya.regiao + caminho, {
      method: metodo, headers: cabecalhos, body: corpo || undefined,
      signal: AbortSignal.timeout(10000)
    });
    const d = await r.json();
    if (!d.success) throw new Error('Tuya: ' + (d.msg || 'erro ' + d.code));
    return d.result;
  },

  async pegarToken(){
    if (this.token && Date.now() < this.expira) return this.token;
    const corpo = '';
    const caminho = '/v1.0/token?grant_type=1';
    const cabecalhos = this.assinar('GET', caminho, corpo, null);
    const r = await fetch(cfg.tuya.regiao + caminho, { headers: cabecalhos, signal: AbortSignal.timeout(10000) });
    const d = await r.json();
    if (!d.success) throw new Error('Tuya: login falhou — ' + (d.msg || d.code));
    this.token  = d.result.access_token;
    this.expira = Date.now() + Math.max(30, (d.result.expire_time || 3600) - 120) * 1000;
    return this.token;
  },

  ligar(id, codigo, valor){
    return this.pedir('POST', '/v1.0/iot-03/devices/' + encodeURIComponent(id) + '/commands',
      { commands: [{ code: codigo || 'switch_1', value: valor }] });
  },

  async status(id){
    const r = await this.pedir('GET', '/v1.0/iot-03/devices/' + encodeURIComponent(id) + '/status');
    const s = (r || []).find(x => /^switch/.test(x.code));
    return s ? !!s.value : null;
  }
};

/* ---------------------------------------------------------------------------
   3. EXECUTORES DE INTEGRAÇÃO
   -------------------------------------------------------------------------- */
async function ifttt(evento){
  if (!cfg.ifttt.chave) throw new Error('Chave do IFTTT não configurada');
  if (!evento) throw new Error('Evento do IFTTT não definido');
  const r = await fetch('https://maker.ifttt.com/trigger/' + encodeURIComponent(evento) + '/with/key/' + encodeURIComponent(cfg.ifttt.chave), { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('IFTTT respondeu ' + r.status);
  return 'IFTTT · ' + evento;
}

async function roku(tecla, ip){
  const alvo = ip || cfg.roku.ip;
  if (!alvo) throw new Error('IP da Roku não configurado');
  const rota = /^\d+$/.test(String(tecla)) ? 'launch/' : 'keypress/';
  const r = await fetch('http://' + alvo + ':8060/' + rota + encodeURIComponent(tecla), {
    method:'POST', signal: AbortSignal.timeout(4000)
  });
  if (!r.ok) throw new Error('Roku respondeu ' + r.status);
  return 'Roku · ' + tecla;
}

async function ewelink(ip, deviceid, ligado){
  if (!ip || !deviceid) throw new Error('IP ou device ID do eWeLink faltando');
  const r = await fetch('http://' + ip + ':8081/zeroconf/switch', {
    method:'POST',
    headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({ deviceid, data:{ switch: ligado ? 'on' : 'off' } }),
    signal: AbortSignal.timeout(4000)
  });
  if (!r.ok) throw new Error('eWeLink respondeu HTTP ' + r.status);
  const d = await r.json().catch(() => null);
  if (!d || typeof d !== 'object') throw new Error('eWeLink: resposta inválida (o aparelho está em modo DIY?)');
  if (d.error && d.error !== 0) throw new Error('eWeLink erro ' + d.error + ' (o aparelho está em modo DIY?)');
  return 'eWeLink · ' + deviceid;
}

const modulosIntegracao = {};
function moduloIntegracao(nome){
  if (!modulosIntegracao[nome]){
    try { modulosIntegracao[nome] = require('./src/integracoes/' + nome + '.js'); }
    catch (e){ throw new Error('Integração ' + nome + ' indisponível: ' + e.message); }
  }
  return modulosIntegracao[nome];
}

let clienteMqtt = null;
async function mqttPublicar(topico, payload){
  if (!cfg.mqtt?.host) throw new Error('MQTT não configurado (mqtt.host)');
  const { ClienteMqtt } = moduloIntegracao('mqtt');
  if (!clienteMqtt){
    clienteMqtt = new ClienteMqtt({ host: cfg.mqtt.host, porta: cfg.mqtt.porta || 1883,
      usuario: cfg.mqtt.usuario || undefined, senha: cfg.mqtt.senha || undefined,
      usarTls: !!cfg.mqtt.usarTls, clientId: 'hub-ponte-' + crypto.randomBytes(4).toString('hex') });
    await clienteMqtt.conectar();
  }
  await clienteMqtt.publicar(topico, payload);
}

let sensoresMqttIniciados = false;
async function iniciarSensoresMqtt(){
  if (sensoresMqttIniciados) return;
  const lista = (cfg.sensores || []).filter(x => x.topico);
  if (!lista.length || !cfg.mqtt?.host) return;
  sensoresMqttIniciados = true;
  try {
    await mqttPublicar('hub/ponte/saude', JSON.stringify({ data: new Date().toISOString() }));
    for (const sensor of lista){
      await clienteMqtt.assinar(sensor.topico, msg => {
        let valor = msg.texto;
        if (sensor.campoJson){
          try { valor = JSON.parse(msg.texto)[sensor.campoJson]; } catch { return; }
        }
        if (valor === undefined) return;
        sensores[sensor.nome || sensor.topico] = { valor, atualizadoEm: new Date().toISOString() };
        const alerta = String(sensor.alertaQuando ?? 'on').toLowerCase() === String(valor).toLowerCase()
          || (sensor.alertaQuando === 'on' && (valor === true || valor === 'ON'));
        const chave = 'mqtt:' + sensor.topico;
        if (alerta && !alertasAtivos.has(chave)){
          alertasAtivos.add(chave);
          adicionarHistorico('ALERTA sensor ' + (sensor.nome || sensor.topico) + ': ' + valor, 'Sensor');
          notificar('Alerta: ' + (sensor.nome || sensor.topico) + ' está ' + valor).catch(() => {});
          transmitir('alerta', { sensor: sensor.nome || sensor.topico, valor });
        } else if (!alerta) alertasAtivos.delete(chave);
        transmitir('sensores', { sensores });
      });
    }
    registrar('sensores MQTT assinados:', lista.length);
  } catch (e){
    sensoresMqttIniciados = false;
    registrar('sensores MQTT falharam:', e.message);
  }
}

async function executar(dev, ligar, ajustes = {}){
  switch (dev.via){
    case 'ifttt': {
      const evento = ligar ? dev.on : dev.off;
      if (!evento) throw new Error('IFTTT: evento "' + (ligar ? 'on' : 'off') + '" não definido para ' + dev.nome);
      return ifttt(evento);
    }
    case 'roku':    return roku(ligar ? (dev.on || 'PowerOn') : (dev.off || 'PowerOff'), dev.ip);
    case 'ewelink': return ewelink(dev.ip, dev.deviceid, ligar);
    case 'tuya':    await Tuya.ligar(dev.id, dev.codigo, ligar); return 'Tuya · ' + dev.id;
    case 'url': {   const u = ligar ? dev.on : dev.off;
                    if (!u) throw new Error('URL não definida para ' + dev.nome);
                    const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
                    if (!r.ok) throw new Error('Webhook respondeu ' + r.status);
                    return 'Webhook'; }
    case 'home-assistant': {
      if (!cfg.homeAssistant?.baseUrl || !cfg.homeAssistant?.token)
        throw new Error('Home Assistant não configurado (homeAssistant.baseUrl/token)');
      if (!dev.entityId) throw new Error('Dispositivo sem entityId: ' + dev.nome);
      const { criarCliente } = moduloIntegracao('home-assistant');
      const ha = criarCliente({ baseUrl: cfg.homeAssistant.baseUrl, token: cfg.homeAssistant.token });
      const dominio = dev.entityId.split('.')[0];
      const SERVICOS = {
        lock:  { on: 'lock', off: 'unlock' },
        cover: { on: 'open_cover', off: 'close_cover' },
        alarm_control_panel: { on: 'alarm_arm_home', off: 'alarm_disarm' }
      };
      const servico = (SERVICOS[dominio] || { on: 'turn_on', off: 'turn_off' })[ligar ? 'on' : 'off'];
      if (Object.keys(ajustes).length) {
        const atual = await ha.estado(dev.entityId);
        const modos = atual?.attributes?.supported_color_modes;
        if (Array.isArray(modos) && modos.length) {
          if (ajustes.rgb_color && !modos.some(m => ['hs','xy','rgb','rgbw','rgbww'].includes(m)))
            throw new Error('Esta lâmpada não aceita cores RGB.');
          if (ajustes.brightness_pct && modos.every(m => m === 'onoff'))
            throw new Error('Esta lâmpada não permite ajustar o brilho.');
        }
      }
      await ha.chamarServico(dominio, servico, { entity_id: dev.entityId, ...ajustes });
      const depois = await ha.estado(dev.entityId).catch(() => null);
      dev._confirmado = !!(depois && (
        (ligar && ['on','locked','open','armed_home','heat','cool','auto'].includes(depois.state)) ||
        (!ligar && ['off','unlocked','closed','disarmed'].includes(depois.state))));
      return 'Home Assistant · ' + dev.entityId + (depois ? ' · estado ' + depois.state : '');
    }
    case 'mqtt': {
      if (!dev.topico) throw new Error('Dispositivo MQTT sem tópico: ' + dev.nome);
      const payload = ligar ? (dev.payloadOn ?? 'ON') : (dev.payloadOff ?? 'OFF');
      await mqttPublicar(dev.topico, typeof payload === 'string' ? payload : JSON.stringify(payload));
      return 'MQTT · ' + dev.topico;
    }
    case 'zigbee2mqtt': {
      if (!dev.nomeZigbee) throw new Error('Dispositivo sem nomeZigbee: ' + dev.nome);
      await mqttPublicar('zigbee2mqtt/' + dev.nomeZigbee + '/set', JSON.stringify({ state: ligar ? 'ON' : 'OFF', ...ajustes }));
      return 'Zigbee2MQTT · ' + dev.nomeZigbee;
    }
    case 'shelly': {
      if (!dev.ip) throw new Error('Shelly sem IP: ' + dev.nome);
      const { Shelly } = moduloIntegracao('shelly');
      const sh = new Shelly({ host: dev.ip, canal: dev.canal || 0 });
      const est = await sh.definir(ligar);
      if (est && Number.isFinite(est.energiaKwh)) registrarLeituraEnergia(dev.nome, est.energiaKwh, est.potenciaW);
      return 'Shelly · ' + dev.ip;
    }
    case 'hue': {
      if (!cfg.hue?.ip || !cfg.hue?.usuario) throw new Error('Hue não configurado (hue.ip/usuario)');
      if (!dev.luzId) throw new Error('Dispositivo Hue sem luzId: ' + dev.nome);
      const { Hue } = moduloIntegracao('hue');
      const hue = new Hue({ host: cfg.hue.ip, username: cfg.hue.usuario });
      const depois = await hue.definirLuz(dev.luzId, { on: ligar, ...(ligar && dev.brilho && !Object.keys(ajustes).length ? { bri: dev.brilho } : {}), ...ajustes });
      dev._confirmado = !!(depois && depois.ligado === ligar);
      return 'Hue · luz ' + dev.luzId;
    }
    case 'esphome': {
      if (!dev.ip || !dev.entidadeId) throw new Error('ESPHome sem ip/entidadeId: ' + dev.nome);
      const { ClienteESPHome } = moduloIntegracao('esphome');
      const esp = new ClienteESPHome({ host: dev.ip, porta: dev.porta || 80 });
      await esp.comandar(dev.tipoEntidade || 'switch', dev.entidadeId, ligar ? 'turn_on' : 'turn_off', ajustes);
      return 'ESPHome · ' + dev.entidadeId;
    }
    case 'kasa': {
      if (!dev.ip) throw new Error('Kasa sem IP: ' + dev.nome);
      const { ClienteKasa } = moduloIntegracao('kasa');
      const kasa = new ClienteKasa({ host: dev.ip });
      if (ligar) await kasa.ligar(); else await kasa.desligar();
      const en = await kasa.energia().catch(() => null);
      if (en && Number.isFinite(en.total_wh)) registrarLeituraEnergia(dev.nome, en.total_wh / 1000, en.power_mw ? en.power_mw / 1000 : null);
      return 'Kasa · ' + dev.ip;
    }
    default:
      throw new Error('Via de integração desconhecida ou não configurada: ' + (dev.via || '(vazia)') + ' — nenhum comando foi enviado');
  }
}

/* Cenas: resultado por passo, sem sucesso fingido */
async function executarCena(nome, autor = 'Cena'){
  const passos = (cfg.cenas || {})[nome];
  if (!passos) throw new Error('Cena não encontrada: ' + nome);
  const resultados = [];
  const tentar = async (descricao, fn) => {
    try { await fn(); resultados.push({ passo: descricao, ok: true }); }
    catch (e){ resultados.push({ passo: descricao, ok: false, erro: e.message }); }
  };
  for (const passo of passos){
    if (passo.tudo){
      const ligar = passo.tudo === 'on';
      for (const dev of cfg.dispositivos){
        await tentar(dev.nome, async () => { await executar(dev, ligar); estado[dev.nome] = ligar; });
      }
    } else if (passo.dispositivo){
      const dev = cfg.dispositivos.find(d => d.nome === passo.dispositivo);
      if (!dev){ resultados.push({ passo: passo.dispositivo, ok: false, erro: 'dispositivo não encontrado' }); continue; }
      const ligar = passo.acao === 'on';
      await tentar(dev.nome, async () => { await executar(dev, ligar); estado[dev.nome] = ligar; });
    } else if (passo.roku){
      await tentar('Roku ' + passo.roku, () => roku(passo.roku));
    } else if (passo.ifttt){
      await tentar('IFTTT ' + passo.ifttt, () => ifttt(passo.ifttt));
    } else if (passo.esperar){
      const ms = Math.min(60000, Math.max(0, Number(passo.esperar) || 0));
      await new Promise(r => setTimeout(r, ms));
    } else {
      resultados.push({ passo: JSON.stringify(passo), ok: false, erro: 'passo desconhecido' });
    }
  }
  salvarEstado();
  const falhas = resultados.filter(r => !r.ok);
  adicionarHistorico(falhas.length
    ? `Cena "${nome}" com ${falhas.length} falha(s): ` + falhas.map(f => f.passo).join(', ')
    : `Cena "${nome}" ativada`, autor);
  transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
  registrar('cena executada ·', nome, '· falhas:', falhas.length);
  return { nome, resultados, falhas: falhas.length };
}

/* Lê o estado real de quem sabe responder */
async function sincronizar(){
  let mudou = false;
  for (const dev of cfg.dispositivos){
    try {
      if (dev.via === 'tuya' && dev.id){
        const st = await Tuya.status(dev.id);
        if (st !== null && estado[dev.nome] !== st){ estado[dev.nome] = st; mudou = true; }
      } else if (dev.via === 'home-assistant' && dev.entityId && cfg.homeAssistant?.baseUrl){
        const { criarCliente } = moduloIntegracao('home-assistant');
        const ha = criarCliente({ baseUrl: cfg.homeAssistant.baseUrl, token: cfg.homeAssistant.token });
        const e = await ha.estado(dev.entityId);
        const MAPA_ESTADO = { on:true, locked:true, open:true, armed_home:true, armed_away:true, heat:true, cool:true, auto:true, fan_only:true, dry:true,
                              off:false, unlocked:false, closed:false, disarmed:false };
        if (e && e.state in MAPA_ESTADO){
          const v = MAPA_ESTADO[e.state];
          if (estado[dev.nome] !== v){ estado[dev.nome] = v; mudou = true; }
        }
      } else if (dev.via === 'shelly' && dev.ip){
        const { Shelly } = moduloIntegracao('shelly');
        const est = await new Shelly({ host: dev.ip, canal: dev.canal || 0 }).estado();
        if (est && typeof est.ligado === 'boolean' && estado[dev.nome] !== est.ligado){ estado[dev.nome] = est.ligado; mudou = true; }
        if (est && Number.isFinite(est.energiaKwh)) registrarLeituraEnergia(dev.nome, est.energiaKwh, est.potenciaW);
      } else if (dev.via === 'hue' && dev.luzId && cfg.hue?.ip && cfg.hue?.usuario){
        const { Hue } = moduloIntegracao('hue');
        const est = await new Hue({ host: cfg.hue.ip, username: cfg.hue.usuario }).estadoLuz(dev.luzId);
        if (est && typeof est.ligado === 'boolean' && estado[dev.nome] !== est.ligado){ estado[dev.nome] = est.ligado; mudou = true; }
      } else if (dev.via === 'esphome' && dev.ip && dev.entidadeId){
        const { ClienteESPHome } = moduloIntegracao('esphome');
        const esp = new ClienteESPHome({ host: dev.ip, porta: dev.porta || 80 });
        const leitura = await esp.lerSensor(dev.tipoEntidade || 'switch', dev.entidadeId);
        const v = leitura && (leitura.state === 'ON' || leitura.value === true);
        if (leitura && (leitura.state === 'ON' || leitura.state === 'OFF') && estado[dev.nome] !== v){ estado[dev.nome] = v; mudou = true; }
        if (leitura && Number.isFinite(Number(leitura.value))) sensores[dev.nome] = { valor: Number(leitura.value), atualizadoEm: new Date().toISOString() };
      } else if (dev.via === 'kasa' && dev.ip){
        const { ClienteKasa } = moduloIntegracao('kasa');
        const kasa = new ClienteKasa({ host: dev.ip });
        const info = await kasa.info();
        const v = info && (info.relay_state === 1 || info.relay_state === true);
        if (info && 'relay_state' in info && estado[dev.nome] !== v){ estado[dev.nome] = v; mudou = true; }
        const en = await kasa.energia().catch(() => null);
        if (en && Number.isFinite(en.total_wh)) registrarLeituraEnergia(dev.nome, en.total_wh / 1000, en.power_mw ? en.power_mw / 1000 : null);
      }
    } catch { /* aparelho inacessível: estado fica como estava, sem inventar */ }
  }
  if (Array.isArray(cfg.sensores) && cfg.homeAssistant?.baseUrl && cfg.homeAssistant?.token){
    try {
      const { criarCliente } = moduloIntegracao('home-assistant');
      const ha = criarCliente({ baseUrl: cfg.homeAssistant.baseUrl, token: cfg.homeAssistant.token });
      for (const sensor of cfg.sensores){
        if (!sensor.entityId) continue;
        try {
          const e = await ha.estado(sensor.entityId);
          sensores[sensor.nome || sensor.entityId] = {
            valor: e.state, unidade: e.attributes?.unit_of_measurement || null,
            atualizadoEm: new Date().toISOString()
          };
          const alerta = (sensor.alertaQuando || 'on') === e.state;
          const chave = sensor.entityId;
          if (alerta && !alertasAtivos.has(chave)){
            alertasAtivos.add(chave);
            adicionarHistorico('ALERTA sensor ' + (sensor.nome || sensor.entityId) + ': ' + e.state, 'Sensor');
            notificar('Alerta: ' + (sensor.nome || sensor.entityId) + ' está ' + e.state).catch(() => {});
            transmitir('alerta', { sensor: sensor.nome || sensor.entityId, valor: e.state });
          } else if (!alerta) alertasAtivos.delete(chave);
        } catch {}
      }
    } catch {}
  }
  if (mudou){
    salvarEstado();
    transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
  }
  return estado;
}

/* ---------------------------------------------------------------------------
   3b. DESCOBERTA AUTOMÁTICA DE DISPOSITIVOS NA REDE LOCAL (SSDP + LAN)
   -------------------------------------------------------------------------- */
async function descobrirAparelhosLAN(tempoMs = 2500){
  const resultados = { roku: [], ssdp: [], observacao: 'eWeLink DIY não anuncia na rede; cadastre IP e device ID manualmente' };

  await new Promise(resolve => {
    try {
      const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      const msg = Buffer.from(
        'M-SEARCH * HTTP/1.1\r\n' +
        'HOST: 239.255.255.250:1900\r\n' +
        'MAN: "ssdp:discover"\r\n' +
        'ST: roku:ecp\r\n' +
        'MX: 2\r\n\r\n'
      );
      socket.on('message', (m, r) => {
        const texto = m.toString();
        if (/roku/i.test(texto) && !resultados.roku.includes(r.address)) resultados.roku.push(r.address);
        const loc = (texto.match(/^LOCATION:\s*(.+)$/im) || [])[1];
        const usn = (texto.match(/^USN:\s*(.+)$/im) || [])[1];
        if ((loc || usn) && !resultados.ssdp.some(x => x.ip === r.address && x.usn === (usn || '')))
          resultados.ssdp.push({ ip: r.address, location: (loc || '').trim(), usn: (usn || '').trim() });
      });
      socket.on('error', () => { try { socket.close(); } catch {} resolve(); });
      socket.bind(() => {
        try {
          socket.setBroadcast(true);
          socket.send(msg, 0, msg.length, 1900, '239.255.255.250');
        } catch {}
      });
      setTimeout(() => {
        try { socket.close(); } catch {}
        resolve();
      }, tempoMs);
    } catch { resolve(); }
  });

  if (cfg.roku?.ip && !resultados.roku.includes(cfg.roku.ip)){
    try {
      const r = await fetch('http://' + cfg.roku.ip + ':8060/query/device-info', { signal: AbortSignal.timeout(1000) });
      if (r.ok) resultados.roku.push(cfg.roku.ip);
    } catch {}
  }

  return resultados;
}

/* ---------------------------------------------------------------------------
   4. MOTOR DE SLEEP TIMERS E TEMPORIZADORES INTELIGENTES
   -------------------------------------------------------------------------- */
function agendarTimer(dispositivo, acao, minutos, autor = 'Timer'){
  if (!cfg.dispositivos.some(d => d.nome === dispositivo))
    throw new Error('Timer: dispositivo não encontrado: ' + dispositivo);
  if (acao !== 'on' && acao !== 'off') throw new Error('Timer: ação precisa ser on ou off');
  if (timers.length >= 200) throw new Error('Limite de timers ativos atingido');
  const min = Math.min(10080, Math.max(1, Number(minutos) || 1));
  const alvo = Date.now() + min * 60 * 1000;
  const id = crypto.randomUUID();
  const novoTimer = {
    id,
    dispositivo,
    acao: acao || 'off',
    minutos: min,
    alvo,
    criadoEm: Date.now(),
    autor
  };
  timers.push(novoTimer);
  salvarTimers();
  adicionarHistorico(`Timer agendado: ${dispositivo} para ${acao === 'on' ? 'ligar' : 'desligar'} em ${min} min`, autor);
  transmitir('timers', timers);
  return novoTimer;
}

function cancelarTimer(id){
  const idx = timers.findIndex(t => t.id === id);
  if (idx > -1){
    const [removido] = timers.splice(idx, 1);
    salvarTimers();
    adicionarHistorico(`Timer de ${removido.dispositivo} cancelado`, 'Usuário');
    transmitir('timers', timers);
    return true;
  }
  return false;
}

// Checagem contínua de timers ativos (a cada 4 segundos)
setInterval(async () => {
  if (!timers.length) return;
  const agoraMs = Date.now();
  const aExecutar = timers.filter(t => t.alvo <= agoraMs);
  if (!aExecutar.length) return;

  timers = timers.filter(t => t.alvo > agoraMs);
  salvarTimers();
  transmitir('timers', timers);

  for (const t of aExecutar){
    try {
      const dev = cfg.dispositivos.find(d => d.nome === t.dispositivo);
      const ligar = t.acao === 'on';
      if (dev){
        await executar(dev, ligar);
        estado[dev.nome] = ligar;
        salvarEstado();
        transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
        adicionarHistorico(`Timer concluído: ${dev.nome} ${ligar ? 'ligado' : 'desligado'}`, 'Timer Automático');
      }
    } catch (e){
      registrar('falha no timer:', e.message);
    }
  }
}, 4000);

/* ---------------------------------------------------------------------------
   5. MOTOR DE AUTOMAÇÕES E ROTINAS
   -------------------------------------------------------------------------- */
let ultimoMinutoProcessado = '';
setInterval(async () => {
  const agoraObj = new Date();
  const hhmm = agoraObj.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
  if (hhmm === ultimoMinutoProcessado) return;
  ultimoMinutoProcessado = hhmm;

  for (const auto of automacoes){
    if (!auto.ativo) continue;
    if (Array.isArray(auto.dias) && auto.dias.length && !auto.dias.includes(agoraObj.getDay())) continue;
    let disparar = auto.tipo === 'horario' && auto.hora === hhmm;
    if (auto.tipo === 'solar' && cfg.localizacao?.latitude != null && cfg.localizacao?.longitude != null){
      try {
        const { horariosSolares } = require('./src/solar.js');
        const sol = horariosSolares(agoraObj, cfg.localizacao.latitude, cfg.localizacao.longitude);
        const alvo = auto.evento === 'nascer' ? sol.nascer : sol.porDoSol;
        if (alvo){
          const desloc = Number(auto.deslocamentoMin) || 0;
          const alvoMin = alvo.getHours() * 60 + alvo.getMinutes() + desloc;
          disparar = (agoraObj.getHours() * 60 + agoraObj.getMinutes()) === alvoMin;
        }
      } catch (e){ registrar('automação solar falhou:', e.message); }
    }
    if (auto.condicao && auto.condicao.dispositivo){
      const esperado = auto.condicao.estado === 'on';
      if (!!estado[auto.condicao.dispositivo] !== esperado) disparar = false;
    }
    if (disparar){
      try {
        if (auto.acao === 'cena' && auto.alvo){
          await executarCena(auto.alvo, 'Automação (' + auto.nome + ')');
        } else if (auto.acao === 'dispositivo' && auto.alvo){
          const dev = cfg.dispositivos.find(d => d.nome === auto.alvo);
          if (dev){
            const ligar = auto.estado === 'on';
            await executar(dev, ligar);
            estado[dev.nome] = ligar;
            salvarEstado();
            transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
            adicionarHistorico(`Automação "${auto.nome}" executou ${dev.nome} -> ${ligar ? 'on' : 'off'}`, 'Automação');
          }
        }
      } catch (e){ registrar('falha na automação:', e.message); }
    }
  }
}, 10000);

/* ---------------------------------------------------------------------------
   6. CÉREBRO DE INTELIGÊNCIA ARTIFICIAL (GEMINI + FALLBACK NLP AVANÇADO)
   -------------------------------------------------------------------------- */
const semAcento = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

async function processarComandoIA(fala, contexto = {}){
  const chaveGemini = cfg.gemini?.chave || process.env.GEMINI_API_KEY;

  if (chaveGemini){
    const acoesGemini = [];
    try {
      const contextoCasa = {
        dispositivos: cfg.dispositivos.map(d => ({ nome: d.nome, local: d.local, estadoAtual: !!estado[d.nome] })),
        cenasDisponiveis: Object.keys(cfg.cenas || {}),
        horaAtual: new Date().toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }),
        climaInformado: contexto.clima || 'desconhecido'
      };

      const systemPrompt = `Você é o assistente de inteligência artificial de uma Casa Inteligente moderna.
Analise a mensagem do usuário e decida com precisão quais dispositivos acionar, quais cenas ativar ou quais temporizadores programar.
Responda APENAS um JSON no formato:
{
  "resposta": "Frase curta, elegante e natural em português para responder ao usuário confirmando o que foi feito ou tirando sua dúvida.",
  "acoes": [
    { "tipo": "dispositivo", "nome": "Nome Exato do Dispositivo", "acao": "on" | "off" | "toggle" },
    { "tipo": "cena", "nome": "Nome Exato da Cena" },
    { "tipo": "timer", "dispositivo": "Nome Exato do Dispositivo", "minutos": 15, "acao": "off" }
  ]
}
Regras:
1. "acoes" pode ser vazio se for só uma pergunta ou conversa.
2. Seja inteligente: se disser "tá muito quente" ou "calor", considere ligar o Ar condicionado ou ventilador. Se disser "vou dormir" ou "boa noite", use a cena apropriada ou desligue as luzes.
3. Use nomes exatos que estão na lista de dispositivos ou cenas da casa.`;

      const corpoReq = {
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt + '\n\nEstado da casa: ' + JSON.stringify(contextoCasa) + '\n\nPedido do usuário: "' + fala + '"' }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      };

      const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chaveGemini },
        body: JSON.stringify(corpoReq),
        signal: AbortSignal.timeout(9000)
      });

      if (resp.ok){
        const jsonResp = await resp.json();
        const textoGerado = jsonResp.candidates?.[0]?.content?.parts?.[0]?.text;
        if (textoGerado){
          const parsed = JSON.parse(textoGerado);
          const acoesExecutadas = acoesGemini;

          if (Array.isArray(parsed.acoes)){
            for (const acao of parsed.acoes){
              if (acao.tipo === 'dispositivo' && acao.nome){
                const dev = cfg.dispositivos.find(d => semAcento(d.nome) === semAcento(acao.nome));
                if (dev){
                  const ligar = acao.acao === 'toggle' ? !estado[dev.nome] : (acao.acao === 'on' || acao.acao === true);
                  await executar(dev, ligar);
                  estado[dev.nome] = ligar;
                  acoesExecutadas.push(`${dev.nome} -> ${ligar ? 'ligado' : 'desligado'}`);
                }
              } else if (acao.tipo === 'cena' && acao.nome){
                const cenaKey = Object.keys(cfg.cenas || {}).find(k => semAcento(k) === semAcento(acao.nome));
                if (cenaKey){
                  await executarCena(cenaKey, 'IA Gemini');
                  acoesExecutadas.push(`Cena "${cenaKey}" ativada`);
                }
              } else if (acao.tipo === 'timer' && acao.dispositivo){
                const dev = cfg.dispositivos.find(d => semAcento(d.nome) === semAcento(acao.dispositivo));
                if (dev){
                  agendarTimer(dev.nome, acao.acao || 'off', acao.minutos || 15, 'IA Gemini');
                  acoesExecutadas.push(`Timer ${acao.minutos}m para ${dev.nome}`);
                }
              }
            }
          }

          if (acoesExecutadas.length > 0){
            salvarEstado();
            transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
            adicionarHistorico(`IA executou: ${acoesExecutadas.join(', ')}`, 'IA Gemini');
          }

          return {
            motor: 'gemini',
            resposta: parsed.resposta || 'Comando executado.',
            acoes: acoesExecutadas
          };
        }
      }
    } catch (err){
      registrar('Gemini falhou:', err.message);
      if (acoesGemini.length){
        return { motor:'gemini', resposta:'Executei parte do comando e algo falhou no meio: ' + err.message, acoes: acoesGemini };
      }
      registrar('usando NLP local como fallback');
    }
  }

  /* ----------------------------------------------------
     FALLBACK NLP LOCAL INTELIGENTE (SEM INTERNET OU SEM API)
     ---------------------------------------------------- */
  const t = semAcento(fala);
  const acoesExecutadas = [];
  let resposta = '';

  // 1. Temporizador em fala: "desligar tv em 30 minutos" / "apagar luz em 10 min"
  const matchTimer = t.match(/(\d+)\s*(min|minuto|hora|h)/);
  if (matchTimer && /deslig|apag|ligar|acend/.test(t)){
    let qtdMin = parseInt(matchTimer[1], 10);
    if (matchTimer[2].startsWith('h')) qtdMin *= 60;
    const acao = /deslig|apag/.test(t) ? 'off' : 'on';
    const dev = cfg.dispositivos.find(d => t.includes(semAcento(d.nome)));
    if (dev){
      agendarTimer(dev.nome, acao, qtdMin, 'Comando de Voz');
      return {
        motor: 'local',
        resposta: `Programado para ${acao === 'on' ? 'ligar' : 'desligar'} o(a) ${dev.nome} em ${qtdMin} minuto(s).`,
        acoes: [`Timer ${qtdMin}m -> ${dev.nome}`]
      };
    }
  }

  // 2. Intenção de Calor / Temperatura
  if (/calor|quente|abafad|refresc/.test(t)){
    const ar = cfg.dispositivos.find(d => /ar|climatizador|ventilador/.test(semAcento(d.nome)));
    if (ar){
      await executar(ar, true);
      estado[ar.nome] = true;
      acoesExecutadas.push(`${ar.nome} ligado`);
      resposta = `Liguei o ${ar.nome} para refrescar o ambiente.`;
    }
  }

  // 3. Cenas inteligentes por contexto
  if (/dormir|boa noite|vou descansar/.test(t)){
    if (cfg.cenas?.['Boa noite']){
      await executarCena('Boa noite', 'Voz NLP');
      acoesExecutadas.push('Cena Boa noite');
      resposta = 'Modo boa noite ativado. Bons sonhos!';
    }
  } else if (/cinema|filme|netflix/.test(t)){
    if (cfg.cenas?.['Modo cinema']){
      await executarCena('Modo cinema', 'Voz NLP');
      acoesExecutadas.push('Cena Modo cinema');
      resposta = 'Modo cinema ativado. Bom filme!';
    }
  } else if (/bom dia|acordei/.test(t)){
    if (cfg.cenas?.['Bom dia']){
      await executarCena('Bom dia', 'Voz NLP');
      acoesExecutadas.push('Cena Bom dia');
      resposta = 'Bom dia! Sua casa já está pronta.';
    }
  }

  // 4. Comandos por Cômodo / Local: "apagar luzes do quarto", "ligar a sala"
  if (!acoesExecutadas.length && /sala|quarto|cozinha|banheiro|varanda|corredor/.test(t)){
    const localAlvo = ['sala', 'quarto', 'cozinha', 'banheiro', 'varanda', 'corredor'].find(l => t.includes(l));
    if (localAlvo && /ligar|acender|desligar|apagar/.test(t)){
      const ligar = !/deslig|apag/.test(t) && /ligar|acender/.test(t);
      const devsDoLocal = cfg.dispositivos.filter(d => semAcento(d.local).includes(localAlvo));
      for (const d of devsDoLocal){
        await executar(d, ligar);
        estado[d.nome] = ligar;
        acoesExecutadas.push(`${d.nome} -> ${ligar ? 'on' : 'off'}`);
      }
      resposta = `${ligar ? 'Liguei' : 'Desliguei'} os aparelhos do(a) ${localAlvo}.`;
    }
  }

  // 5. Todos os dispositivos: "desligar tudo", "apagar tudo", "ligar tudo"
  if (!acoesExecutadas.length && /tudo|todas as luzes|todos os aparelhos|casa inteira/.test(t)){
    const ligar = !/deslig|apag/.test(t) && /ligar|acender/.test(t);
    for (const d of cfg.dispositivos){
      try {
        await executar(d, ligar);
        estado[d.nome] = ligar;
        acoesExecutadas.push(`${d.nome} -> ${ligar ? 'on' : 'off'}`);
      } catch {}
    }
    resposta = ligar ? 'Tudo foi ligado.' : 'Tudo foi desligado.';
  }

  // 6. Dispositivo específico por correspondência fonética / semântica
  if (!acoesExecutadas.length && /ligar|acender|ativar|desligar|apagar|desativar/.test(t)){
    const ligar = !/deslig|apag|desativ/.test(t) && /ligar|acender|ativar/.test(t);
    const dev = cfg.dispositivos.find(d => t.includes(semAcento(d.nome)));
    if (dev){
      await executar(dev, ligar);
      estado[dev.nome] = ligar;
      acoesExecutadas.push(`${dev.nome} -> ${ligar ? 'on' : 'off'}`);
      resposta = `${dev.nome} ${ligar ? 'ligado' : 'desligado'}.`;
    }
  }

  // 7. Pergunta sobre o estado da casa: "o que tá ligado?", "quais luzes tão acesas?"
  if (!acoesExecutadas.length && /o que ta ligado|o que esta ligado|quais luzes|status da casa/.test(t)){
    const ligados = cfg.dispositivos.filter(d => !!estado[d.nome]).map(d => d.nome);
    if (ligados.length === 0){
      resposta = 'Todos os aparelhos estão desligados no momento.';
    } else {
      resposta = `Estão ligados agora: ${ligados.join(', ')}.`;
    }
  }

  if (acoesExecutadas.length > 0){
    salvarEstado();
    transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
    adicionarHistorico(`Comando de voz executou: ${acoesExecutadas.join(', ')}`, 'Voz');
  }

  return {
    motor: 'local',
    resposta: resposta || 'Não entendi o comando. Tente, por exemplo: "ligar a luz da sala" ou "desligar tudo".',
    acoes: acoesExecutadas
  };
}

/* ---------------------------------------------------------------------------
   7. SERVIDOR HTTP E ROTAS DA API
   -------------------------------------------------------------------------- */
function tokenConfere(enviado, esperado){
  if (!enviado || !esperado) return false;
  const a = Buffer.from(String(enviado)), b = Buffer.from(String(esperado));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/* Papéis: admin (token principal) > morador > visitante (só leitura).
   Token nunca vai na query, exceto ticket SSE de uso único e 60s. */
function papelDe(req){
  const enviado = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (tokenConfere(enviado, cfg.token)) return 'admin';
  if (tokenConfere(enviado, cfg.acesso?.moradorToken)) return 'morador';
  if (tokenConfere(enviado, cfg.acesso?.visitanteToken)) return 'visitante';
  return null;
}
const NIVEL = { visitante: 1, morador: 2, admin: 3 };
function autorizado(req, papelMinimo = 'visitante'){
  const papel = papelDe(req);
  return !!papel && NIVEL[papel] >= NIVEL[papelMinimo];
}
const ticketsSse = new Map();
function emitirTicketSse(papel){
  const ticket = crypto.randomBytes(24).toString('base64url');
  ticketsSse.set(ticket, { papel, expira: Date.now() + 60000 });
  return ticket;
}
function consumirTicketSse(ticket){
  const t = ticketsSse.get(ticket);
  ticketsSse.delete(ticket);
  if (!t || Date.now() > t.expira) return null;
  return t.papel;
}

const CABECALHOS_SEGURANCA = {
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'SAMEORIGIN',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'geolocation=(self), microphone=(self)'
};
function responder(res, status, dados){
  res.writeHead(status, {
    'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store',
    ...CABECALHOS_SEGURANCA
  });
  res.end(JSON.stringify(dados));
}

function corpoDe(req){
  return new Promise((ok, falhar) => {
    let d = '', estourou = false;
    req.on('data', p => {
      d += p;
      if (d.length > 1e6 && !estourou){ estourou = true; const e = new Error('Corpo muito grande'); e.status = 413; falhar(e); req.destroy(); }
    });
    req.on('end', () => {
      if (estourou) return;
      try { ok(d ? JSON.parse(d) : {}); }
      catch { const e = new Error('JSON inválido no corpo'); e.status = 400; falhar(e); }
    });
    req.on('error', falhar);
  });
}

const tentativas = new Map();
function excedeu(ip, limite = 300){
  const j = Date.now(), r = tentativas.get(ip) || { n:0, t:j };
  if (j - r.t > 60000){ r.n = 0; r.t = j; }
  r.n++; tentativas.set(ip, r);
  if (tentativas.size > 5000){
    for (const [k, v] of tentativas) if (j - v.t > 60000) tentativas.delete(k);
  }
  return r.n > limite;
}
const falhasAuth = new Map();
function authBloqueado(ip){
  const r = falhasAuth.get(ip);
  return !!r && r.n >= 20 && Date.now() - r.t < 300000;
}
function registrarFalhaAuth(ip){
  const r = falhasAuth.get(ip) || { n:0, t:Date.now() };
  if (Date.now() - r.t > 300000){ r.n = 0; r.t = Date.now(); }
  r.n++; falhasAuth.set(ip, r);
}

/* ---------------------------------------------------------------------------
   PWA & ARQUIVOS ESTÁTICOS
   -------------------------------------------------------------------------- */
const ICONE_PNG = Buffer.from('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', 'base64');

const manifesto = () => JSON.stringify({
  name: 'Hub · ' + (cfg.nome || 'Casa Inteligente'),
  short_name: 'Hub',
  description: 'Controle inteligente da casa: luzes, TV, música, automações e IA.',
  start_url: '/', scope: '/',
  display: 'standalone', orientation: 'any',
  background_color: '#0b1120', theme_color: '#0b1120',
  lang: 'pt-BR',
  icons: [
    { src:'/icone.png', sizes:'512x512', type:'image/png', purpose:'any' },
    { src:'/icone.png', sizes:'512x512', type:'image/png', purpose:'maskable' }
  ]
});

const SERVICE_WORKER = `
const CACHE = 'hub-v8';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([
    '/', '/manifest.webmanifest', '/icone.png',
    '/ui/tokens.css', '/ui/layout.css', '/ui/components.css',
    '/ui/icons.js', '/ui/components.js', '/ui/app.js'
  ])).then(() => self.skipWaiting()).catch(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin !== self.location.origin) return;
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/google/')) return;
  e.respondWith(
    fetch(e.request).then(r => {
      const copia = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copia)).catch(() => {});
      return r;
    }).catch(() => caches.match(e.request).then(m => m || caches.match('/')))
  );
});
`;

async function registrarPresenca(pessoa, emCasa){
  if (!pessoa || typeof emCasa !== 'boolean') throw new Error('Informe pessoa e emCasa (true/false)');
  const antes = presencaAtual[pessoa];
  presencaAtual[pessoa] = { emCasa, desde: new Date().toISOString() };
  adicionarHistorico(`${pessoa} ${emCasa ? 'chegou em casa' : 'saiu de casa'}`, 'Presença');
  transmitir('presenca', { presenca: presencaAtual });
  let cena = null;
  if (antes && antes.emCasa !== emCasa){
    const nomeCena = emCasa ? cfg.presenca?.cenaAoChegar : cfg.presenca?.cenaAoSair;
    if (nomeCena && cfg.cenas?.[nomeCena]) cena = await executarCena(nomeCena, 'Presença');
  }
  return { ok: true, presenca: presencaAtual, cena };
}

/* Módulo opcional do Google Home */
let GoogleHome = null;
try { GoogleHome = require('./google-home.js'); }
catch { console.log('  (google-home.js não encontrado — integração com Google Home desativada)'); }

/* ---------------------------------------------------------------------------
   8. DISPATCHER PRINCIPAL
   -------------------------------------------------------------------------- */
function origemPermitida(req){
  const origem = req.headers.origin;
  if (!origem) return false;
  const lista = Array.isArray(cfg.acesso?.origensPermitidas) ? cfg.acesso.origensPermitidas : [];
  return lista.includes(origem);
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const rota = url.pathname;
  const ip = req.socket.remoteAddress;

  /* CORS só para origens declaradas (painel no GitHub Pages, por exemplo).
     Sem declaração, cross-origin continua bloqueado. */
  if (origemPermitida(req)){
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS'){
    if (!origemPermitida(req)) return responder(res, 403, { erro:'Origem não permitida' });
    res.writeHead(204, {
      ...CABECALHOS_SEGURANCA,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '600'
    });
    return res.end();
  }

  if (excedeu(ip)) return responder(res, 429, { erro:'Muitas requisições' });

  /* Servir Interface Web do Hub — NENHUM segredo vai para a página */
  if (rota === '/' || rota === '/index.html' || rota === '/hub_inteligente.html'){
    const arquivo = fs.existsSync(ARQ_HUB) ? ARQ_HUB : path.join(PASTA, 'index.html');
    if (!fs.existsSync(arquivo)) return responder(res, 404, { erro:'Arquivo do hub não encontrado na pasta' });
    let html = fs.readFileSync(arquivo, 'utf8');
    const injectConfig = '<script>window.__PONTE_CONFIG__ = ' + JSON.stringify({
      port: PORTA,
      hasGemini: !!(cfg.gemini?.chave || process.env.GEMINI_API_KEY),
      versao: VERSAO
    }) + ';</script>';
    if (html.includes('</head>')) html = html.replace('</head>', injectConfig + '\n</head>');
    res.writeHead(200, {
      'Content-Type':'text/html; charset=utf-8',
      'Cache-Control':'no-cache',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https: http:; frame-src https://open.spotify.com; connect-src 'self' https: http:; media-src 'self' https: http:",
      ...CABECALHOS_SEGURANCA
    });
    return res.end(html);
  }

  /* Servir módulos estáticos da interface (/ui/*.css, /ui/*.js) com contenção de caminho */
  if (rota.startsWith('/ui/') && req.method === 'GET'){
    const nomeArq = rota.slice('/ui/'.length);
    if (!/^[a-z0-9._-]+\.(css|js)$/i.test(nomeArq)) return responder(res, 404, { erro:'Arquivo não encontrado' });
    const raizUi = path.resolve(PASTA, 'ui');
    const alvo = path.resolve(raizUi, nomeArq);
    if (!alvo.startsWith(raizUi + path.sep) || !fs.existsSync(alvo)) return responder(res, 404, { erro:'Arquivo não encontrado' });
    const mime = nomeArq.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'public, max-age=300',
      ...CABECALHOS_SEGURANCA
    });
    return res.end(fs.readFileSync(alvo));
  }

  if (rota === '/manifest.webmanifest'){
    res.writeHead(200, { 'Content-Type':'application/manifest+json; charset=utf-8' });
    return res.end(manifesto());
  }
  if (rota === '/sw.js'){
    res.writeHead(200, { 'Content-Type':'text/javascript; charset=utf-8', 'Cache-Control':'no-cache' });
    return res.end(SERVICE_WORKER);
  }
  if (rota === '/icone.png'){
    res.writeHead(200, { 'Content-Type':'image/png', 'Cache-Control':'public, max-age=86400' });
    return res.end(ICONE_PNG);
  }

  /* Saúde pública mínima (sem vazar estado da casa) */
  if (rota === '/api/saude' && req.method === 'GET'){
    return responder(res, 200, { ok: true, nome: 'ponte-hub-inteligente', versao: VERSAO, uptimeSegundos: Math.floor((Date.now() - INICIO) / 1000) });
  }

  /* Google Home Cloud-to-cloud */
  if (GoogleHome && rota.startsWith('/google/')){
    const tratado = await GoogleHome.tratar(req, res, url, {
      cfg,
      estado: () => estado,
      definirEstado: (nome, valor) => {
        estado[nome] = valor;
        salvarEstado();
        transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
        adicionarHistorico(`${nome} ${valor ? 'ligado' : 'desligado'} via Google Home`, 'Google Home');
      },
      executar,
      executarCena: nome => executarCena(nome, 'Google Home'),
      registrar
    });
    if (tratado !== false) return;
    return responder(res, 404, { erro:'Rota desconhecida' });
  }

  /* SSE em tempo real — ticket de uso único, token nunca na URL */
  if (rota === '/api/stream' && req.method === 'GET'){
    const papel = consumirTicketSse(url.searchParams.get('ticket') || '');
    if (!papel) return responder(res, 401, { erro:'Ticket inválido ou expirado' });
    if (sseClientes.size >= 50) return responder(res, 429, { erro:'Muitos painéis conectados' });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      ...CABECALHOS_SEGURANCA
    });
    res.write('event: conectado\ndata: ' + JSON.stringify({ estado, timers, automacoes, dispositivos: dispositivosPublicos() }) + '\n\n');
    sseClientes.add(res);
    req.on('close', () => sseClientes.delete(res));
    return;
  }

  if (!rota.startsWith('/api/') && rota !== '/device') return responder(res, 404, { erro:'Rota desconhecida' });

  if (authBloqueado(ip)) return responder(res, 429, { erro:'Muitas tentativas inválidas; aguarde alguns minutos' });
  const papel = papelDe(req);
  if (!papel){
    registrarFalhaAuth(ip);
    registrar('acesso negado de', ip, rota);
    return responder(res, 401, { erro:'Token inválido' });
  }
  const papelMinimo = rota === '/api/config/salvar' || rota.startsWith('/api/backup') || rota === '/api/recarregar'
      || rota === '/api/energia/leitura' || (rota === '/api/historico' && req.method === 'DELETE')
    ? 'admin'
    : (rota === '/api/logs' || rota === '/api/metricas' ? 'morador'
    : (req.method === 'GET' ? 'visitante' : 'morador'));
  if (NIVEL[papel] < NIVEL[papelMinimo])
    return responder(res, 403, { erro:'Seu acesso (' + papel + ') não permite esta ação' });

  try {
    /* Estado dos Dispositivos */
    if (rota === '/api/estado' && req.method === 'GET'){
      return responder(res, 200, {
        estado,
        dispositivos: dispositivosPublicos(),
        timers,
        automacoes,
        cenas: Object.keys(cfg.cenas || {}),
        modoFerias,
        presenca: presencaAtual,
        sensores,
        papel
      });
    }

    /* Energia: medida real separada da estimativa declarada */
    if (rota === '/api/energia' && req.method === 'GET'){
      return responder(res, 200, { ok: true, ...resumoEnergia() });
    }
    if (rota === '/api/energia/leitura' && req.method === 'POST'){
      const { dispositivo, kwhAcumulado, potenciaW } = await corpoDe(req);
      if (!dispositivo || !Number.isFinite(Number(kwhAcumulado)))
        return responder(res, 400, { erro:'Informe dispositivo e kwhAcumulado (leitura do medidor)' });
      registrarLeituraEnergia(dispositivo, Number(kwhAcumulado), Number(potenciaW));
      return responder(res, 200, { ok: true, ...resumoEnergia() });
    }

    /* Modo Férias / Presença Simulada */
    if (rota === '/api/modo-ferias' && req.method === 'GET'){
      return responder(res, 200, { ok: true, modoFerias });
    }
    if (rota === '/api/modo-ferias' && req.method === 'POST'){
      const corpo = await corpoDe(req);
      modoFerias = typeof corpo.ativo === 'boolean' ? corpo.ativo : !modoFerias;
      adicionarHistorico(`Modo Férias ${modoFerias ? 'ATIVADO 🛡️' : 'desativado'}`, 'Segurança');
      transmitir('modo_ferias', { modoFerias });
      return responder(res, 200, { ok: true, modoFerias });
    }

    /* Descoberta de Aparelhos na LAN */
    if (rota === '/api/descobrir' && req.method === 'POST'){
      const achados = await descobrirAparelhosLAN();
      return responder(res, 200, { ok: true, achados });
    }

    /* Webhooks de entrada (Atalhos/Tasker/HA) — só POST, sem fake */
    if (rota === '/api/webhook/campainha' && req.method === 'POST'){
      registrar('campainha tocou');
      transmitir('campainha', { em: new Date().toISOString() });
      if (cfg.notificacoes && cfg.notificacoes.webhookUrl)
        notificar('Campainha tocou').catch(() => {});
      return responder(res, 200, { ok: true });
    }
    if (rota.startsWith('/api/webhook/')){
      if (req.method !== 'POST') return responder(res, 405, { erro:'Use POST' });
      const acaoWebhook = rota.replace('/api/webhook/', '');
      const corpo = await corpoDe(req).catch(() => ({}));
      if (acaoWebhook === 'acionar'){
        const dispositivo = corpo.dispositivo || corpo.id || url.searchParams.get('dispositivo') || url.searchParams.get('id');
        const acao = corpo.acao || url.searchParams.get('acao') || 'toggle';
        if (!dispositivo) return responder(res, 400, { erro: 'Dispositivo faltando' });
        if (!['on','off','toggle'].includes(acao)) return responder(res, 400, { erro:'Ação precisa ser on, off ou toggle' });
        const dev = cfg.dispositivos.find(d => d.nome === dispositivo || d.id === dispositivo);
        if (!dev) return responder(res, 404, { erro:'Dispositivo não encontrado: ' + dispositivo });
        const ligar = acao === 'toggle' ? !estado[dev.nome] : acao === 'on';
        const via = await executar(dev, ligar);
        estado[dev.nome] = ligar; salvarEstado();
        transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
        adicionarHistorico(`${dev.nome} ${ligar ? 'ligado' : 'desligado'} via Webhook`, 'Webhook');
        return responder(res, 200, { ok: true, dispositivo: dev.nome, ligado: ligar, via,
          confirmado: dev.via === 'shelly' ? true : !!dev._confirmado });
      }
      if (acaoWebhook === 'cena'){
        const nomeCena = corpo.nome || url.searchParams.get('nome');
        if (!nomeCena) return responder(res, 400, { erro: 'Nome da cena faltando' });
        const r = await executarCena(nomeCena, 'Webhook');
        return responder(res, r.falhas ? 207 : 200, { ok: !r.falhas, ...r });
      }
      if (acaoWebhook === 'presenca'){
        return responder(res, 200, await registrarPresenca(corpo.pessoa, corpo.emCasa));
      }
      return responder(res, 404, { erro:'Webhook desconhecido' });
    }

    /* Salvar configuração (admin) — valida e nunca devolve segredos */
    if (rota === '/api/config/salvar' && req.method === 'POST'){
      const corpo = await corpoDe(req);
      if (!corpo || typeof corpo !== 'object') return responder(res, 400, { erro: 'Dados inválidos' });
      if (corpo.dispositivos !== undefined){
        if (!Array.isArray(corpo.dispositivos) || corpo.dispositivos.length > 500)
          return responder(res, 400, { erro:'dispositivos precisa ser uma lista de até 500 itens' });
        const nomes = new Set();
        for (const d of corpo.dispositivos){
          if (!d || typeof d.nome !== 'string' || !d.nome.trim() || typeof d.via !== 'string' || !d.via)
            return responder(res, 400, { erro:'Cada dispositivo precisa de nome e via' });
          if (nomes.has(d.nome)) return responder(res, 400, { erro:'Nome de dispositivo duplicado: ' + d.nome });
          nomes.add(d.nome);
        }
        cfg.dispositivos = corpo.dispositivos;
      }
      if (corpo.cenas !== undefined){
        if (!corpo.cenas || typeof corpo.cenas !== 'object' || Array.isArray(corpo.cenas))
          return responder(res, 400, { erro:'cenas precisa ser um objeto' });
        cfg.cenas = corpo.cenas;
      }
      if (corpo.rokuIp !== undefined) cfg.roku = { ...cfg.roku, ip: String(corpo.rokuIp || '') };
      if (corpo.tarifaKwh !== undefined){
        const t = Number(corpo.tarifaKwh);
        if (!Number.isFinite(t) || t < 0) return responder(res, 400, { erro:'tarifaKwh inválida' });
        cfg.energia = { ...cfg.energia, tarifaKwh: t };
      }
      if (corpo.localizacao !== undefined){
        const { latitude, longitude } = corpo.localizacao || {};
        cfg.localizacao = { latitude: latitude ?? null, longitude: longitude ?? null };
      }
      salvarJsonAtomico(ARQ_CONFIG, cfg, true);
      adicionarHistorico('Configurações da ponte salvas e aplicadas', 'Painel');
      transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
      return responder(res, 200, { ok: true, dispositivos: dispositivosPublicos(), cenas: Object.keys(cfg.cenas || {}) });
    }

    /* Comandar dispositivo — desconhecido é 404, nunca sucesso simulado */
    if ((rota === '/api/comando' || rota === '/device' || rota === '/api/device') && req.method === 'POST'){
      const corpo = await corpoDe(req);
      const dispositivo = corpo.dispositivo || corpo.id;
      const acao = corpo.acao || corpo.action;
      if (!dispositivo) return responder(res, 400, { erro:'Dispositivo obrigatório' });
      if (!['on','off','toggle','luz',true,false].includes(acao))
        return responder(res, 400, { erro:'Ação precisa ser on, off, toggle ou luz' });
      const dev = cfg.dispositivos.find(d => d.nome === dispositivo || d.id === dispositivo);
      if (!dev) return responder(res, 404, { erro:'Dispositivo não encontrado: ' + dispositivo });
      let ajustes;
      if (acao === 'luz') {
        try { ajustes = parametrosLuz(dev, corpo); }
        catch (erro) { return responder(res, 400, { erro: erro.message }); }
      }
      const ligar = acao === 'toggle' ? !estado[dev.nome] : (acao === 'luz' || acao === 'on' || acao === true);
      const via = await executar(dev, ligar, ajustes);
      estado[dev.nome] = ligar; salvarEstado();
      transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
      adicionarHistorico(`${dev.nome} ${ligar ? 'ligado' : 'desligado'} · ${via}`, 'Web (' + papel + ')');
      registrar(dev.nome, ligar ? 'ligado' : 'desligado', '·', via);
      return responder(res, 200, { ok:true, via, ligado: ligar, dispositivo: dev.nome,
        confirmado: acao !== 'luz' && (dev.via === 'shelly' || !!dev._confirmado) });
    }

    /* Assistente de Inteligência Artificial */
    if (rota === '/api/assistente' && req.method === 'POST'){
      const { comando, contexto } = await corpoDe(req);
      if (!comando) return responder(res, 400, { erro: 'Comando não informado' });
      const resultado = await processarComandoIA(comando, contexto);
      return responder(res, 200, { ok: true, ...resultado });
    }

    /* Sleep Timers */
    if (rota === '/api/timers' && req.method === 'GET'){
      return responder(res, 200, { timers });
    }
    if (rota === '/api/timer' && req.method === 'POST'){
      const { dispositivo, acao, minutos } = await corpoDe(req);
      if (!dispositivo) return responder(res, 400, { erro: 'Dispositivo obrigatório' });
      const timerCriado = agendarTimer(dispositivo, acao, minutos, 'Usuário');
      return responder(res, 200, { ok: true, timer: timerCriado });
    }
    if (rota === '/api/timer' && req.method === 'DELETE'){
      const { id } = await corpoDe(req);
      const cancelado = cancelarTimer(id);
      return responder(res, 200, { ok: cancelado });
    }

    /* Automações */
    if (rota === '/api/automacoes' && req.method === 'GET'){
      return responder(res, 200, { automacoes });
    }
    if (rota === '/api/automacoes' && req.method === 'POST'){
      const corpo = await corpoDe(req);
      if (Array.isArray(corpo.automacoes)){
        if (corpo.automacoes.length > 200) return responder(res, 400, { erro:'Limite de 200 automações' });
        for (const a of corpo.automacoes){
          if (!a || typeof a.nome !== 'string' || !['horario','solar'].includes(a.tipo))
            return responder(res, 400, { erro:'Automação inválida: nome e tipo (horario|solar) são obrigatórios' });
          if (a.tipo === 'horario' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.hora || ''))
            return responder(res, 400, { erro:'Automação "' + a.nome + '": hora precisa ser HH:MM' });
          if (a.dias !== undefined && (!Array.isArray(a.dias) || a.dias.some(d => d < 0 || d > 6)))
            return responder(res, 400, { erro:'Automação "' + a.nome + '": dias precisa ser lista de 0 a 6' });
        }
        automacoes = corpo.automacoes;
        salvarAutomacoes();
        transmitir('automacoes', automacoes);
        return responder(res, 200, { ok: true, automacoes });
      }
      return responder(res, 400, { erro: 'Formato inválido' });
    }

    /* Histórico */
    if (rota === '/api/notas' && req.method === 'GET'){
      return responder(res, 200, { notas });
    }
    if (rota === '/api/notas' && req.method === 'POST'){
      const corpo = await corpoDe(req);
      const texto = String(corpo.texto || '').trim().slice(0, 500);
      if (!texto) return responder(res, 400, { erro:'texto vazio' });
      const nota = { id: Date.now().toString(36), texto, tipo: corpo.tipo === 'compra' ? 'compra' : 'nota',
        feito: false, criadaEm: new Date().toISOString(), autor: papel };
      notas.unshift(nota); notas = notas.slice(0, 200); salvarNotas();
      transmitir('notas', { notas });
      return responder(res, 201, { nota });
    }
    if (rota === '/api/notas' && req.method === 'DELETE'){
      const corpo = await corpoDe(req);
      const antes = notas.length;
      notas = corpo.id ? notas.filter(n => n.id !== corpo.id)
        : notas.map(n => n.id === corpo.alternar ? { ...n, feito: !n.feito } : n);
      salvarNotas(); transmitir('notas', { notas });
      return responder(res, 200, { ok:true, removidas: antes - notas.length, notas });
    }
    if (rota === '/api/cofre' && req.method === 'GET'){
      const pasta = path.join(PASTA, 'cofre');
      let arquivos = [];
      try {
        arquivos = fs.readdirSync(pasta).map(nome => ({
          nome, bytes: fs.statSync(path.join(pasta, nome)).size }));
      } catch {}
      return responder(res, 200, { arquivos });
    }
    if (rota === '/api/cofre' && req.method === 'POST'){
      if (papel !== 'admin') return responder(res, 403, { erro:'cofre é só do admin' });
      const corpo = await corpoDe(req);
      const nome = path.basename(String(corpo.nome || '')).slice(0, 120);
      const conteudo = Buffer.from(String(corpo.conteudoBase64 || ''), 'base64');
      if (!nome || !conteudo.length) return responder(res, 400, { erro:'nome/conteúdo vazios' });
      if (conteudo.length > 5 * 1024 * 1024) return responder(res, 413, { erro:'máximo 5 MB por arquivo' });
      const pasta = path.join(PASTA, 'cofre');
      fs.mkdirSync(pasta, { recursive: true });
      fs.writeFileSync(path.join(pasta, nome), conteudo, { mode: 0o600 });
      registrar('cofre: guardou', nome);
      return responder(res, 201, { ok: true, nome, bytes: conteudo.length });
    }
    if (rota === '/api/sistema' && req.method === 'GET'){
      let discoLivre = null;
      try {
        const st = fs.statfsSync(PASTA);
        discoLivre = st.bavail * st.bsize;
      } catch {}
      return responder(res, 200, {
        versao: VERSAO, uptimeSegundos: Math.floor(process.uptime()),
        memoriaMB: Math.round(process.memoryUsage().rss / 1048576),
        discoLivreMB: discoLivre == null ? null : Math.round(discoLivre / 1048576),
        node: process.version, plataforma: process.platform
      });
    }
    if (rota === '/api/smoke' && req.method === 'GET'){
      const testes = [];
      const checar = (nome, ok) => testes.push({ nome, ok: !!ok });
      checar('config carregada', !!cfg);
      checar('dispositivos é lista', Array.isArray(cfg.dispositivos));
      checar('histórico é lista', Array.isArray(historico));
      checar('notas é lista', Array.isArray(notas));
      checar('energia presente', !!energia);
      return responder(res, 200, { ok: testes.every(t => t.ok), testes });
    }
    if (rota === '/api/atualizar' && req.method === 'POST'){
      if (papel !== 'admin') return responder(res, 403, { erro:'atualizar é só do admin' });
      const { execFile } = require('child_process');
      const resultado = await new Promise(resolve => {
        execFile('git', ['pull', '--ff-only'], { cwd: PASTA, timeout: 60000 },
          (erro, stdout, stderr) => resolve({
            ok: !erro, saida: String(stdout || '').slice(0, 500),
            erro: erro ? String(stderr || erro.message).slice(0, 500) : null }));
      });
      registrar('atualização solicitada:', resultado.ok ? 'ok' : resultado.erro);
      return responder(res, resultado.ok ? 200 : 502, {
        ...resultado,
        observacao: 'reinicie a ponte para aplicar (no Termux: feche e abra, ou o boot sobe sozinho)' });
    }
    if (rota === '/api/historico' && req.method === 'GET'){
      return responder(res, 200, { historico });
    }
    if (rota === '/api/historico' && req.method === 'DELETE'){
      historico = [];
      salvarHistorico();
      transmitir('historico_limpo', {});
      return responder(res, 200, { ok: true });
    }

    /* Roku */
    if (rota === '/api/roku' && req.method === 'POST'){
      const { tecla } = await corpoDe(req);
      const via = await roku(tecla);
      adicionarHistorico(`Comando Roku: ${tecla}`, 'Roku');
      return responder(res, 200, { ok:true, via });
    }

    /* IFTTT */
    if (rota === '/api/ifttt' && req.method === 'POST'){
      const { evento } = await corpoDe(req);
      const via = await ifttt(evento);
      adicionarHistorico(`IFTTT disparado: ${evento}`, 'IFTTT');
      return responder(res, 200, { ok:true, via });
    }

    /* Executar Cena */
    if (rota === '/api/cena' && req.method === 'POST'){
      const { nome } = await corpoDe(req);
      const r = await executarCena(nome, 'Painel Web');
      return responder(res, r.falhas ? 207 : 200, { ok: !r.falhas, ...r, estado });
    }

    /* Sincronizar */
    if (rota === '/api/sincronizar' && req.method === 'POST'){
      await sincronizar();
      return responder(res, 200, { ok:true, estado });
    }

    /* Recarregar Config */
    if (rota === '/api/recarregar' && req.method === 'POST'){
      cfg = aplicarEnv(carregarConfig());
      Tuya.token = null;
      if (clienteMqtt){ try { await clienteMqtt.fechar(); } catch {} clienteMqtt = null; }
      sensoresMqttIniciados = false;
      iniciarSensoresMqtt();
      registrar('configuração recarregada');
      transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
      return responder(res, 200, { ok:true, dispositivos: dispositivosPublicos() });
    }

    /* Ticket SSE */
    if (rota === '/api/stream/ticket' && req.method === 'POST'){
      return responder(res, 200, { ok: true, ticket: emitirTicketSse(papel), expiraEmSegundos: 60 });
    }

    /* Saúde das integrações configuradas (checagem real, sem inventar) */
    if (rota === '/api/integracoes' && req.method === 'GET'){
      const lista = [];
      const checar = async (nome, configurado, fn) => {
        if (!configurado){ lista.push({ nome, configurado: false, online: null }); return; }
        const t0 = Date.now();
        try { await fn(); lista.push({ nome, configurado: true, online: true, latenciaMs: Date.now() - t0 }); }
        catch (e){ lista.push({ nome, configurado: true, online: false, erro: e.message, latenciaMs: Date.now() - t0 }); }
      };
      await checar('Home Assistant', !!(cfg.homeAssistant?.baseUrl && cfg.homeAssistant?.token), async () => {
        const { criarCliente } = moduloIntegracao('home-assistant');
        await criarCliente({ baseUrl: cfg.homeAssistant.baseUrl, token: cfg.homeAssistant.token, timeoutMs: 4000 }).saude();
      });
      await checar('MQTT', !!cfg.mqtt?.host, async () => { await mqttPublicar('hub/ponte/saude', JSON.stringify({ data: new Date().toISOString() })); });
      await checar('Hue', !!(cfg.hue?.ip && cfg.hue?.usuario), async () => {
        const { Hue } = moduloIntegracao('hue');
        const r = await new Hue({ host: cfg.hue.ip, username: cfg.hue.usuario, timeoutMs: 4000 }).saude();
        if (r && r.ok === false) throw new Error(r.erro || 'bridge inacessível');
      });
      await checar('Roku', !!cfg.roku?.ip, async () => {
        const r = await fetch('http://' + cfg.roku.ip + ':8060/query/device-info', { signal: AbortSignal.timeout(3000) });
        if (!r.ok) throw new Error('Roku respondeu ' + r.status);
      });
      await checar('Tuya', !!(cfg.tuya?.clientId && cfg.tuya?.secret), async () => { await Tuya.pegarToken(); });
      lista.push({ nome:'IFTTT', configurado: !!cfg.ifttt?.chave, online: null, observacao:'sem endpoint de saúde; só confirma no disparo' });
      lista.push({ nome:'Gemini', configurado: !!(cfg.gemini?.chave || process.env.GEMINI_API_KEY), online: null, observacao:'só confirma no uso' });
      lista.push({ nome:'Google Home', configurado: !!GoogleHome, online: null, observacao:'cloud-to-cloud via túnel HTTPS' });
      return responder(res, 200, { ok: true, integracoes: lista });
    }

    /* Info real do dispositivo (firmware/estado) quando a integração oferece */
    if (rota === '/api/dispositivo/info' && req.method === 'GET'){
      const nome = url.searchParams.get('nome') || '';
      const dev = cfg.dispositivos.find(d => d.nome === nome);
      if (!dev) return responder(res, 404, { erro:'Dispositivo não encontrado: ' + nome });
      if (dev.via === 'shelly' && dev.ip){
        const { Shelly } = moduloIntegracao('shelly');
        const sh = new Shelly({ host: dev.ip, canal: dev.canal || 0 });
        return responder(res, 200, { ok:true, info: await sh.infoSistema(), estado: await sh.estado() });
      }
      if (dev.via === 'kasa' && dev.ip){
        const { ClienteKasa } = moduloIntegracao('kasa');
        const kasa = new ClienteKasa({ host: dev.ip });
        return responder(res, 200, { ok:true, info: await kasa.info() });
      }
      if (dev.via === 'home-assistant' && dev.entityId && cfg.homeAssistant?.baseUrl){
        const { criarCliente } = moduloIntegracao('home-assistant');
        const ha = criarCliente({ baseUrl: cfg.homeAssistant.baseUrl, token: cfg.homeAssistant.token });
        return responder(res, 200, { ok:true, estado: await ha.estado(dev.entityId) });
      }
      if (dev.via === 'tuya' && dev.id){
        return responder(res, 200, { ok:true, ligado: await Tuya.status(dev.id) });
      }
      return responder(res, 501, { erro:'A via ' + dev.via + ' não oferece leitura de info/estado' });
    }

    /* Presença */
    if (rota === '/api/presenca' && req.method === 'GET')
      return responder(res, 200, { ok: true, presenca: presencaAtual });
    if (rota === '/api/presenca' && req.method === 'POST'){
      const corpo = await corpoDe(req);
      return responder(res, 200, await registrarPresenca(corpo.pessoa, corpo.emCasa));
    }

    /* Logs recentes */
    if (rota === '/api/logs' && req.method === 'GET')
      return responder(res, 200, { ok: true, logs: logsRecentes.slice(0, 100) });

    /* Métricas Prometheus */
    if (rota === '/api/metricas' && req.method === 'GET'){
      const linhas = [
        '# TYPE hub_uptime_segundos gauge',
        'hub_uptime_segundos ' + Math.floor((Date.now() - INICIO) / 1000),
        '# TYPE hub_dispositivos gauge',
        'hub_dispositivos ' + cfg.dispositivos.length,
        'hub_dispositivos_ligados ' + cfg.dispositivos.filter(d => estado[d.nome]).length,
        'hub_timers_ativos ' + timers.length,
        'hub_automacoes_ativas ' + automacoes.filter(a => a.ativo).length,
        'hub_paineis_conectados ' + sseClientes.size,
        'hub_energia_medida_kwh ' + resumoEnergia().medida.kwh
      ];
      res.writeHead(200, { 'Content-Type':'text/plain; version=0.0.4; charset=utf-8', 'Cache-Control':'no-store', ...CABECALHOS_SEGURANCA });
      return res.end(linhas.join('\n') + '\n');
    }

    /* OpenAPI resumida */
    if (rota === '/api/openapi.json' && req.method === 'GET'){
      return responder(res, 200, {
        openapi: '3.0.3',
        info: { title: 'Hub de Casa Inteligente — Ponte', version: VERSAO },
        paths: Object.fromEntries([
          '/api/saude','/api/estado','/api/comando','/api/cena','/api/assistente','/api/timers','/api/timer',
          '/api/automacoes','/api/historico','/api/energia','/api/energia/leitura','/api/modo-ferias',
          '/api/descobrir','/api/roku','/api/ifttt','/api/sincronizar','/api/integracoes','/api/presenca',
          '/api/logs','/api/metricas','/api/backup','/api/backup/restaurar','/api/config/salvar','/api/stream/ticket'
        ].map(p => [p, { summary: 'ver docs/GUIA-INSTALACAO.md' }]))
      });
    }

    /* Backup (admin): config + estado; contém segredos, trate como senha */
    if (rota === '/api/backup' && req.method === 'GET'){
      return responder(res, 200, {
        ok: true, geradoEm: new Date().toISOString(), versao: VERSAO,
        aviso: 'Este backup contém segredos (tokens e chaves). Guarde como senha.',
        config: cfg, estado, timers, automacoes, historico: historico.slice(0, 500),
        energia, presenca: presencaAtual
      });
    }
    if (rota === '/api/backup/restaurar' && req.method === 'POST'){
      const corpo = await corpoDe(req);
      if (!corpo || !corpo.config || !Array.isArray(corpo.config.dispositivos))
        return responder(res, 400, { erro:'Backup inválido: config.dispositivos ausente' });
      const nomesBk = new Set();
      for (const d of corpo.config.dispositivos){
        if (!d || typeof d.nome !== 'string' || !d.nome.trim() || typeof d.via !== 'string' || !d.via)
          return responder(res, 400, { erro:'Backup inválido: dispositivo sem nome/via' });
        if (nomesBk.has(d.nome)) return responder(res, 400, { erro:'Backup inválido: nome duplicado ' + d.nome });
        nomesBk.add(d.nome);
      }
      cfg = aplicarEnv({ ...carregarConfig(), ...corpo.config });
      salvarJsonAtomico(ARQ_CONFIG, cfg, true);
      if (corpo.estado && typeof corpo.estado === 'object'){ estado = corpo.estado; salvarEstado(); }
      if (Array.isArray(corpo.timers)){ timers = corpo.timers; salvarTimers(); }
      if (Array.isArray(corpo.automacoes)){ automacoes = corpo.automacoes; salvarAutomacoes(); }
      if (Array.isArray(corpo.historico)){ historico = corpo.historico.slice(0, 500); salvarHistorico(); }
      if (corpo.energia && typeof corpo.energia === 'object'){ energia = corpo.energia; salvarEnergia(); }
      if (corpo.presenca && typeof corpo.presenca === 'object') presencaAtual = corpo.presenca;
      adicionarHistorico('Backup restaurado pelo painel', 'Admin');
      transmitir('estado', { estado, dispositivos: dispositivosPublicos() });
      return responder(res, 200, { ok: true, dispositivos: dispositivosPublicos() });
    }

    return responder(res, 404, { erro:'Rota desconhecida' });
  } catch (e){
    registrar('falhou:', e.message);
    notificar('Falha no hub: ' + e.message).catch(() => {});
    return responder(res, e.status || 502, { erro: e.message });
  }
});

servidor.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error('\n  ERRO: a porta ' + PORTA + ' já está em uso. Feche o outro programa ou mude PORT.\n');
  else console.error('\n  ERRO ao subir o servidor:', e.message, '\n');
  process.exitCode = 1;
});
servidor.listen(PORTA, HOST, () => {
  console.log('\n  ================================================');
  console.log('  HUB DE CASA INTELIGENTE — PONTE NO AR');
  console.log('  Porta: ' + PORTA);
  console.log('  Token: (no arquivo ponte.config.json — não é exibido aqui)');
  console.log('  Local: http://localhost:' + PORTA);
  console.log('  Gemini IA: ' + (cfg.gemini?.chave || process.env.GEMINI_API_KEY ? 'Ativo 🧠' : 'Não configurado (usando NLP local)'));
  console.log('  ================================================\n');
  sincronizar();
  setInterval(sincronizar, 60000);
  /* Backup automático diário (mantém os 7 últimos em backups/) */
  const fazerBackupAutomatico = () => {
    try {
      const pasta = path.join(PASTA, 'backups');
      fs.mkdirSync(pasta, { recursive: true });
      const nome = 'backup-' + new Date().toISOString().slice(0, 10) + '.json';
      salvarJsonAtomico(path.join(pasta, nome), {
        exportadoEm: new Date().toISOString(), versao: VERSAO,
        config: cfg, estado, timers, automacoes, historico: historico.slice(0, 500),
        energia, presenca: presencaAtual
      });
      const arquivos = fs.readdirSync(pasta).filter(a => a.startsWith('backup-')).sort();
      while (arquivos.length > 7) fs.unlinkSync(path.join(pasta, arquivos.shift()));
      registrar('backup automático · ' + nome);
    } catch (e){ registrar('backup automático falhou:', e.message); }
  };
  fazerBackupAutomatico();
  setInterval(fazerBackupAutomatico, 24 * 60 * 60 * 1000);
  /* Heartbeat: avisa o webhook configurado que o hub está vivo */
  setInterval(() => {
    if (cfg.notificacoes && cfg.notificacoes.heartbeatUrl)
      fetch(cfg.notificacoes.heartbeatUrl, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origem: 'hub-casa-inteligente', versao: VERSAO,
          uptimeSegundos: Math.floor(process.uptime()) }),
        signal: AbortSignal.timeout(8000) }).catch(() => {});
  }, 5 * 60 * 1000);
  iniciarSensoresMqtt();
  if (HOST === '0.0.0.0') console.log('  AVISO: escutando em todas as interfaces (LAN). Para fora de casa, use Tailscale/Cloudflare Tunnel — nunca abra porta no roteador.');
});
