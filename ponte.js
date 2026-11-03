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
  cenas: {
    'Modo cinema': [ { dispositivo:'Luz da sala', acao:'off' }, { roku:'PowerOn' } ],
    'Boa noite':   [ { tudo:'off' } ],
    'Bom dia':     [ { dispositivo:'Luz da sala', acao:'on' } ]
  },
  dispositivos: [
    { nome:'Luz da sala',      local:'Sala',    icone:'💡', cor:'brand', via:'ifttt',   on:'luz_sala_on', off:'luz_sala_off' },
    { nome:'Ar condicionado',  local:'Quarto',  icone:'❄️', cor:'cyan',  via:'ifttt',   on:'ar_on',       off:'ar_off' },
    { nome:'Abajur',           local:'Quarto',  icone:'🛏️', cor:'iris',  via:'ewelink', ip:'192.168.0.32', deviceid:'1000a74e04' },
    { nome:'TV da sala',       local:'Sala',    icone:'📺', cor:'pulse', via:'roku',    on:'PowerOn',     off:'PowerOff' },
    { nome:'Cafeteira',        local:'Cozinha', icone:'☕', cor:'ok',    via:'tuya',    id:'COLE_O_DEVICE_ID', codigo:'switch_1' }
  ]
};

function carregarConfig(){
  if (!fs.existsSync(ARQ_CONFIG)){
    const novo = { ...CONFIG_EXEMPLO, token: crypto.randomBytes(24).toString('base64url') };
    fs.writeFileSync(ARQ_CONFIG, JSON.stringify(novo, null, 2));
    try { fs.chmodSync(ARQ_CONFIG, 0o600); } catch {}
    console.log('\n  Criei ' + ARQ_CONFIG + ' com um token novo.');
  }
  const cfg = JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8'));
  let mudou = false;
  if (!cfg.token){ cfg.token = crypto.randomBytes(24).toString('base64url'); mudou = true; }
  if (!cfg.google) { cfg.google = { clientId:'hub-residencial', clientSecret:'' }; mudou = true; }
  if (!cfg.google.clientSecret){ cfg.google.clientSecret = crypto.randomBytes(24).toString('base64url'); mudou = true; }
  if (!cfg.cenas) { cfg.cenas = {}; mudou = true; }
  if (!cfg.gemini) { cfg.gemini = { chave: '' }; mudou = true; }
  if (mudou) fs.writeFileSync(ARQ_CONFIG, JSON.stringify(cfg, null, 2));
  return cfg;
}

let cfg = carregarConfig();
if (process.env.PONTE_TOKEN) cfg.token = process.env.PONTE_TOKEN;
if (process.env.IFTTT_KEY) cfg.ifttt = { ...cfg.ifttt, chave: process.env.IFTTT_KEY };
if (process.env.ROKU_IP) cfg.roku = { ...cfg.roku, ip: process.env.ROKU_IP };
if (process.env.TUYA_CLIENT_ID) cfg.tuya = { ...cfg.tuya, clientId: process.env.TUYA_CLIENT_ID };
if (process.env.TUYA_SECRET) cfg.tuya = { ...cfg.tuya, secret: process.env.TUYA_SECRET };
if (process.env.TUYA_REGION) cfg.tuya = { ...cfg.tuya, regiao: process.env.TUYA_REGION };
if (process.env.GEMINI_API_KEY) cfg.gemini = { ...cfg.gemini, chave: process.env.GEMINI_API_KEY };

const PORTA = Number(process.env.PORT) || cfg.porta || 8099;
const HOST = process.env.HOST || '0.0.0.0';

/* ---------------------------------------------------------------------------
   ESTADOS, TIMERS, AUTOMAÇÕES E HISTÓRICO
   -------------------------------------------------------------------------- */
let estado = {};
try { estado = JSON.parse(fs.readFileSync(ARQ_ESTADO, 'utf8')); } catch {}
const salvarEstado = () => fs.writeFile(ARQ_ESTADO, JSON.stringify(estado), () => {});

