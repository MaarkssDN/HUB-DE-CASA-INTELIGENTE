/* =============================================================================
   INTEGRAÇÃO COM O GOOGLE HOME  (Cloud-to-cloud)
   Módulo opcional da ponte. Faz o hub aparecer no app Google Home como um
   fabricante de verdade: os aparelhos e as cenas viram dispositivos do Google,
   e o comando de voz funciona de qualquer lugar.

   Precisa de um projeto em console.home.google.com (grátis, pode ficar em
   modo de teste para uso próprio) apontando para três endereços da sua ponte:

     Authorization URL : https://SUA-PONTE/google/auth
     Token URL         : https://SUA-PONTE/google/token
     Fulfillment URL   : https://SUA-PONTE/google/fulfillment

   O Google exige HTTPS — use o túnel do Cloudflare, não o IP local.
   ========================================================================== */
'use strict';

const crypto = require('node:crypto');
const fs     = require('node:fs');
const path   = require('node:path');

const ARQ_TOKENS = path.join(__dirname, 'ponte.google-tokens.json');

/* Códigos de autorização vivem só na memória, 10 minutos */
const codigos = new Map();
/* Tokens sobrevivem a reinício da ponte */
let tokens = { acesso:{}, atualizacao:{} };
try { tokens = JSON.parse(fs.readFileSync(ARQ_TOKENS, 'utf8')); } catch {}
const salvarTokens = () => {
  fs.writeFile(ARQ_TOKENS, JSON.stringify(tokens), () => {});
  try { fs.chmodSync(ARQ_TOKENS, 0o600); } catch {}
};

const gerar = () => crypto.randomBytes(32).toString('base64url');
const VALIDADE = 24 * 3600;

function tokenValido(req){
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const reg = tokens.acesso[t];
  if (!reg) return false;
  if (Date.now() > reg.expira){ delete tokens.acesso[t]; salvarTokens(); return false; }
  return true;
}

function corpoBruto(req, limite = 2e5){
  return new Promise(ok => {
    let d = '';
    req.on('data', p => { d += p; if (d.length > limite) req.destroy(); });
    req.on('end', () => ok(d));
  });
}

function json(res, status, dados){
  res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(JSON.stringify(dados));
}

/* ---------------------------------------------------------------------------
   Tela de login do vínculo de contas
   -------------------------------------------------------------------------- */