let timers = [];
try { timers = JSON.parse(fs.readFileSync(ARQ_TIMERS, 'utf8')); } catch {}
const salvarTimers = () => fs.writeFile(ARQ_TIMERS, JSON.stringify(timers), () => {});

let automacoes = [
  { id: 'boa-noite-auto', nome: 'Boa noite automático', ativo: false, tipo: 'horario', hora: '23:59', acao: 'cena', alvo: 'Boa noite' }
];
try {
  if (fs.existsSync(ARQ_AUTOMACOES)) automacoes = JSON.parse(fs.readFileSync(ARQ_AUTOMACOES, 'utf8'));
} catch {}
const salvarAutomacoes = () => fs.writeFile(ARQ_AUTOMACOES, JSON.stringify(automacoes, null, 2), () => {});

let historico = [];
try {
  if (fs.existsSync(ARQ_HISTORICO)) historico = JSON.parse(fs.readFileSync(ARQ_HISTORICO, 'utf8'));
} catch {}
const salvarHistorico = () => fs.writeFile(ARQ_HISTORICO, JSON.stringify(historico.slice(0, 150)), () => {});

let modoFerias = false;
let energia = {
  data: new Date().toLocaleDateString('pt-BR'),
  tarifaKwh: 0.85,
  dispositivos: {}
};
try {
  if (fs.existsSync(ARQ_ENERGIA)) {
    const salva = JSON.parse(fs.readFileSync(ARQ_ENERGIA, 'utf8'));
    if (salva && salva.data === energia.data) energia = salva;
  }
} catch {}
const salvarEnergia = () => fs.writeFile(ARQ_ENERGIA, JSON.stringify(energia), () => {});

function potenciaEstimada(dev){
  if (dev.potenciaWatts) return Number(dev.potenciaWatts);
  const n = (dev.nome || '').toLowerCase();
  if (/ar|climatizador/.test(n)) return 1200;
  if (/cafe|cafeteira/.test(n)) return 800;
  if (/tv|roku|televisao/.test(n)) return 100;
  if (/abajur|luz|lampada|lustre/.test(n)) return 15;
  if (/umidificador|ventilador/.test(n)) return 45;
  return 50;
}

// Monitoramento de energia (a cada 10 segundos)
setInterval(() => {
  const hoje = new Date().toLocaleDateString('pt-BR');
  if (energia.data !== hoje){
    energia.data = hoje;
    energia.dispositivos = {};
  }
  let mudou = false;
  for (const dev of cfg.dispositivos){
    if (estado[dev.nome]){
      if (!energia.dispositivos[dev.nome]){
        energia.dispositivos[dev.nome] = { segundos: 0, watts: potenciaEstimada(dev), kwh: 0 };
      }
      energia.dispositivos[dev.nome].segundos += 10;
      const seg = energia.dispositivos[dev.nome].segundos;
      const w = energia.dispositivos[dev.nome].watts;
      energia.dispositivos[dev.nome].kwh = Number(((seg / 3600) * (w / 1000)).toFixed(3));
      mudou = true;
    }
  }
  if (mudou) salvarEnergia();
}, 10000);

// Simulação de presença (Modo Férias)
let ultimoGatilhoFerias = 0;
setInterval(async () => {
  if (!modoFerias) return;
  const agoraObj = new Date();
  const hora = agoraObj.getHours();
  if (hora >= 18 && hora <= 23){
    if (Date.now() - ultimoGatilhoFerias > (20 + Math.random() * 20) * 60000){
      ultimoGatilhoFerias = Date.now();
      const luzes = cfg.dispositivos.filter(d => /luz|abajur|lampada/.test((d.nome || '').toLowerCase()));
      if (luzes.length){
        const devAleatorio = luzes[Math.floor(Math.random() * luzes.length)];
        const novoEstado = !estado[devAleatorio.nome];
        try {
          await executar(devAleatorio, novoEstado);
          estado[devAleatorio.nome] = novoEstado;
          salvarEstado();
          transmitir('estado', { estado, dispositivos: cfg.dispositivos });
          adicionarHistorico(`[Modo Férias] Simulação: ${devAleatorio.nome} -> ${novoEstado ? 'ligado' : 'desligado'}`, 'Modo Férias');
        } catch {}
      }
    }
  }
}, 30000);

const agora = () => new Date().toLocaleTimeString('pt-BR');
function registrar(...a){
  console.log(agora(), ...a);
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
  if (historico.length > 150) historico.pop();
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
      method: metodo, headers: cabecalhos, body: corpo || undefined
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
    const r = await fetch(cfg.tuya.regiao + caminho, { headers: cabecalhos });
    const d = await r.json();
    if (!d.success) throw new Error('Tuya: login falhou — ' + (d.msg || d.code));
    this.token  = d.result.access_token;
    this.expira = Date.now() + (d.result.expire_time - 120) * 1000;
    return this.token;
  },

  ligar(id, codigo, valor){
    return this.pedir('POST', '/v1.0/iot-03/devices/' + id + '/commands',
      { commands: [{ code: codigo || 'switch_1', value: valor }] });
  },

  async status(id){
    const r = await this.pedir('GET', '/v1.0/iot-03/devices/' + id + '/status');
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
  const r = await fetch('https://maker.ifttt.com/trigger/' + evento + '/with/key/' + cfg.ifttt.chave);
  if (!r.ok) throw new Error('IFTTT respondeu ' + r.status);
  return 'IFTTT · ' + evento;
}

async function roku(tecla, ip){
  const alvo = ip || cfg.roku.ip;
  if (!alvo) throw new Error('IP da Roku não configurado');
  const rota = /^\d+$/.test(String(tecla)) ? 'launch/' : 'keypress/';
  const r = await fetch('http://' + alvo + ':8060/' + rota + tecla, {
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
  const d = await r.json().catch(() => ({}));
  if (d.error && d.error !== 0) throw new Error('eWeLink erro ' + d.error + ' (o aparelho está em modo DIY?)');
  return 'eWeLink · ' + deviceid;
}

async function executar(dev, ligar){
  switch (dev.via){
    case 'ifttt':   return ifttt(ligar ? dev.on : (dev.off || dev.on));
    case 'roku':    return roku(ligar ? (dev.on || 'PowerOn') : (dev.off || 'PowerOff'), dev.ip);
    case 'ewelink': return ewelink(dev.ip, dev.deviceid, ligar);
    case 'tuya':    await Tuya.ligar(dev.id, dev.codigo, ligar); return 'Tuya · ' + dev.id;
    case 'url':     { const u = ligar ? dev.on : dev.off;
                      if (!u) throw new Error('URL não definida');
                      const r = await fetch(u); if (!r.ok) throw new Error('Webhook ' + r.status);
                      return 'Webhook'; }
    default:        return 'Simulado';
  }
}

/* Cenas */
async function executarCena(nome, autor = 'Cena'){
  const passos = (cfg.cenas || {})[nome];
  if (!passos) throw new Error('Cena não encontrada: ' + nome);
  for (const passo of passos){
    if (passo.tudo){
      const ligar = passo.tudo === 'on';
      for (const dev of cfg.dispositivos){
        try {
          await executar(dev, ligar);
          estado[dev.nome] = ligar;
        } catch (e){ registrar('cena:', e.message); }
      }
    } else if (passo.dispositivo){
      const dev = cfg.dispositivos.find(d => d.nome === passo.dispositivo);
      if (!dev){ registrar('cena: dispositivo ausente ·', passo.dispositivo); continue; }
      const ligar = passo.acao === 'on';
      try {
        await executar(dev, ligar);
        estado[dev.nome] = ligar;
      } catch (e){ registrar('cena:', e.message); }
    } else if (passo.roku){
      await roku(passo.roku).catch(e => registrar('cena:', e.message));
    } else if (passo.ifttt){
      await ifttt(passo.ifttt).catch(e => registrar('cena:', e.message));
    }
    if (passo.esperar) await new Promise(r => setTimeout(r, passo.esperar));
  }
  salvarEstado();
  adicionarHistorico(`Cena "${nome}" ativada`, autor);
  transmitir('estado', { estado, dispositivos: cfg.dispositivos });
  registrar('cena executada ·', nome);
  return nome;
}

/* Lê o estado real de quem sabe responder (Tuya) */
async function sincronizar(){
  let mudou = false;
  for (const dev of cfg.dispositivos){
    if (dev.via !== 'tuya' || !dev.id) continue;
    try {
      const s = await Tuya.status(dev.id);
      if (s !== null && estado[dev.nome] !== s){
        estado[dev.nome] = s;
        mudou = true;
      }
    } catch {}
  }
  if (mudou){
    salvarEstado();
    transmitir('estado', { estado, dispositivos: cfg.dispositivos });
  }
}

/* ---------------------------------------------------------------------------
   3b. DESCOBERTA AUTOMÁTICA DE DISPOSITIVOS NA REDE LOCAL (SSDP + LAN)
   -------------------------------------------------------------------------- */
async function descobrirAparelhosLAN(tempoMs = 2500){
  const resultados = { roku: [], ewelink: [] };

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
        if (/roku/i.test(m.toString()) && !resultados.roku.includes(r.address)){
          resultados.roku.push(r.address);
        }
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
  const min = Math.max(1, Number(minutos) || 1);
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
        transmitir('estado', { estado, dispositivos: cfg.dispositivos });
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
    if (auto.tipo === 'horario' && auto.hora === hhmm){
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
            transmitir('estado', { estado, dispositivos: cfg.dispositivos });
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

      const urlGemini = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${chaveGemini}`;
      const resp = await fetch(urlGemini, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpoReq),
        signal: AbortSignal.timeout(9000)
      });

      if (resp.ok){
        const jsonResp = await resp.json();
        const textoGerado = jsonResp.candidates?.[0]?.content?.parts?.[0]?.text;
        if (textoGerado){
          const parsed = JSON.parse(textoGerado);
          const acoesExecutadas = [];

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
            transmitir('estado', { estado, dispositivos: cfg.dispositivos });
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
      registrar('Gemini falhou, usando NLP local:', err.message);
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
      const ligar = /ligar|acender/.test(t);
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
    const ligar = /ligar|acender/.test(t);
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
    const ligar = /ligar|acender|ativar/.test(t);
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
    transmitir('estado', { estado, dispositivos: cfg.dispositivos });
    adicionarHistorico(`Comando de voz executou: ${acoesExecutadas.join(', ')}`, 'Voz');
  }

  return {
    motor: 'local',
    resposta: resposta || 'Compreendi seu comando.',
    acoes: acoesExecutadas
  };
}

/* ---------------------------------------------------------------------------
   7. SERVIDOR HTTP E ROTAS DA API
   -------------------------------------------------------------------------- */
function autorizado(req, url){
  const cabecalho = req.headers.authorization || '';
  let enviado = cabecalho.replace(/^Bearer\s+/i, '').trim();
  if (!enviado && url && url.searchParams.get('token')){
    enviado = url.searchParams.get('token').trim();
  }
  if (!enviado) return false;
  const a = Buffer.from(enviado), b = Buffer.from(cfg.token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function responder(res, status, dados){
  res.writeHead(status, {
    'Content-Type':'application/json; charset=utf-8',
    'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Headers':'Authorization, Content-Type',
    'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS',
    'Cache-Control':'no-store'
  });
  res.end(JSON.stringify(dados));
}

function corpoDe(req){
  return new Promise(ok => {
    let d = '';
    req.on('data', p => { d += p; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch { ok({}); } });
  });
}

const tentativas = new Map();
function excedeu(ip){
  const j = Date.now(), r = tentativas.get(ip) || { n:0, t:j };
  if (j - r.t > 60000){ r.n = 0; r.t = j; }
  r.n++; tentativas.set(ip, r);
  return r.n > 200;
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
  background_color: '#0a0b10', theme_color: '#0a0b10',
  lang: 'pt-BR',
  icons: [
    { src:'/icone.png', sizes:'512x512', type:'image/png', purpose:'any' },
    { src:'/icone.png', sizes:'512x512', type:'image/png', purpose:'maskable' }
  ]
});

const SERVICE_WORKER = `
const CACHE = 'hub-v2';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/manifest.webmanifest', '/icone.png']))
    .then(() => self.skipWaiting()).catch(() => self.skipWaiting()));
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

/* Módulo opcional do Google Home */
let GoogleHome = null;
try { GoogleHome = require('./google-home.js'); }
catch { console.log('  (google-home.js não encontrado — integração com Google Home desativada)'); }

/* ---------------------------------------------------------------------------
   8. DISPATCHER PRINCIPAL
   -------------------------------------------------------------------------- */
const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const rota = url.pathname;
  const ip = req.socket.remoteAddress;

  if (req.method === 'OPTIONS'){
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS'
    });
    return res.end();
  }

  if (excedeu(ip)) return responder(res, 429, { erro:'Muitas requisições' });

  /* Servir Interface Web do Hub */
  if (rota === '/' || rota === '/index.html' || rota === '/hub_inteligente.html'){
    const arquivo = fs.existsSync(ARQ_HUB) ? ARQ_HUB : path.join(PASTA, 'index.html');
    if (!fs.existsSync(arquivo)) return responder(res, 404, { erro:'Arquivo do hub não encontrado na pasta' });
    res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' });
    let html = fs.readFileSync(arquivo, 'utf8');
    const injectConfig = `<script>window.__PONTE_CONFIG__ = {
      token: ${JSON.stringify(cfg.token)},
      port: ${PORTA},
      ifttt: ${JSON.stringify(cfg.ifttt?.chave || '')},
      roku: ${JSON.stringify(cfg.roku?.ip || '')},
      hasGemini: ${JSON.stringify(!!(cfg.gemini?.chave || process.env.GEMINI_API_KEY))}
    };</script>`;
    if (html.includes('</head>')) {
      html = html.replace('</head>', injectConfig + '\n</head>');
    }
    return res.end(html);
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

  /* Endpoint de Saúde */
  if (rota === '/api/saude'){
    const kwhTotal = Object.values(energia.dispositivos || {}).reduce((acc, d) => acc + (d.kwh || 0), 0);
    return responder(res, 200, {
      ok: true,
      nome: 'ponte-hub-inteligente',
      autenticacao: true,
      recursos: {
        gemini: !!(cfg.gemini?.chave || process.env.GEMINI_API_KEY),
        ifttt: !!cfg.ifttt?.chave,
        roku: !!cfg.roku?.ip,
        tuya: !!cfg.tuya?.clientId,
        google: !!GoogleHome
      },
      timersAtivos: timers.length,
      automacoesAtivas: automacoes.filter(a => a.ativo).length,
      modoFerias,
      kwhHoje: Number(kwhTotal.toFixed(2))
    });
  }

  /* Google Home Cloud-to-cloud */
  if (GoogleHome && rota.startsWith('/google/')){
    const tratado = await GoogleHome.tratar(req, res, url, {
      cfg,
      estado: () => estado,
      definirEstado: (nome, valor) => {
        estado[nome] = valor;
        salvarEstado();
        transmitir('estado', { estado, dispositivos: cfg.dispositivos });
        adicionarHistorico(`${nome} ${valor ? 'ligado' : 'desligado'} via Google Home`, 'Google Home');
      },
      executar,
      executarCena: nome => executarCena(nome, 'Google Home'),
      registrar
    });
    if (tratado !== false) return;
    return responder(res, 404, { erro:'Rota desconhecida' });
  }

  /* Rota SSE em Tempo Real */
  if (rota === '/api/stream' && req.method === 'GET'){
    if (!autorizado(req, url)){
      return responder(res, 401, { erro:'Token inválido' });
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    res.write(`event: conectado\ndata: ${JSON.stringify({ estado, timers, automacoes })}\n\n`);
    sseClientes.add(res);
    req.on('close', () => sseClientes.delete(res));
    return;
  }

  if (!rota.startsWith('/api/') && rota !== '/device') return responder(res, 404, { erro:'Rota desconhecida' });

  if (!autorizado(req, url)){
    registrar('acesso negado de', ip, rota);
    return responder(res, 401, { erro:'Token inválido' });
  }

  try {
    /* Estado dos Dispositivos */
    if (rota === '/api/estado' && req.method === 'GET'){
      return responder(res, 200, {
        estado,
        dispositivos: cfg.dispositivos,
        timers,
        automacoes,
        cenas: Object.keys(cfg.cenas || {}),
        modoFerias,
        energia
      });
    }

    /* Monitor de Energia e Consumo */
    if (rota === '/api/energia' && req.method === 'GET'){
      const kwhTotal = Object.values(energia.dispositivos || {}).reduce((acc, d) => acc + (d.kwh || 0), 0);
      const custoEstimado = Number((kwhTotal * (energia.tarifaKwh || 0.85)).toFixed(2));
      return responder(res, 200, {
        ok: true,
        energia,
        kwhTotal: Number(kwhTotal.toFixed(3)),
        custoEstimadoReais: custoEstimado
      });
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

    /* Webhooks Universais de Entrada (Siri Shortcuts, Tasker, Home Assistant) */
    if (rota.startsWith('/api/webhook/')){
      const acaoWebhook = rota.replace('/api/webhook/', '');
      if (acaoWebhook === 'acionar'){
        const dispositivo = url.searchParams.get('dispositivo') || url.searchParams.get('id');
        const acao = url.searchParams.get('acao') || 'toggle';
        if (!dispositivo) return responder(res, 400, { erro: 'Dispositivo faltando' });
        const dev = cfg.dispositivos.find(d => d.nome === dispositivo || d.id === dispositivo);
        const ligar = acao === 'toggle' ? !estado[dispositivo] : (acao === 'on' || acao === 'true');
        if (dev) {
          const via = await executar(dev, ligar);
          estado[dev.nome] = ligar;
          salvarEstado();
          transmitir('estado', { estado, dispositivos: cfg.dispositivos });
          adicionarHistorico(`${dev.nome} ${ligar ? 'ligado' : 'desligado'} via Webhook`, 'Webhook');
          return responder(res, 200, { ok: true, dispositivo: dev.nome, ligado: ligar, via });
        }
        estado[dispositivo] = ligar;
        salvarEstado();
        transmitir('estado', { estado, dispositivos: cfg.dispositivos });
        return responder(res, 200, { ok: true, dispositivo, ligado: ligar, via: 'Simulado' });
      } else if (acaoWebhook === 'cena'){
        const nomeCena = url.searchParams.get('nome');
        if (!nomeCena) return responder(res, 400, { erro: 'Nome da cena faltando' });
        await executarCena(nomeCena, 'Webhook');
        return responder(res, 200, { ok: true, cena: nomeCena });
      }
    }

    /* Salvar Configuração Completa pela Interface */
    if (rota === '/api/config/salvar' && req.method === 'POST'){
      const corpo = await corpoDe(req);
      if (corpo && typeof corpo === 'object'){
        if (corpo.rokuIp !== undefined) cfg.roku = { ...cfg.roku, ip: corpo.rokuIp };
        if (corpo.geminiKey !== undefined) cfg.gemini = { chave: corpo.geminiKey };
        if (corpo.dispositivos && Array.isArray(corpo.dispositivos)) cfg.dispositivos = corpo.dispositivos;
        if (corpo.cenas && typeof corpo.cenas === 'object') cfg.cenas = corpo.cenas;
        fs.writeFileSync(ARQ_CONFIG, JSON.stringify(cfg, null, 2));
        adicionarHistorico('Configurações da ponte salvas e aplicadas', 'Painel');
        transmitir('estado', { estado, dispositivos: cfg.dispositivos });
        return responder(res, 200, { ok: true, cfg });
      }
      return responder(res, 400, { erro: 'Dados inválidos' });
    }

    /* Comandar Dispositivo */
    if ((rota === '/api/comando' || rota === '/device' || rota === '/api/device') && req.method === 'POST'){
      const corpo = await corpoDe(req);
      const dispositivo = corpo.dispositivo || corpo.id;
      const acao = corpo.acao || corpo.action;
      const dev = cfg.dispositivos.find(d => d.nome === dispositivo || d.id === dispositivo);

      if (!dev) {
        const ligar = acao === 'toggle' ? !estado[dispositivo] : (acao === 'on' || acao === true);
        estado[dispositivo] = ligar;
        salvarEstado();
        transmitir('estado', { estado, dispositivos: cfg.dispositivos });
        adicionarHistorico(`${dispositivo} ${ligar ? 'ligado' : 'desligado'}`, 'Web');
        return responder(res, 200, { ok:true, via:'Simulado', ligado: ligar });
      }

      const ligar = acao === 'toggle' ? !estado[dev.nome] : (acao === 'on' || acao === true);
      const via = await executar(dev, ligar);
      estado[dev.nome] = ligar;
      salvarEstado();
      transmitir('estado', { estado, dispositivos: cfg.dispositivos });
      adicionarHistorico(`${dev.nome} ${ligar ? 'ligado' : 'desligado'} · ${via}`, 'Web');
      registrar(dev.nome, ligar ? 'ligado' : 'desligado', '·', via);
      return responder(res, 200, { ok:true, via, ligado: ligar });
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
        automacoes = corpo.automacoes;
        salvarAutomacoes();
        transmitir('automacoes', automacoes);
        return responder(res, 200, { ok: true, automacoes });
      }
      return responder(res, 400, { erro: 'Formato inválido' });
    }

    /* Histórico */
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
      await executarCena(nome, 'Painel Web');
      return responder(res, 200, { ok:true, cena:nome, estado });
    }

    /* Sincronizar */
    if (rota === '/api/sincronizar' && req.method === 'POST'){
      await sincronizar();
      return responder(res, 200, { ok:true, estado });
    }

    /* Recarregar Config */
    if (rota === '/api/recarregar' && req.method === 'POST'){
      cfg = carregarConfig();
      Tuya.token = null;
      registrar('configuração recarregada');
      transmitir('estado', { estado, dispositivos: cfg.dispositivos });
      return responder(res, 200, { ok:true, dispositivos: cfg.dispositivos });
    }

    return responder(res, 404, { erro:'Rota desconhecida' });
  } catch (e){
    registrar('falhou:', e.message);
    return responder(res, 502, { erro: e.message });
  }
});

servidor.listen(PORTA, HOST, () => {
  console.log('\n  ================================================');
  console.log('  HUB DE CASA INTELIGENTE — PONTE NO AR');
  console.log('  Porta: ' + PORTA);
  console.log('  Token: ' + cfg.token);
  console.log('  Local: http://localhost:' + PORTA);
  console.log('  Gemini IA: ' + (cfg.gemini?.chave || process.env.GEMINI_API_KEY ? 'Ativo 🧠' : 'Não configurado (usando NLP local)'));
  console.log('  ================================================\n');
  sincronizar();
  setInterval(sincronizar, 60000);
});