function paginaLogin(params, erro){
  const campos = ['client_id','redirect_uri','state','response_type','user_locale']
    .map(k => '<input type="hidden" name="' + k + '" value="' + escapar(params.get(k) || '') + '">').join('');
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar ao Google Home</title>
<style>
body{background:#0d0e14;color:#f2f4f8;font-family:system-ui,-apple-system,sans-serif;
  display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}
form{background:#171922;border:1px solid #2b2f40;border-radius:18px;padding:28px;width:min(380px,100%)}
h1{font-size:1.25rem;margin:0 0 6px}p{color:#868ea3;font-size:.9rem;line-height:1.5;margin:0 0 20px}
input[type=password]{width:100%;box-sizing:border-box;background:#0a0b10;border:1px solid #2b2f40;
  border-radius:12px;padding:13px;color:#fff;font-size:1rem}
button{width:100%;margin-top:14px;background:#00c0d8;border:0;border-radius:12px;padding:14px;
  font-weight:600;font-size:1rem;color:#03171a;cursor:pointer}
.erro{color:#fb475e;font-size:.88rem;margin-bottom:12px}
</style></head><body>
<form method="POST">
  <h1>Conectar sua casa</h1>
  <p>O Google Home está pedindo acesso à sua ponte. Cole o token da ponte para autorizar.</p>
  ${erro ? '<div class="erro">' + escapar(erro) + '</div>' : ''}
  <input type="password" name="token" placeholder="Token da ponte" autofocus required>
  ${campos}
  <button type="submit">Autorizar</button>
</form></body></html>`;
}
function escapar(s){
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/* ---------------------------------------------------------------------------
   Tradução: dispositivos da ponte  →  esquema do Google
   -------------------------------------------------------------------------- */
function tipoGoogle(dev){
  if (dev.google && dev.google.tipo) return dev.google.tipo;
  const texto = (dev.nome + ' ' + (dev.icone || '')).toLowerCase();
  if (/luz|lâmpada|lampada|abajur|lustre|led|💡|🛏/.test(texto)) return 'action.devices.types.LIGHT';
  if (/tomada|plug|cafeteira|carregador|☕|🔌/.test(texto))      return 'action.devices.types.OUTLET';
  return 'action.devices.types.SWITCH';
}

function sync(ctx){
  const lista = ctx.cfg.dispositivos.filter(d => d.via !== 'simulado' || d.google).map(dev => ({
    id: 'dev:' + dev.nome,
    type: tipoGoogle(dev),
    traits: ['action.devices.traits.OnOff'],
    name: { name: dev.nome, defaultNames: [dev.nome], nicknames: [dev.nome] },
    roomHint: dev.local || undefined,
    willReportState: false,
    deviceInfo: { manufacturer:'Hub Residencial', model: dev.via, hwVersion:'1', swVersion:'1' }
  }));

  Object.keys(ctx.cfg.cenas || {}).forEach(nome => {
    lista.push({
      id: 'cena:' + nome,
      type: 'action.devices.types.SCENE',
      traits: ['action.devices.traits.Scene'],
      name: { name: nome, defaultNames: [nome], nicknames: [nome] },
      willReportState: false,
      attributes: { sceneReversible: false },
      deviceInfo: { manufacturer:'Hub Residencial', model:'cena', hwVersion:'1', swVersion:'1' }
    });
  });

  return lista;
}

function query(ids, ctx){
  const saida = {};
  ids.forEach(({ id }) => {
    if (id.startsWith('cena:')){ saida[id] = { online:true, status:'SUCCESS' }; return; }
    const nome = id.slice(4);
    const existe = ctx.cfg.dispositivos.some(d => d.nome === nome);
    saida[id] = existe
      ? { online:true, status:'SUCCESS', on: !!ctx.estado()[nome] }
      : { status:'ERROR', errorCode:'deviceNotFound' };
  });
  return saida;
}

async function execute(comandos, ctx){
  const respostas = [];
  for (const grupo of comandos){
    for (const alvo of grupo.devices){
      for (const execucao of grupo.execution){
        try {
          if (alvo.id.startsWith('cena:')){
            await ctx.executarCena(alvo.id.slice(5));
            respostas.push({ ids:[alvo.id], status:'SUCCESS' });
            continue;
          }
          const nome = alvo.id.slice(4);
          const dev = ctx.cfg.dispositivos.find(d => d.nome === nome);
          if (!dev){ respostas.push({ ids:[alvo.id], status:'ERROR', errorCode:'deviceNotFound' }); continue; }
          if (execucao.command !== 'action.devices.commands.OnOff'){
            respostas.push({ ids:[alvo.id], status:'ERROR', errorCode:'functionNotSupported' }); continue;
          }
          const ligar = !!execucao.params.on;
          await ctx.executar(dev, ligar);
          ctx.definirEstado(nome, ligar);
          ctx.registrar('Google Home ·', nome, ligar ? 'ligado' : 'desligado');
          respostas.push({ ids:[alvo.id], status:'SUCCESS', states:{ online:true, on:ligar } });
        } catch (e){
          ctx.registrar('Google Home falhou:', e.message);
          respostas.push({ ids:[alvo.id], status:'ERROR', errorCode:'deviceOffline' });
        }
      }
    }
  }
  return respostas;
}

/* ---------------------------------------------------------------------------
   Roteador do módulo
   -------------------------------------------------------------------------- */
async function tratar(req, res, url, ctx){
  const rota = url.pathname;
  const google = ctx.cfg.google || {};

  /* 1. Autorização — o Google abre isto no navegador do usuário */
  if (rota === '/google/auth'){
    if (req.method === 'GET'){
      if (url.searchParams.get('client_id') !== google.clientId){
        res.writeHead(400, { 'Content-Type':'text/plain; charset=utf-8' });
        return res.end('client_id não confere com ponte.config.json');
      }
      res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' });
      return res.end(paginaLogin(url.searchParams));
    }
    if (req.method === 'POST'){
      const dados = new URLSearchParams(await corpoBruto(req));
      if (dados.get('client_id') !== google.clientId){
        res.writeHead(400); return res.end('client_id inválido');
      }
      const enviado = Buffer.from(dados.get('token') || '');
      const esperado = Buffer.from(ctx.cfg.token);
      const ok = enviado.length === esperado.length && crypto.timingSafeEqual(enviado, esperado);
      if (!ok){
        ctx.registrar('Google Home: token recusado no vínculo');
        res.writeHead(401, { 'Content-Type':'text/html; charset=utf-8' });
        return res.end(paginaLogin(dados, 'Token não confere. Tente de novo.'));
      }
      const codigo = gerar();
      codigos.set(codigo, { expira: Date.now() + 600000, redirect: dados.get('redirect_uri') });
      const destino = new URL(dados.get('redirect_uri'));
      destino.searchParams.set('code', codigo);
      if (dados.get('state')) destino.searchParams.set('state', dados.get('state'));
      ctx.registrar('Google Home: conta vinculada');
      res.writeHead(302, { Location: destino.toString() });
      return res.end();
    }
  }

  /* 2. Troca de código por tokens */
  if (rota === '/google/token' && req.method === 'POST'){
    const d = new URLSearchParams(await corpoBruto(req));
    if (d.get('client_id') !== google.clientId || d.get('client_secret') !== google.clientSecret){
      return json(res, 400, { error:'invalid_client' });
    }
    const emitir = () => {
      const acesso = gerar();
      tokens.acesso[acesso] = { expira: Date.now() + VALIDADE * 1000 };
      /* limpa tokens vencidos */
      Object.keys(tokens.acesso).forEach(k => { if (Date.now() > tokens.acesso[k].expira) delete tokens.acesso[k]; });
      return acesso;
    };

    if (d.get('grant_type') === 'authorization_code'){
      const reg = codigos.get(d.get('code'));
      if (!reg || Date.now() > reg.expira) return json(res, 400, { error:'invalid_grant' });
      codigos.delete(d.get('code'));
      const atualizacao = gerar();
      tokens.atualizacao[atualizacao] = { criado: Date.now() };
      const acesso = emitir();
      salvarTokens();
      return json(res, 200, {
        token_type:'Bearer', access_token: acesso, refresh_token: atualizacao, expires_in: VALIDADE
      });
    }

    if (d.get('grant_type') === 'refresh_token'){
      if (!tokens.atualizacao[d.get('refresh_token')]) return json(res, 400, { error:'invalid_grant' });
      const acesso = emitir();
      salvarTokens();
      return json(res, 200, { token_type:'Bearer', access_token: acesso, expires_in: VALIDADE });
    }

    return json(res, 400, { error:'unsupported_grant_type' });
  }

  /* 3. Fulfillment — SYNC, QUERY, EXECUTE, DISCONNECT */
  if (rota === '/google/fulfillment' && req.method === 'POST'){
    if (!tokenValido(req)) return json(res, 401, { error:'invalid_token' });
    let pedido = {};
    try { pedido = JSON.parse(await corpoBruto(req)); } catch {}
    const entrada = (pedido.inputs || [])[0] || {};
    const id = pedido.requestId;

    if (entrada.intent === 'action.devices.SYNC'){
      return json(res, 200, { requestId:id, payload:{ agentUserId:'hub-residencial', devices: sync(ctx) } });
    }
    if (entrada.intent === 'action.devices.QUERY'){
      return json(res, 200, { requestId:id, payload:{ devices: query(entrada.payload.devices || [], ctx) } });
    }
    if (entrada.intent === 'action.devices.EXECUTE'){
      const commands = await execute(entrada.payload.commands || [], ctx);
      return json(res, 200, { requestId:id, payload:{ commands } });
    }
    if (entrada.intent === 'action.devices.DISCONNECT'){
      tokens = { acesso:{}, atualizacao:{} }; salvarTokens();
      ctx.registrar('Google Home: conta desvinculada');
      return json(res, 200, {});
    }
    return json(res, 400, { requestId:id, payload:{ errorCode:'notSupported' } });
  }

  return false;
}

module.exports = { tratar };
