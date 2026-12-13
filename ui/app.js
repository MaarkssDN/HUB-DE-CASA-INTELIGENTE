/* ============================================================================
   HUB DE CASA INTELIGENTE — CONTROLADOR PRINCIPAL (ui/app.js)
   Regra: sem leitura real, o estado é "desconhecido"; sem medição real,
   não há número. Comando só confirma com resposta real da integração.
   ============================================================================ */
'use strict';

(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const { esc, toast, openModal, closeModal, confirmDialog, promptDialog,
          safeArithmeticEval, renderEnergyBars, renderQrSvg } = window.HubUI;
  const Icons = window.HubIcons;

  const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function parseJSONSeguro(texto, padrao) {
    try { const v = JSON.parse(texto); return v == null ? padrao : v; } catch { return padrao; }
  }

  const VIAS_CONHECIDAS = [
    'home-assistant', 'mqtt', 'zigbee2mqtt', 'shelly', 'hue',
    'esphome', 'kasa', 'tuya', 'roku', 'ewelink', 'ifttt', 'url', 'webhook'
  ];
  const VIA_ALIASES = { homeassistant: 'home-assistant', ha: 'home-assistant', webhook: 'url' };
  const normalizarVia = v => {
    const raw = String(v || '').trim().toLowerCase();
    return VIA_ALIASES[raw] || raw;
  };

  const PADRAO = {
    nome: 'Casa', pessoa: '', voz: false, tema: 'light', lat: '', lon: '',
    roku: '', rokuApps: '', bridge: '', bridgeToken: '',
    spotifyId: '', spotifyRedirect: '', playlist: '', devices: []
  };

  let CFG = carregarConfig();
  let viewAtiva = 'overview';
  let comodoAtivo = 'Todos';
  let timersAtivos = [];
  let automacoesAtivas = [];
  let automacoesCarregadas = false;
  let editandoAutomacao = -1;
  let estados = {};
  let sensoresAtuais = {};
  let ultimoResumoEnergia = null;
  let papelAtual = null;
  let ultimoErroPonte = '';
  let favoritos = new Set(parseJSONSeguro(localStorage.getItem('hub_favoritos'), []));
  let devicesDraft = [];

  /* ---------- CONFIGURAÇÃO LOCAL ---------- */
  function carregarConfig() {
    const salvo = parseJSONSeguro(localStorage.getItem('hub_cfg'), {});
    const cfg = Object.assign({}, PADRAO, (salvo && typeof salvo === 'object') ? salvo : {});
    delete cfg.gemini; delete cfg.ifttt;
    if (!Array.isArray(cfg.devices)) cfg.devices = [];
    cfg.devices = cfg.devices.filter(d => d && typeof d === 'object' && d.nome);
    if (!cfg.bridge && location.protocol.startsWith('http') && location.origin !== 'null') {
      cfg.bridge = location.origin;
    }
    return cfg;
  }

  function salvarConfig() {
    const { nome, pessoa, voz, tema, lat, lon, roku, rokuApps, bridge, bridgeToken,
            spotifyId, spotifyRedirect, playlist, devices } = CFG;
    localStorage.setItem('hub_cfg', JSON.stringify({
      nome, pessoa, voz, tema, lat, lon, roku, rokuApps, bridge, bridgeToken,
      spotifyId, spotifyRedirect, playlist, devices
    }));
  }

  function aplicarTema(suave = false) {
    if (suave) document.documentElement.classList.add('theme-switching');
    const isLight = CFG.tema === 'light';
    document.documentElement.dataset.theme = isLight ? 'light' : 'dark';
    const metaTheme = $('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isLight ? '#fff3d8' : '#101114');
    const themeBtn = $('#btn-theme');
    if (themeBtn) {
      themeBtn.innerHTML = Icons.svg(isLight ? 'moon' : 'sun');
      themeBtn.setAttribute('aria-label', isLight ? 'Mudar para tema escuro' : 'Mudar para tema claro');
      themeBtn.title = isLight ? 'Tema escuro' : 'Tema claro';
    }
    const railTheme = $('#rail-theme-btn');
    if (railTheme) {
      railTheme.innerHTML = Icons.svg(isLight ? 'moon' : 'sun');
      railTheme.setAttribute('aria-label', isLight ? 'Mudar para tema escuro' : 'Mudar para tema claro');
      railTheme.title = isLight ? 'Tema escuro' : 'Tema claro';
    }
    if (suave) requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('theme-switching')));
  }

  function atualizarIdentidadeCasa() {
    const nomeCasa = CFG.nome || 'Casa';
    document.title = 'Hub · ' + nomeCasa;
    const h1 = $('#home-title');
    if (h1) h1.textContent = nomeCasa === 'Casa' ? 'Minha casa' : nomeCasa;
    const railName = $('#rail-home-name');
    if (railName) railName.textContent = nomeCasa;
  }

  function atualizarBotaoVoz() {
    const btn = $('#btn-voice-toggle');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(!!CFG.voz));
    btn.innerHTML = Icons.svg(CFG.voz ? 'volume' : 'volumeOff');
    btn.setAttribute('aria-label', CFG.voz ? 'Silenciar resposta falada' : 'Ativar resposta falada');
    btn.title = CFG.voz ? 'Voz ativa (clique para silenciar)' : 'Voz silenciada (clique para ativar)';
  }

  aplicarTema();
  atualizarIdentidadeCasa();
  atualizarBotaoVoz();

  /* ---------- ATIVIDADE E FALA ---------- */
  function registrar(msg) {
    const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    for (const id of ['#log', '#history-log']) {
      const log = $(id);
      if (!log) continue;
      const linha = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = hora;
      linha.append(b, document.createTextNode(' · ' + msg));
      log.prepend(linha);
      while (log.children.length > 50) log.lastChild.remove();
    }
  }

  let ultimaFala = '';
  function falar(texto, forcar = false) {
    ultimaFala = texto;
    if ((!CFG.voz && !forcar) || !window.speechSynthesis) return;
    const f = new SpeechSynthesisUtterance(texto);
    f.lang = 'pt-BR';
    f.rate = Number(localStorage.getItem('hub_fala_rate')) || 1.05;
    const vozEscolhida = speechSynthesis.getVoices().find(v => v.name === localStorage.getItem('hub_voz'));
    if (vozEscolhida) f.voice = vozEscolhida;
    speechSynthesis.cancel();
    speechSynthesis.speak(f);
  }

  /* ---------- PONTE (única via autenticada) ---------- */
  function ponteBase() { return (CFG.bridge || '').replace(/\/$/, ''); }

  async function ponteFetch(caminho, opcoes = {}) {
    if (!CFG.bridge) throw new Error('Ponte não configurada (abra Configurações)');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opcoes.timeout || 12000);
    try {
      const r = await fetch(ponteBase() + caminho, {
        method: opcoes.method || 'GET',
        signal: ctrl.signal,
        headers: Object.assign(
          opcoes.body !== undefined ? { 'Content-Type': 'application/json' } : {},
          CFG.bridgeToken ? { Authorization: 'Bearer ' + CFG.bridgeToken } : {}
        ),
        body: opcoes.body !== undefined ? JSON.stringify(opcoes.body) : undefined
      });
      const texto = await r.text();
      const dados = texto ? parseJSONSeguro(texto, null) : null;
      if (!r.ok) {
        const msg = (dados && (dados.erro || dados.error || dados.mensagem)) ||
          (r.status === 401 ? 'Token da ponte ausente ou incorreto' :
           r.status === 403 ? 'Seu perfil de acesso não permite esta ação' :
           'Ponte respondeu HTTP ' + r.status);
        const e = new Error(msg);
        e.status = r.status;
        throw e;
      }
      return dados;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('A ponte não respondeu dentro do tempo limite');
      throw e;
    } finally {
      clearTimeout(t);
    }
  }

  /* ---------- NAVEGAÇÃO ENTRE VIEWS (Desktop Rail + Mobile Bottom Bar) ---------- */
  const VIEWS_ORDEM = ['overview', 'rooms', 'energy', 'automations', 'media', 'system'];

  function isVisitanteRestrito() {
    return document.body.classList.contains('modo-visita') || papelAtual === 'visitante';
  }

  // Resposta breve ao toque e à ativação pelo teclado, sem atrasar o comando.
  const movimentoReduzido = matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('click', evento => {
    const botao = evento.target.closest('button');
    if (!botao || !botao.animate || movimentoReduzido.matches) return;
    botao.animate([
      { transform: 'scale(.95)', boxShadow: '0 0 0 1px var(--neon-blue)' },
      { transform: 'scale(1)', boxShadow: '0 0 0 7px transparent' }
    ], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
  }, true);

  const botaoControles = $('#btn-controls');
  let rolagemPainel = 0;

  function selecionarControles(grupo) {
    const botoes = Array.from(document.querySelectorAll('[data-control]'));
    if (!botoes.some(b => b.dataset.control === grupo)) return;
    $('#bento-grid').dataset.controlGroup = grupo;
    botoes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.control === grupo)));
  }

  $('.control-switch').addEventListener('click', event => {
    const alvo = event.target.closest('[data-control]');
    if (!alvo) return;
    selecionarControles(alvo.dataset.control);
    localStorage.setItem('hub_grupo_controles', alvo.dataset.control);
    window.scrollTo(0, 0);
  });

  const telaCompacta = matchMedia('(max-width: 520px)');
  function ajustarBusca() {
    $('#ai-input').placeholder = telaCompacta.matches ? 'Buscar…' : 'Buscar ou dar um comando…';
  }
  ajustarBusca();
  telaCompacta.addEventListener('change', ajustarBusca);

  function modoControles(ativo) {
    if (ativo) {
      rolagemPainel = window.scrollY;
      selecionarControles(localStorage.getItem('hub_grupo_controles') || (CFG.devices.length ? 'devices' : 'audio'));
    }
    document.body.classList.toggle('so-controles', ativo);
    botaoControles.setAttribute('aria-pressed', String(ativo));
    botaoControles.innerHTML = Icons.svg(ativo ? 'back' : 'tiles') +
      '<span>' + (ativo ? 'Voltar ao painel' : 'Só controles') + '</span>';
    localStorage.setItem('hub_so_controles', ativo ? '1' : '0');
    window.scrollTo(0, ativo ? 0 : rolagemPainel);
    atualizarTela();
  }

  botaoControles.addEventListener('click', () => {
    modoControles(!document.body.classList.contains('so-controles'));
  });

  function ativarView(nome) {
    if (!VIEWS_ORDEM.includes(nome)) nome = 'overview';
    if (isVisitanteRestrito() && ['automations', 'system'].includes(nome)) {
      toast('Área restrita ao perfil de morador ou administrador.', 'err');
      return;
    }
    if (document.body.classList.contains('so-controles')) modoControles(false);
    viewAtiva = nome;
    const geral = nome === 'overview';
    $('.residence').hidden = !geral;
    $('.scene-section').hidden = !geral && nome !== 'rooms';
    $('#view-title').hidden = geral;
    $('#view-title').textContent = $('.panel-filters [data-view="' + nome + '"]').textContent;
    window.scrollTo(0, 0);
    const grid = $('#bento-grid');
    if (grid) grid.dataset.focus = nome;
    $$('[data-view]').forEach(btn => {
      const ativo = btn.dataset.view === nome;
      if (ativo) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    if (nome === 'energy') atualizarEnergiaUI();
    if (nome === 'rooms') { carregarPresenca(); desenharPainelAmbientes(); }
    if (nome === 'automations') { carregarTimers(); carregarAutomacoes(); }
    if (nome === 'system') {
      carregarIntegracoes();
      carregarNotas();
      if (papelAtual !== 'morador') { carregarLogs(); carregarCofre(); }
    }
  }

  $$('[data-view]').forEach(btn => {
    btn.addEventListener('click', () => ativarView(btn.dataset.view));
  });

  /* ---------- RELÓGIO, BATERIA E CLIMA ---------- */
  let ultimoMinutoRelogio = '';
  function relogio() {
    if (document.hidden) return;
    const agora = new Date();
    const hh = String(agora.getHours()).padStart(2, '0');
    const mm = String(agora.getMinutes()).padStart(2, '0');
    const ss = String(agora.getSeconds()).padStart(2, '0');
    const timeEl = $('#time');
    if (timeEl) {
      timeEl.innerHTML = esc(hh) + ':' + esc(mm) + '<small>' + esc(ss) + '</small>';
    }
    const chaveMin = hh + ':' + mm;
    if (chaveMin !== ultimoMinutoRelogio) {
      ultimoMinutoRelogio = chaveMin;
      const d = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
      const dateEl = $('#date');
      if (dateEl) dateEl.textContent = d.charAt(0).toUpperCase() + d.slice(1);
      const hora = agora.getHours();
      const saudacao = hora >= 5 && hora < 12 ? 'Bom dia' : hora >= 12 && hora < 18 ? 'Boa tarde' : 'Boa noite';
      const greetEl = $('#greeting');
      if (greetEl) greetEl.textContent = CFG.pessoa ? saudacao + ', ' + CFG.pessoa : saudacao;
    }
  }
  setInterval(relogio, 1000);
  relogio();

  if (navigator.getBattery) {
    navigator.getBattery().then(bat => {
      const upd = () => {
        const w = $('#battery-widget');
        if (!w) return;
        w.hidden = false;
        $('#bat-pct').textContent = Math.round(bat.level * 100) + '%';
        $('#bat-state').textContent = bat.charging ? 'em carga' : 'restante';
      };
      upd();
      bat.addEventListener('levelchange', upd);
      bat.addEventListener('chargingchange', upd);
    }).catch(() => {});
  }

  const CLIMA_DESC = {
    0: 'Céu limpo', 1: 'Poucas nuvens', 2: 'Parcialmente nublado', 3: 'Nublado',
    45: 'Neblina', 48: 'Neblina', 51: 'Garoa', 53: 'Garoa', 55: 'Garoa forte',
    61: 'Chuva fraca', 63: 'Chuva', 65: 'Chuva forte', 71: 'Neve', 73: 'Neve',
    80: 'Pancadas', 81: 'Pancadas', 82: 'Pancadas fortes', 95: 'Tempestade'
  };

  function latLonValidos() {
    const lat = Number(CFG.lat), lon = Number(CFG.lon);
    return CFG.lat !== '' && CFG.lon !== '' && Number.isFinite(lat) && Number.isFinite(lon) &&
      lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 ? { lat, lon } : null;
  }

  async function clima() {
    const ll = latLonValidos();
    const box = $('#weather');
    if (!ll) {
      if (box) box.hidden = true;
      return;
    }
    try {
      const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + ll.lat +
        '&longitude=' + ll.lon + '&current=temperature_2m,weather_code&timezone=auto';
      const r = await fetch(u);
      if (!r.ok) throw new Error('clima ' + r.status);
      const d = await r.json();
      if (!d.current || !Number.isFinite(d.current.temperature_2m)) throw new Error('sem dados');
      const desc = CLIMA_DESC[d.current.weather_code] || 'Tempo local';
      $('#w-temp').textContent = Math.round(d.current.temperature_2m) + '°C';
      $('#w-desc').textContent = desc;
      if (box) box.hidden = false;
    } catch {
      if (box) box.hidden = true;
    }
  }
  clima();
  setInterval(() => { if (!document.hidden) clima(); }, 15 * 60 * 1000);

  /* ---------- ADAPTADORES ---------- */
  const Adaptadores = {
    async ponteComando(corpo) {
      const d = await ponteFetch('/api/comando', { method: 'POST', body: corpo });
      return {
        via: (d && d.via) || 'Ponte',
        confirmado: !!(d && d.confirmado),
        ligado: d && typeof d.ligado === 'boolean' ? d.ligado : undefined
      };
    },
    async rokuDireto(tecla) {
      if (!CFG.roku) throw new Error('Informe o IP da Roku em Configurações');
      const rota = /^\d+$/.test(String(tecla)) ? 'launch/' : 'keypress/';
      await fetch('http://' + CFG.roku + ':8060/' + rota + encodeURIComponent(tecla),
        { method: 'POST', mode: 'no-cors' });
      return { via: 'Roku (direto)', confirmado: false };
    },
    async roku(tecla) {
      if (CFG.bridge) {
        const d = await ponteFetch('/api/roku', { method: 'POST', body: { tecla } });
        return { via: 'Roku', confirmado: !!(d && d.confirmado) };
      }
      return this.rokuDireto(tecla);
    },
    async urlDireta(endereco) {
      if (!endereco) throw new Error('Dispositivo sem URL configurada');
      await fetch(endereco, { mode: 'no-cors' });
      return { via: 'Webhook (direto)', confirmado: false };
    }
  };

  async function acionar(dev, ligar) {
    const via = normalizarVia(dev.via);
    if (!VIAS_CONHECIDAS.includes(via)) {
      throw new Error('Via desconhecida: "' + (dev.via || '(vazia)') + '". Ajuste em Configurações.');
    }
    if (CFG.bridge) {
      return Adaptadores.ponteComando({ dispositivo: dev.nome, acao: ligar ? 'on' : 'off' });
    }
    switch (via) {
      case 'roku': return Adaptadores.rokuDireto(ligar ? (dev.on || 'PowerOn') : (dev.off || 'PowerOff'));
      case 'url':
      case 'webhook': return Adaptadores.urlDireta(ligar ? dev.on : dev.off);
      default:
        throw new Error('"' + via + '" exige a ponte local (as chaves ficam no servidor). Configure a ponte.');
    }
  }

  /* ---------- DISPOSITIVOS, ILUMINAÇÃO E CÔMODOS ---------- */
  function estadoDe(nome) {
    return estados[nome] || { ligado: null, confirmado: false };
  }

  function rotuloEstado(dev) {
    const e = estadoDe(dev.nome);
    if (e.ligado === null) return 'Desconhecido';
    const base = e.ligado ? 'Ligado' : 'Desligado';
    return e.confirmado ? base + ' · confirmado' : base + ' · enviado';
  }

  function classePip(dev) {
    const e = estadoDe(dev.nome);
    if (e.ligado === null) return 'unknown';
    return e.confirmado ? 'confirmed' : 'sent';
  }

  function normalizarEstadoBruto(bruto) {
    const novo = {};
    if (!bruto || typeof bruto !== 'object') return novo;
    for (const [nome, v] of Object.entries(bruto)) {
      if (typeof v === 'boolean') novo[nome] = { ligado: v, confirmado: false };
      else if (v && typeof v === 'object' && typeof v.ligado === 'boolean')
        novo[nome] = { ligado: v.ligado, confirmado: !!v.confirmado };
      else if (v && typeof v === 'object' && typeof v.on === 'boolean')
        novo[nome] = { ligado: v.on, confirmado: !!v.confirmado };
    }
    return novo;
  }

  function atualizarTelemetriaTopo() {
    const total = CFG.devices.length;
    const ligados = CFG.devices.filter(d => estadoDe(d.nome).ligado === true).length;
    const luzes = CFG.devices.filter(d => Icons.isLightingDevice(d));
    const luzesOn = luzes.filter(d => estadoDe(d.nome).ligado === true).length;
    const nSensores = Object.keys(sensoresAtuais || {}).length;
    const nAuto = automacoesAtivas.filter(a => a.ativo !== false).length;

    const elDev = $('#stat-devices');
    const desconhecidos = CFG.devices.filter(d => estadoDe(d.nome).ligado === null).length;
    if (elDev) elDev.textContent = desconhecidos === total
      ? total + (total === 1 ? ' aparelho' : ' aparelhos')
      : ligados + '/' + total + ' ativos' + (desconhecidos ? ' · ' + desconhecidos + ' sem leitura' : '');
    const elDevFoot = $('#stat-devices-foot');
    if (elDevFoot) elDevFoot.textContent = total ? (ligados === 1 ? '1 ligado agora' : ligados + ' ligados agora') : 'Nenhum cadastrado';

    const elLuz = $('#stat-lights');
    if (elLuz) elLuz.textContent = luzes.length ? luzesOn + '/' + luzes.length : '—';
    const elLuzFoot = $('#stat-lights-foot');
    if (elLuzFoot) elLuzFoot.textContent = luzes.length ? (luzesOn ? 'Iluminação ativa' : 'Luzes desligadas') : 'Sem luzes cadastradas';

    const elSens = $('#stat-sensors');
    if (elSens) elSens.textContent = nSensores ? String(nSensores) : '—';
    const elSensFoot = $('#stat-sensors-foot');
    if (elSensFoot) {
      if (nSensores) {
        const first = Object.entries(sensoresAtuais)[0];
        elSensFoot.textContent = first[0] + ': ' + first[1].valor + (first[1].unidade ? ' ' + first[1].unidade : '');
      } else {
        elSensFoot.textContent = 'Sem leitura real';
      }
    }

    const elEn = $('#stat-energy');
    const elEnFoot = $('#stat-energy-foot');
    if (elEn && elEnFoot) {
      if (ultimoResumoEnergia && ultimoResumoEnergia.medidaKwh !== null) {
        elEn.textContent = ultimoResumoEnergia.medidaKwh.toFixed(2) + ' kWh';
        elEnFoot.textContent = ultimoResumoEnergia.custo !== null
          ? 'Medida hoje · R$ ' + ultimoResumoEnergia.custo.toFixed(2).replace('.', ',')
          : 'Medição real hoje';
      } else if (ultimoResumoEnergia && ultimoResumoEnergia.estimadaKwh !== null) {
        elEn.textContent = ultimoResumoEnergia.estimadaKwh.toFixed(2) + ' kWh';
        elEnFoot.textContent = 'Estimativa declarada';
      } else {
        elEn.textContent = '—';
        elEnFoot.textContent = 'Sem medidor ativo';
      }
    }

    const badgeDev = $('#nav-badge-overview');
    if (badgeDev) { badgeDev.textContent = String(ligados); badgeDev.hidden = !total; }
    const badgeAuto = $('#nav-badge-automations');
    if (badgeAuto) { badgeAuto.textContent = String(nAuto + timersAtivos.length); badgeAuto.hidden = !(nAuto + timersAtivos.length); }
  }

  function desenharComodos() {
    const bar = $('#room-bar');
    if (!bar) return;
    bar.innerHTML = '';
    const comodos = ['Todos', 'Favoritos',
      ...new Set(CFG.devices.map(d => d.local || 'Outros').filter(Boolean))];
    if (!comodos.includes(comodoAtivo)) comodoAtivo = 'Todos';

    for (const comodo of comodos) {
      const qtd = comodo === 'Todos' ? CFG.devices.length
        : comodo === 'Favoritos' ? CFG.devices.filter(d => favoritos.has(d.nome)).length
        : CFG.devices.filter(d => (d.local || 'Outros') === comodo).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-chip' + (comodo === comodoAtivo ? ' active' : '');
      btn.setAttribute('aria-pressed', String(comodo === comodoAtivo));
      btn.innerHTML = '<span>' + esc(comodo) + '</span><span class="chip-count">' + qtd + '</span>';
      btn.addEventListener('click', () => {
        comodoAtivo = comodo;
        desenharComodos();
        desenharDispositivos(true);
      });
      bar.append(btn);
    }

    const batchWrap = $('#room-batch-actions');
    if (batchWrap) {
      const temAlvos = filtrarDispositivosAtual().length > 0 && comodoAtivo !== 'Todos';
      batchWrap.hidden = !temAlvos;
    }
  }

  function filtrarDispositivosAtual() {
    return CFG.devices.filter(d =>
      comodoAtivo === 'Todos' ? true :
      comodoAtivo === 'Favoritos' ? favoritos.has(d.nome) :
      (d.local || 'Outros') === comodoAtivo);
  }

  function accentClassFor(dev) {
    if (dev.cor === 'ok') return 'is-ok-accent';
    if (dev.cor === 'cyan' || dev.cor === 'iris') return 'is-info-accent';
    return '';
  }

  /* A prévia é uma escolha do usuário, nunca uma leitura da lâmpada. */
  const painelLuz = $('#light-modal');
  const faixaLuz = $('#light-range');
  const seletorCor = $('#light-picker');
  const aplicarLuz = $('#light-apply');
  const ultimosAjustes = new Map();
  let edicaoLuz = null;
  const coresLuz = [
    ['Vermelho', '#ff1933'], ['Laranja', '#ff7614'], ['Amarelo', '#ffd500'], ['Verde', '#00ed72'],
    ['Turquesa', '#00ddeb'], ['Azul', '#265aff'], ['Violeta', '#933cff'], ['Rosa', '#ff299c'],
    ['Branco quente', '#ffbd76'], ['Branco neutro', '#ffffff'], ['Branco frio', '#b9ddff'], ['Lavanda', '#dbaaff']
  ];

  function atualizarPreviaLuz() {
    $('#light-percent').textContent = faixaLuz.value + '%';
    faixaLuz.setAttribute('aria-valuetext', faixaLuz.value + '%');
    painelLuz.querySelectorAll('[data-level]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.level === faixaLuz.value)));
    painelLuz.querySelectorAll('[data-color]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.color === seletorCor.value)));
  }

  for (const [nome, cor] of coresLuz) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', nome);
    b.title = nome;
    b.dataset.color = cor;
    b.style.setProperty('--amostra', cor);
    b.addEventListener('click', () => { seletorCor.value = cor; atualizarPreviaLuz(); });
    $('#light-swatches').append(b);
  }
  painelLuz.querySelectorAll('[data-level]').forEach(b => b.addEventListener('click', () => {
    faixaLuz.value = b.dataset.level;
    atualizarPreviaLuz();
  }));
  faixaLuz.addEventListener('input', atualizarPreviaLuz);
  seletorCor.addEventListener('input', atualizarPreviaLuz);

  function abrirAjusteLuz(dev, tipo) {
    edicaoLuz = { nome: dev.nome, tipo };
    const brilho = tipo === 'brilho';
    const anterior = ultimosAjustes.get(dev.nome);
    $('#light-title').textContent = (brilho ? '☀️ Brilho · ' : '🌈 Cor · ') + dev.nome;
    $('#light-brightness').hidden = !brilho;
    $('#light-color').hidden = brilho;
    faixaLuz.value = anterior?.brilho ?? 60;
    seletorCor.value = anterior?.cor ?? '#933cff';
    atualizarPreviaLuz();
    $('#light-note').textContent = 'Aplicar acende a luz com o ajuste escolhido.';
    aplicarLuz.disabled = false;
    aplicarLuz.textContent = 'Aplicar';
    openModal(painelLuz, brilho ? faixaLuz : $('#light-close'));
  }

  function fecharAjusteLuz() {
    edicaoLuz = null;
    closeModal(painelLuz);
  }
  painelLuz._onCancel = fecharAjusteLuz;
  $('#light-close').addEventListener('click', fecharAjusteLuz);
  $('#light-cancel').addEventListener('click', fecharAjusteLuz);
  painelLuz.addEventListener('click', e => { if (e.target === painelLuz) fecharAjusteLuz(); });

  aplicarLuz.addEventListener('click', async () => {
    const edicao = edicaoLuz;
    const { nome, tipo } = edicao;
    const valor = tipo === 'brilho' ? Number(faixaLuz.value) : seletorCor.value;
    aplicarLuz.disabled = true;
    aplicarLuz.textContent = 'Enviando…';
    try {
      const resposta = await Adaptadores.ponteComando({ dispositivo: nome, acao: 'luz', [tipo]: valor });
      ultimosAjustes.set(nome, { ...ultimosAjustes.get(nome), [tipo]: valor });
      if (typeof resposta.ligado === 'boolean') estados[nome] = { ligado: resposta.ligado, confirmado: resposta.confirmado };
      if (edicao === edicaoLuz) fecharAjusteLuz();
      desenharDispositivos();
      const resumo = nome + ' · ' + (tipo === 'brilho' ? 'brilho ' + valor + '%' : 'cor ' + valor);
      registrar(resumo + ' · enviado sem confirmação');
      toast(resumo + ' · enviado sem confirmação');
    } catch (erro) {
      if (edicao !== edicaoLuz) { toast(erro.message, 'err'); return; }
      $('#light-note').textContent = erro.message;
      aplicarLuz.disabled = false;
      aplicarLuz.textContent = 'Aplicar';
    }
  });

  function adicionarAjustesLuz(alvo, dev) {
    if (!CFG.bridge || !Icons.isLightingDevice(dev)) return;
    const via = normalizarVia(dev.via);
    const suporta = via === 'hue' || via === 'zigbee2mqtt' ||
      (via === 'home-assistant' && /^light\./.test(dev.entityId)) ||
      (via === 'esphome' && dev.tipoEntidade === 'light');
    if (!suporta) return;
    const grupo = document.createElement('div');
    grupo.className = 'light-actions';
    for (const [tipo, rotulo, emoji] of [['brilho', 'Brilho', '☀️'], ['cor', 'Cor', '🌈']]) {
      if (Array.isArray(dev.ajustesLuz) && !dev.ajustesLuz.includes(tipo)) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.light = tipo;
      b.setAttribute('aria-label', rotulo + ' de ' + dev.nome);
      b.setAttribute('aria-haspopup', 'dialog');
      b.innerHTML = '<span aria-hidden="true">' + emoji + '</span>' + rotulo;
      b.addEventListener('click', () => abrirAjusteLuz(dev, tipo));
      grupo.append(b);
    }
    if (grupo.childElementCount) alvo.append(grupo);
  }

  function criarCardDispositivo(dev, i) {
    const card = document.createElement('article');
    card.className = 'device-card';
    card.dataset.devName = dev.nome;
    card.dataset.ajustes = JSON.stringify([dev.via, dev.ajustesLuz, dev.entityId, dev.tipoEntidade]);
    card.dataset.i = String(i);
    card.innerHTML =
      '<div class="device-card-inner">' +
        '<div class="device-top">' +
          '<button type="button" class="device-main-btn">' +
            '<span class="device-icon-wrap">' + Icons.emojiDispositivo(dev) + '</span>' +
            '<span class="device-title-row">' +
              '<span class="device-name">' + esc(dev.nome) + '</span>' +
              '<span class="device-room">' + esc(dev.local || 'Geral') + '</span>' +
            '</span>' +
            '<span class="device-state-line"><span class="state-pip"></span><span class="state-text"></span></span>' +
          '</button>' +
          '<div class="device-tools">' +
            '<button type="button" class="tool-btn fav" title="Favorito"></button>' +
            '<button type="button" class="tool-btn timer" title="Temporizador" aria-label="Programar temporizador de ' + esc(dev.nome) + '">' + Icons.svg('clock', 'ico-sm') + '</button>' +
          '</div>' +
        '</div>' +
        '<span class="device-timer-tag" hidden>' + Icons.svg('clock', 'ico-sm') + '<span class="timer-val"></span></span>' +
        '<div class="device-rocker">' +
          '<button type="button" class="rocker-btn" data-explicit="on" aria-label="Ligar ' + esc(dev.nome) + '">Ligar</button>' +
          '<button type="button" class="rocker-btn" data-explicit="off" aria-label="Desligar ' + esc(dev.nome) + '">Desligar</button>' +
        '</div>' +
      '</div>';

    adicionarAjustesLuz(card.querySelector('.device-card-inner'), dev);
    card.querySelector('.device-main-btn').addEventListener('click', () => {
      const idx = Number(card.dataset.i);
      const alvoDev = CFG.devices[idx];
      if (!alvoDev) return;
      if (estadoDe(alvoDev.nome).ligado === null) {
        toast(alvoDev.nome + ': estado desconhecido. Use Ligar ou Desligar para comandar sem presumir.', 'err');
        return;
      }
      alternar(idx).catch(() => {});
    });

    card.querySelector('.fav').addEventListener('click', () => {
      const idx = Number(card.dataset.i);
      const alvoDev = CFG.devices[idx];
      if (!alvoDev) return;
      if (favoritos.has(alvoDev.nome)) favoritos.delete(alvoDev.nome);
      else favoritos.add(alvoDev.nome);
      localStorage.setItem('hub_favoritos', JSON.stringify([...favoritos]));
      desenharComodos();
      desenharDispositivos(comodoAtivo === 'Favoritos');
    });

    card.querySelector('.timer').addEventListener('click', ev => {
      const idx = Number(card.dataset.i);
      if (CFG.devices[idx]) abrirMenuTimer(CFG.devices[idx], ev);
    });

    card.querySelectorAll('[data-explicit]').forEach(b => {
      b.addEventListener('click', () => {
        const idx = Number(card.dataset.i);
        alternar(idx, b.dataset.explicit === 'on').catch(() => {});
      });
    });

    atualizarCardDispositivo(card, dev, i);
    return card;
  }

  function atualizarCardDispositivo(card, dev, i) {
    const e = estadoDe(dev.nome);
    const fav = favoritos.has(dev.nome);
    const timer = timersAtivos.find(t => t.dispositivo === dev.nome);
    const rotulo = rotuloEstado(dev);

    card.dataset.i = String(i);
    card.classList.toggle('is-on', e.ligado === true);
    card.classList.toggle('is-ok-accent', accentClassFor(dev) === 'is-ok-accent');
    card.classList.toggle('is-info-accent', accentClassFor(dev) === 'is-info-accent');

    const mainBtn = card.querySelector('.device-main-btn');
    mainBtn.setAttribute('aria-pressed', e.ligado === null ? 'mixed' : String(e.ligado));
    mainBtn.setAttribute('aria-label', dev.nome + ': ' + rotulo + '. Alternar.');

    const pip = card.querySelector('.state-pip');
    pip.className = 'state-pip ' + classePip(dev);
    card.querySelector('.state-text').textContent = rotulo;

    const favBtn = card.querySelector('.fav');
    favBtn.setAttribute('aria-pressed', String(fav));
    favBtn.setAttribute('aria-label', (fav ? 'Remover dos favoritos: ' : 'Favoritar ') + dev.nome);
    favBtn.innerHTML = Icons.svg(fav ? 'starFilled' : 'star', 'ico-sm');

    const timerTag = card.querySelector('.device-timer-tag');
    if (timer) {
      timerTag.hidden = false;
      const val = timerTag.querySelector('.timer-val');
      val.dataset.timerAlvo = String(timer.alvo);
      val.textContent = restante(timer.alvo);
    } else {
      timerTag.hidden = true;
    }

    const btnOn = card.querySelector('[data-explicit="on"]');
    const btnOff = card.querySelector('[data-explicit="off"]');
    btnOn.classList.toggle('is-active-on', e.ligado === true);
    btnOn.setAttribute('aria-pressed', String(e.ligado === true));
    btnOff.classList.toggle('is-active-off', e.ligado === false);
    btnOff.setAttribute('aria-pressed', String(e.ligado === false));
  }

  /* Patch em lugar para preservar foco de teclado durante eventos SSE! */
  function desenharDispositivos(forcarReconstrucao = false) {
    const alvo = $('#devices');
    if (!alvo) return;
    atualizarTelemetriaTopo();
    desenharPainelAmbientes();
    atualizarEstadoCenas();
    $('#btn-quick-add-dev').hidden = !CFG.devices.length;
    $('.room-toolbar').hidden = !CFG.devices.length;
    $('#stat-devices').hidden = !CFG.devices.length;

    if (!CFG.devices.length) {
      alvo.innerHTML = '';
      const vazio = document.createElement('div');
      vazio.className = 'empty-panel';
      vazio.innerHTML =
        Icons.svg('plug', 'ico-lg') +
        '<h3>Nenhum dispositivo cadastrado</h3>' +
        '<p>Adicione uma luz, tomada ou TV para começar.</p>';
      const actions = document.createElement('div');
      actions.className = 'inline-row';
      const btnCfg = document.createElement('button');
      btnCfg.type = 'button';
      btnCfg.className = 'btn primary';
      btnCfg.innerHTML = Icons.svg('plus', 'ico-sm') + '<span>Adicionar dispositivo</span>';
      btnCfg.dataset.visitorHide = 'true';
      btnCfg.addEventListener('click', () => abrirCampo('dev-add-nome'));
      const btnHelp = document.createElement('button');
      btnHelp.type = 'button';
      btnHelp.className = 'btn ghost';
      btnHelp.innerHTML = Icons.svg('help', 'ico-sm') + '<span>Atalhos e voz</span>';
      btnHelp.addEventListener('click', abrirAjuda);
      actions.append(btnCfg, btnHelp);
      vazio.append(actions);
      alvo.append(vazio);
      return;
    }

    const filtrados = filtrarDispositivosAtual();
    if (!filtrados.length) {
      alvo.innerHTML = '';
      const vazio = document.createElement('div');
      vazio.className = 'empty-panel';
      vazio.innerHTML =
        '<h3>Nenhum dispositivo neste filtro</h3>' +
        '<p>' + (comodoAtivo === 'Favoritos'
          ? 'Toque no ícone de estrela em qualquer aparelho para fixá-lo nos seus favoritos.'
          : 'Não há aparelhos atribuídos ao cômodo "' + esc(comodoAtivo) + '".') + '</p>';
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'btn';
      reset.textContent = 'Ver todos os dispositivos';
      reset.addEventListener('click', () => {
        comodoAtivo = 'Todos';
        desenharComodos();
        desenharDispositivos(true);
      });
      vazio.append(reset);
      alvo.append(vazio);
      return;
    }

    const existing = [...alvo.querySelectorAll('.device-card')];
    const sameOrder = !forcarReconstrucao && existing.length === filtrados.length &&
      existing.every((el, idx) => el.dataset.devName === filtrados[idx].nome &&
        el.dataset.ajustes === JSON.stringify([filtrados[idx].via, filtrados[idx].ajustesLuz, filtrados[idx].entityId, filtrados[idx].tipoEntidade]));

    if (sameOrder) {
      filtrados.forEach((dev, idx) => {
        atualizarCardDispositivo(existing[idx], dev, CFG.devices.indexOf(dev));
      });
      return;
    }

    alvo.innerHTML = '';
    for (const dev of filtrados) {
      alvo.append(criarCardDispositivo(dev, CFG.devices.indexOf(dev)));
    }
  }

  /* Controles em lote do cômodo ativo */
  $('#btn-room-on')?.addEventListener('click', async () => {
    const lista = filtrarDispositivosAtual().map(d => CFG.devices.indexOf(d));
    if (!lista.length) return;
    const r = await comandarVarios(lista, true);
    relatarCena('Ligar ' + comodoAtivo, [r]);
  });
  $('#btn-room-off')?.addEventListener('click', async () => {
    const lista = filtrarDispositivosAtual().map(d => CFG.devices.indexOf(d));
    if (!lista.length) return;
    const r = await comandarVarios(lista, false);
    relatarCena('Desligar ' + comodoAtivo, [r]);
  });

  /* ---------- VIEW: ILUMINAÇÃO & AMBIENTES ---------- */
  function desenharPainelAmbientes() {
    const luzesList = $('#lighting-controls');
    const roomsList = $('#rooms-overview-list');
    if (luzesList) {
      const luzes = CFG.devices.filter(d => Icons.isLightingDevice(d));
      const ligadas = luzes.filter(d => estadoDe(d.nome).ligado === true).length;
      const pill = $('#lighting-pill');
      if (pill) {
        pill.textContent = luzes.length ? ligadas + ' de ' + luzes.length + ' acesas' : 'sem luzes';
        pill.className = 'status-pill' + (ligadas ? ' is-warn' : '');
      }
      $('#btn-lights-all-on').disabled = !luzes.length;
      $('#btn-lights-all-off').disabled = !luzes.length;
      luzesList.innerHTML = '';
      if (!luzes.length) {
        luzesList.innerHTML = '<div class="empty-inline">Use “luz”, “lâmpada”, “LED” ou “abajur” no nome do dispositivo para vê-lo aqui.</div>';
      } else {
        for (const dev of luzes) {
          const i = CFG.devices.indexOf(dev);
          const e = estadoDe(dev.nome);
          const row = document.createElement('div');
          row.className = 'room-group-row';
          row.innerHTML =
            '<div class="op-item-body">' +
              '<span class="op-item-title">' + esc(dev.nome) + '</span>' +
              '<span class="op-item-meta">' + esc(dev.local || 'Geral') + ' · ' + esc(rotuloEstado(dev)) + '</span>' +
            '</div>' +
            '<div class="inline-row">' +
              '<button type="button" class="btn compact' + (e.ligado === true ? ' amber' : '') + '" data-l="on">Acender</button>' +
              '<button type="button" class="btn compact" data-l="off">Apagar</button>' +
            '</div>';
          row.querySelector('[data-l="on"]').addEventListener('click', () => alternar(i, true).catch(() => {}));
          row.querySelector('[data-l="off"]').addEventListener('click', () => alternar(i, false).catch(() => {}));
          adicionarAjustesLuz(row, dev);
          luzesList.append(row);
        }
      }
    }

    if (roomsList) {
      roomsList.innerHTML = '';
      const grupos = new Map();
      for (const dev of CFG.devices) {
        const local = dev.local || 'Outros';
        if (!grupos.has(local)) grupos.set(local, []);
        grupos.get(local).push(dev);
      }
      if (!grupos.size) {
        roomsList.innerHTML = '<div class="empty-inline">Os cômodos aparecerão automaticamente assim que você cadastrar seus dispositivos.</div>';
      } else {
        for (const [local, devs] of grupos.entries()) {
          const ativos = devs.filter(d => estadoDe(d.nome).ligado === true).length;
          const row = document.createElement('div');
          row.className = 'room-group-row';
          row.innerHTML =
            '<div class="op-item-body">' +
              '<span class="op-item-title">' + esc(local) + '</span>' +
              '<span class="op-item-meta">' + ativos + ' de ' + devs.length + ' ativos</span>' +
            '</div>' +
            '<div class="inline-row">' +
              '<button type="button" class="btn compact" data-r="on">Ligar tudo</button>' +
              '<button type="button" class="btn compact" data-r="off">Desligar</button>' +
            '</div>';
          row.querySelector('[data-r="on"]').addEventListener('click', async () => {
            relatarCena('Ligar ' + local, [await ligarPorLocal(local, true)]);
          });
          row.querySelector('[data-r="off"]').addEventListener('click', async () => {
            relatarCena('Desligar ' + local, [await ligarPorLocal(local, false)]);
          });
          roomsList.append(row);
        }
      }
    }
  }

  $('#btn-lights-all-on')?.addEventListener('click', async () => {
    const idxs = CFG.devices.map((d, i) => Icons.isLightingDevice(d) ? i : -1).filter(i => i >= 0);
    if (idxs.length) relatarCena('Acender iluminação', [await comandarVarios(idxs, true)]);
  });
  $('#btn-lights-all-off')?.addEventListener('click', async () => {
    const idxs = CFG.devices.map((d, i) => Icons.isLightingDevice(d) ? i : -1).filter(i => i >= 0);
    if (idxs.length) relatarCena('Apagar iluminação', [await comandarVarios(idxs, false)]);
  });

  function renderizarSensores(mapa) {
    sensoresAtuais = (mapa && typeof mapa === 'object') ? mapa : {};
    const entradas = Object.entries(sensoresAtuais);
    window.__sensores = entradas.map(([nome, s]) => ({
      nome,
      valor: s && typeof s === 'object' ? s.valor : s,
      unidade: s && typeof s === 'object' ? (s.unidade || '') : ''
    }));
    const alvo = $('#sensores-list');
    if (alvo) {
      if (!entradas.length) {
        alvo.innerHTML = '<div class="empty-inline">Sem leitura de sensor ainda. Configure <code>sensores</code> na ponte (Home Assistant, ESPHome ou MQTT).</div>';
      } else {
        alvo.innerHTML = '<div class="sensor-grid">' + entradas.map(([nome, s]) => {
          const val = s && typeof s === 'object' ? s.valor : s;
          const un = s && typeof s === 'object' && s.unidade ? ' ' + s.unidade : '';
          return '<div class="sensor-tile"><span class="sensor-name">' + esc(nome) +
            '</span><strong class="sensor-val">' + esc(String(val ?? '—')) + esc(un) + '</strong></div>';
        }).join('') + '</div>';
      }
    }
    atualizarTelemetriaTopo();
  }

  function restante(alvoMs) {
    const seg = Math.max(0, Math.round((Number(alvoMs) - Date.now()) / 1000));
    return Math.floor(seg / 60) + ':' + String(seg % 60).padStart(2, '0');
  }

  async function alternar(i, forcar) {
    const dev = CFG.devices[i];
    if (!dev) throw new Error('Dispositivo inexistente');
    const atual = estadoDe(dev.nome).ligado;
    const ligar = forcar === undefined ? !(atual === true) : !!forcar;
    const card = $('.device-card[data-i="' + i + '"]');
    if (card) card.classList.add('is-busy');
    try {
      const r = await acionar(dev, ligar);
      const ligadoFinal = typeof r.ligado === 'boolean' ? r.ligado : ligar;
      estados[dev.nome] = { ligado: ligadoFinal, confirmado: !!r.confirmado };
      if (card) card.classList.remove('is-busy');
      desenharDispositivos();
      registrar(dev.nome + ' → ' + (ligadoFinal ? 'ligado' : 'desligado') + ' · ' + r.via +
        (r.confirmado ? ' · confirmado' : ' · enviado sem confirmação'));
      return { dev, ligar: ligadoFinal, confirmado: !!r.confirmado, via: r.via };
    } catch (e) {
      if (card) card.classList.remove('is-busy');
      toast(dev.nome + ': ' + e.message, 'err');
      registrar('falhou · ' + dev.nome + ' · ' + e.message);
      throw e;
    }
  }

  /* ---------- TIMERS (popover acessível com Escape, setas e flip de borda) ---------- */
  let popoverAtivo = null;
  let popoverTrigger = null;

  function fecharPopover(restaurarFoco = false) {
    if (popoverAtivo) {
      popoverAtivo.remove();
      popoverAtivo = null;
    }
    if (restaurarFoco && popoverTrigger && popoverTrigger.focus) {
      try { popoverTrigger.focus(); } catch {}
    }
    popoverTrigger = null;
  }

  function abrirMenuTimer(dev, event) {
    fecharPopover(false);
    popoverTrigger = event.currentTarget;
    const pop = document.createElement('div');
    pop.className = 'timer-popover';
    pop.setAttribute('role', 'menu');
    pop.setAttribute('aria-label', 'Temporizador de ' + dev.nome);

    const titulo = document.createElement('div');
    titulo.className = 'timer-popover-title';
    titulo.textContent = 'Timer · ' + dev.nome;
    pop.append(titulo);

    const opcoes = [
      [15, 'Desligar em 15 min'],
      [30, 'Desligar em 30 min'],
      [60, 'Desligar em 1 hora'],
      ['cancel', 'Cancelar timer']
    ];
    const items = [];
    for (const [min, rotulo] of opcoes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.textContent = rotulo;
      if (min === 'cancel') b.className = 'is-danger';
      b.addEventListener('click', async () => {
        fecharPopover(true);
        if (min === 'cancel') {
          const t = timersAtivos.find(x => x.dispositivo === dev.nome);
          if (!t) { toast('Nenhum timer ativo para ' + dev.nome); return; }
          try { await cancelarTimer(t.id); toast('Timer de ' + dev.nome + ' cancelado', 'ok'); }
          catch (e) { toast('Não foi possível cancelar: ' + e.message, 'err'); }
        } else {
          try {
            await criarTimer(dev.nome, 'off', Number(min));
            toast('Desligamento de ' + dev.nome + ' agendado para ' + min + ' min', 'ok');
          } catch (e) { toast('Timer não agendado: ' + e.message, 'err'); }
        }
      });
      items.push(b);
      pop.append(b);
    }

    document.body.append(pop);
    const rect = popoverTrigger.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const top = (rect.bottom + 6 + popRect.height > window.innerHeight - 12)
      ? Math.max(12, rect.top - popRect.height - 6)
      : rect.bottom + 6;
    const left = Math.min(window.innerWidth - popRect.width - 12, Math.max(12, rect.left - 80));
    pop.style.top = top + 'px';
    pop.style.left = left + 'px';

    popoverAtivo = pop;
    items[0].focus();

    const fecharFora = e => {
      if (!pop.contains(e.target) && e.target !== popoverTrigger) {
        fecharPopover(false);
        document.removeEventListener('click', fecharFora);
      }
    };
    setTimeout(() => document.addEventListener('click', fecharFora), 10);

    pop.addEventListener('keydown', e => {
      const cur = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); fecharPopover(true); document.removeEventListener('click', fecharFora); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); items[(cur + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(cur - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
    });
  }

  async function criarTimer(dispositivo, acao, minutos) {
    const d = await ponteFetch('/api/timer', { method: 'POST', body: { dispositivo, acao, minutos } });
    if (d && d.timer && !timersAtivos.some(t => t.id === d.timer.id)) timersAtivos.push(d.timer);
    else await carregarTimers();
    desenharTimers();
    desenharDispositivos();
    return d && d.timer;
  }

  async function cancelarTimer(id) {
    await ponteFetch('/api/timer', { method: 'DELETE', body: { id } });
    timersAtivos = timersAtivos.filter(t => t.id !== id);
    desenharTimers();
    desenharDispositivos();
  }

  async function carregarTimers() {
    if (!CFG.bridge) { timersAtivos = []; desenharTimers(); return; }
    try {
      const d = await ponteFetch('/api/timers');
      timersAtivos = Array.isArray(d) ? d : (d && Array.isArray(d.timers) ? d.timers : []);
    } catch {}
    desenharTimers();
  }

  function desenharTimers() {
    const countEl = $('#timers-count');
    if (countEl) countEl.textContent = CFG.bridge ? String(timersAtivos.length) : '—';
    const alvo = $('#timers-list');
    if (!alvo) return;
    if (!CFG.bridge) {
      alvo.innerHTML = '<div class="empty-inline">Timers executam na ponte. Configure a ponte para agendar desligamentos.</div>';
      return;
    }
    if (!timersAtivos.length) {
      alvo.innerHTML = '<div class="empty-inline">Nenhum temporizador em andamento.</div>';
      return;
    }
    alvo.innerHTML = '';
    for (const t of timersAtivos) {
      const el = document.createElement('div');
      el.className = 'op-item';
      el.innerHTML =
        '<div class="op-item-body">' +
          '<span class="op-item-title">' + esc(t.dispositivo) + ' · ' + (t.acao === 'on' ? 'Ligar' : 'Desligar') + '</span>' +
          '<span class="op-item-meta">Faltam <span data-timer-alvo="' + esc(t.alvo) + '">' + esc(restante(t.alvo)) + '</span></span>' +
        '</div>' +
        '<button type="button" class="btn compact danger del" aria-label="Cancelar timer de ' + esc(t.dispositivo) + '">Cancelar</button>';
      el.querySelector('.del').addEventListener('click', async () => {
        try { await cancelarTimer(t.id); toast('Timer cancelado', 'ok'); }
        catch (e) { toast('Não foi possível cancelar: ' + e.message, 'err'); }
      });
      alvo.append(el);
    }
    atualizarTelemetriaTopo();
  }

  setInterval(() => {
    if (document.hidden || !timersAtivos.length) return;
    $$('[data-timer-alvo]').forEach(el => { el.textContent = restante(el.dataset.timerAlvo); });
  }, 1000);

  /* ---------- AUTOMAÇÕES (CRUD corrigido: envia tipo: horario | solar) ---------- */
  const DIAS = [[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb'], [0, 'Dom']];

  function desenharDiasSelecionaveis(selecionados) {
    const wrap = $('#auto-dias');
    if (!wrap) return;
    wrap.innerHTML = '';
    const sel = new Set(Array.isArray(selecionados) && selecionados.length ? selecionados : [0, 1, 2, 3, 4, 5, 6]);
    for (const [valor, rotulo] of DIAS) {
      const label = document.createElement('label');
      label.className = 'weekday-pill';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = String(valor);
      input.checked = sel.has(valor);
      label.append(input, document.createTextNode(rotulo));
      wrap.append(label);
    }
  }

  function diasSelecionados() {
    return $$('#auto-dias input:checked').map(i => Number(i.value));
  }

  function desenharAlvosAutomacao() {
    const sel = $('#auto-alvo');
    if (!sel) return;
    const atual = sel.value;
    sel.innerHTML = '';
    if (!CFG.devices.length) {
      sel.innerHTML = '<option value="">Nenhum dispositivo configurado</option>';
      return;
    }
    for (const d of CFG.devices) {
      const o = document.createElement('option');
      o.value = d.nome;
      o.textContent = d.nome + (d.local ? ' · ' + d.local : '');
      sel.append(o);
    }
    if (atual) sel.value = atual;
  }

  function rotuloDias(dias) {
    if (!Array.isArray(dias) || !dias.length || dias.length === 7) return 'todos os dias';
    const nomes = { 0: 'dom', 1: 'seg', 2: 'ter', 3: 'qua', 4: 'qui', 5: 'sex', 6: 'sáb' };
    return dias.slice().sort().map(d => nomes[d] || d).join(', ');
  }

  function desenharAutomacoes() {
    const countEl = $('#auto-count');
    if (countEl) countEl.textContent = automacoesCarregadas ? String(automacoesAtivas.length) : '—';
    const alvo = $('#auto-list');
    if (!alvo) return;
    alvo.innerHTML = '';
    if (!CFG.bridge) {
      alvo.innerHTML = '<div class="empty-inline">Automações executam na ponte local. Configure a ponte para criar regras.</div>';
      return;
    }
    if (!automacoesCarregadas) {
      alvo.innerHTML = '<div class="empty-inline">Carregando automações da ponte…</div>';
      return;
    }
    if (!automacoesAtivas.length) {
      alvo.innerHTML = '<div class="empty-inline">Nenhuma automação programada. Crie a primeira no formulário ao lado.</div>';
      return;
    }
    automacoesAtivas.forEach((a, idx) => {
      const el = document.createElement('div');
      el.className = 'op-item';
      const evSolar = a.evento || a.eventoSolar || 'por';
      const gatilho = a.tipo === 'solar'
        ? (evSolar === 'nascer' ? 'Ao nascer do sol' : 'Ao pôr do sol')
        : (a.hora ? 'às ' + a.hora : '');
      const estadoAcao = a.acao === 'dispositivo' ? (a.estado || 'on') : a.acao;
      el.innerHTML =
        '<input type="checkbox" ' + (a.ativo !== false ? 'checked' : '') + ' aria-label="Ativar automação ' + esc(a.nome) + '">' +
        '<div class="op-item-body">' +
          '<span class="op-item-title">' + esc(a.nome) + '</span>' +
          '<span class="op-item-meta">' + esc(rotuloDias(a.dias)) + ' · ' + esc(gatilho) + ' → ' +
            esc(estadoAcao === 'on' ? 'ligar' : 'desligar') + ' ' + esc(a.alvo || '') + '</span>' +
        '</div>' +
        '<button type="button" class="tool-btn editar" aria-label="Editar ' + esc(a.nome) + '">' + Icons.svg('edit', 'ico-sm') + '</button>' +
        '<button type="button" class="tool-btn excluir" aria-label="Excluir ' + esc(a.nome) + '">' + Icons.svg('trash', 'ico-sm') + '</button>';

      el.querySelector('input').addEventListener('change', async e => {
        const anterior = automacoesAtivas.map(x => ({ ...x }));
        a.ativo = e.target.checked;
        try { await salvarAutomacoesRemotas(); atualizarTelemetriaTopo(); }
        catch (err) {
          automacoesAtivas = anterior;
          desenharAutomacoes();
          toast('Automação não salva: ' + err.message, 'err');
        }
      });
      el.querySelector('.editar').addEventListener('click', () => editarAutomacao(idx));
      el.querySelector('.excluir').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Excluir automação',
          message: 'A automação "' + a.nome + '" deixará de executar na ponte. Deseja remover?',
          confirmLabel: 'Excluir automação',
          danger: true
        });
        if (!ok) return;
        const anterior = automacoesAtivas.slice();
        automacoesAtivas = automacoesAtivas.filter((_, j) => j !== idx);
        try {
          await salvarAutomacoesRemotas();
          desenharAutomacoes();
          toast('Automação excluída', 'ok', {
            onUndo: async () => {
              automacoesAtivas = anterior;
              await salvarAutomacoesRemotas().catch(() => {});
              desenharAutomacoes();
              toast('Automação restaurada', 'ok');
            }
          });
        } catch (err) {
          automacoesAtivas = anterior;
          desenharAutomacoes();
          toast('Não foi possível excluir: ' + err.message, 'err');
        }
      });
      alvo.append(el);
    });
    atualizarTelemetriaTopo();
  }

  async function salvarAutomacoesRemotas() {
    const sanitizadas = automacoesAtivas.map(a => {
      const isSolar = a.tipo === 'solar';
      const estadoAlvo = a.acao === 'dispositivo' ? (a.estado === 'off' ? 'off' : 'on') : (a.acao === 'off' ? 'off' : 'on');
      const base = {
        ...a,
        tipo: isSolar ? 'solar' : 'horario',
        acao: 'dispositivo',
        estado: estadoAlvo
      };
      if (isSolar) base.evento = a.evento || a.eventoSolar || 'por';
      return base;
    });
    await ponteFetch('/api/automacoes', { method: 'POST', body: { automacoes: sanitizadas } });
  }

  async function carregarAutomacoes() {
    if (!CFG.bridge) { automacoesCarregadas = false; desenharAutomacoes(); return; }
    try {
      const d = await ponteFetch('/api/automacoes');
      automacoesAtivas = Array.isArray(d) ? d : (d && Array.isArray(d.automacoes) ? d.automacoes : []);
      automacoesCarregadas = true;
    } catch { automacoesCarregadas = false; }
    desenharAutomacoes();
  }

  function atualizarCamposTipoAutomacao() {
    const tipo = $('#auto-tipo')?.value || 'horario';
    const horaWrap = $('#auto-hora-field');
    const solarWrap = $('#auto-solar-field');
    if (horaWrap) horaWrap.hidden = tipo === 'solar';
    if (solarWrap) solarWrap.hidden = tipo !== 'solar';
    const horaInput = $('#auto-hora');
    if (horaInput) horaInput.required = tipo !== 'solar';
  }
  $('#auto-tipo')?.addEventListener('change', atualizarCamposTipoAutomacao);

  function editarAutomacao(idx) {
    const a = automacoesAtivas[idx];
    if (!a) return;
    editandoAutomacao = idx;
    $('#auto-form-title').textContent = 'Editar automação';
    $('#auto-salvar').textContent = 'Salvar alterações';
    $('#auto-cancelar').hidden = false;
    $('#auto-nome').value = a.nome || '';
    $('#auto-tipo').value = a.tipo === 'solar' ? 'solar' : 'horario';
    atualizarCamposTipoAutomacao();
    $('#auto-hora').value = a.hora || '';
    if ($('#auto-solar-evento')) $('#auto-solar-evento').value = a.evento || a.eventoSolar || 'por';
    const estadoAtual = a.acao === 'dispositivo' ? (a.estado || 'on') : a.acao;
    $('#auto-acao').value = estadoAtual === 'on' ? 'on' : 'off';
    desenharAlvosAutomacao();
    $('#auto-alvo').value = a.alvo || '';
    desenharDiasSelecionaveis(a.dias);
    $('#auto-nome').focus();
  }

  function limparFormAutomacao() {
    editandoAutomacao = -1;
    $('#auto-form-title').textContent = 'Nova automação';
    $('#auto-salvar').textContent = 'Adicionar automação';
    $('#auto-cancelar').hidden = true;
    $('#auto-form').reset();
    atualizarCamposTipoAutomacao();
    desenharDiasSelecionaveis(null);
    desenharAlvosAutomacao();
  }

  $('#auto-cancelar')?.addEventListener('click', limparFormAutomacao);
  $('#auto-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!CFG.bridge) { toast('Configure a ponte para criar automações', 'err'); return; }
    const dias = diasSelecionados();
    if (!dias.length) { toast('Selecione pelo menos um dia da semana', 'err'); return; }
    const tipo = $('#auto-tipo').value === 'solar' ? 'solar' : 'horario';
    const nova = {
      nome: $('#auto-nome').value.trim(),
      tipo,
      hora: tipo === 'horario' ? $('#auto-hora').value : '',
      evento: tipo === 'solar' ? ($('#auto-solar-evento').value || 'por') : undefined,
      acao: 'dispositivo',
      estado: $('#auto-acao').value === 'off' ? 'off' : 'on',
      alvo: $('#auto-alvo').value,
      dias,
      ativo: true
    };
    if (!nova.nome || !nova.alvo || (tipo === 'horario' && !nova.hora)) {
      toast('Preencha nome, horário e dispositivo alvo', 'err');
      return;
    }
    const anterior = automacoesAtivas;
    if (editandoAutomacao >= 0) {
      nova.ativo = automacoesAtivas[editandoAutomacao].ativo !== false;
      automacoesAtivas = automacoesAtivas.map((a, j) => j === editandoAutomacao ? nova : a);
    } else {
      automacoesAtivas = [...automacoesAtivas, nova];
    }
    try {
      await salvarAutomacoesRemotas();
      automacoesCarregadas = true;
      desenharAutomacoes();
      limparFormAutomacao();
      toast('Automação salva na ponte', 'ok');
    } catch (err) {
      automacoesAtivas = anterior;
      desenharAutomacoes();
      toast('Automação não salva: ' + err.message, 'err');
    }
  });

  /* ---------- CENAS (com confirmação em ações globais e feedback de execução) ---------- */
  async function comandarVarios(indices, ligar) {
    const ok = [], falhas = [];
    for (const i of indices) {
      const dev = CFG.devices[i];
      if (!dev) continue;
      if (estadoDe(dev.nome).ligado === ligar && estadoDe(dev.nome).confirmado) {
        ok.push(dev.nome + ' (já estava)');
        continue;
      }
      try {
        const r = await alternar(i, ligar);
        ok.push(dev.nome + (r.confirmado ? '' : ' (sem confirmação)'));
      } catch (e) { falhas.push(dev.nome + ': ' + e.message); }
    }
    return { ok, falhas };
  }

  const tudo = ligar => comandarVarios(CFG.devices.map((_, i) => i), ligar);
  const ligarPorLocal = (local, ligar) => comandarVarios(
    CFG.devices.map((d, i) => semAcento(d.local) === semAcento(local) ? i : -1).filter(i => i >= 0), ligar
  );

  function relatarCena(nome, resultados) {
    const ok = resultados.flatMap(r => r.ok || []);
    const falhas = resultados.flatMap(r => r.falhas || []);
    if (!CFG.devices.length) {
      toast('Cena ' + nome + ': nenhum dispositivo configurado', 'err');
      return 'Nenhum dispositivo configurado.';
    }
    let msg = 'Cena ' + nome + ': ' + (ok.length ? ok.join(', ') : 'nenhum dispositivo compatível');
    if (falhas.length) msg += ' · Falhou: ' + falhas.join('; ');
    toast(msg, falhas.length ? 'err' : 'ok');
    registrar(msg);
    falar(falhas.length ? 'Cena ' + nome + ' com falhas.' : 'Cena ' + nome + ' aplicada.');
    return msg;
  }

  const CENAS = [
    {
      nome: 'Bom dia', sub: 'Sala e Cozinha', icon: 'sun', tone: 'tone-amber', global: false,
      fazer: async () => {
        const r = [await ligarPorLocal('Sala', true), await ligarPorLocal('Cozinha', true)];
        if (Spotify.token) await Spotify.tocar().catch(() => {});
        return relatarCena('Bom dia', r);
      }
    },
    {
      nome: 'Cinema', sub: 'Apagar Sala + TV', icon: 'film', tone: 'tone-violet', global: false,
      fazer: async () => {
        const r = [await ligarPorLocal('Sala', false)];
        if (CFG.roku || CFG.bridge) {
          try { await Adaptadores.roku('PowerOn'); r.push({ ok: ['Roku PowerOn'], falhas: [] }); }
          catch (e) { r.push({ ok: [], falhas: ['Roku: ' + e.message] }); }
        }
        if (Spotify.token) await Spotify.pausar().catch(() => {});
        return relatarCena('Cinema', r);
      }
    },
    {
      nome: 'Boa noite', sub: 'Apagar luzes e mídia', icon: 'moon', tone: 'tone-sky', global: true,
      fazer: async () => {
        const luzes = CFG.devices.map((d, i) => Icons.isLightingDevice(d) ? i : -1).filter(i => i >= 0);
        const r = [luzes.length ? await comandarVarios(luzes, false) : await tudo(false)];
        if (Spotify.token) await Spotify.pausar().catch(() => {});
        return relatarCena('Boa noite', r);
      }
    },
    {
      nome: 'Sair', sub: 'Desligar casa e sair', icon: 'door', tone: 'tone-coral', global: true,
      fazer: async () => {
        const r = [await tudo(false)];
        if (Spotify.token) await Spotify.pausar().catch(() => {});
        if (CFG.bridge) await marcarPresenca(false, true).catch(() => {});
        return relatarCena('Sair', r);
      }
    },
    {
      nome: 'Tudo ligado', sub: 'Ligar toda a casa', icon: 'bolt', tone: 'tone-emerald', global: true,
      fazer: async () => relatarCena('Tudo ligado', [await tudo(true)])
    }
  ];

  async function executarCenaComConfirmacao(c, triggerBtn) {
    if (c.global && isVisitanteRestrito()) {
      toast('Cena global bloqueada para o perfil visitante.', 'err');
      return;
    }
    if (c.global) {
      const ok = await confirmDialog({
        title: 'Executar cena "' + c.nome + '"',
        message: 'Esta ação comanda múltiplos dispositivos da casa (' + c.sub + '). Deseja continuar?',
        confirmLabel: 'Executar ' + c.nome
      });
      if (!ok) return;
    }
    if (triggerBtn) { triggerBtn.classList.add('is-running'); triggerBtn.disabled = true; }
    registrar('cena · ' + c.nome);
    try { await c.fazer(); }
    catch (e) { toast(e.message, 'err'); }
    finally {
      if (triggerBtn) { triggerBtn.classList.remove('is-running'); triggerBtn.disabled = !CFG.devices.length; }
    }
  }

  function atualizarEstadoCenas() {
    $$('#scenes .scene-tile').forEach(b => {
      b.disabled = !CFG.devices.length;
    });
  }

  function desenharCenas() {
    const alvo = $('#scenes');
    if (!alvo) return;
    alvo.innerHTML = '';
    for (const c of CENAS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'scene-tile ' + (c.tone || 'tone-sky');
      b.disabled = !CFG.devices.length;
      b.title = c.sub;
      if (c.global) b.dataset.visitorHide = 'true';
      const simbolos = { sun: '🌞', film: '🎬', moon: '🌙', door: '🚪', bolt: '⚡' };
      b.innerHTML = '<span class="scene-emoji" aria-hidden="true">' + (simbolos[c.icon] || '✨') + '</span><span>' + esc(c.nome) + '</span>';
      b.addEventListener('click', () => executarCenaComConfirmacao(c, b));
      alvo.append(b);
    }
  }

  /* ---------- ROKU ---------- */
  let rokuVerificada = false;
  function desenharRoku() {
    const selo = $('#roku-status');
    if (selo) {
      if (!CFG.roku && !CFG.bridge) {
        selo.textContent = 'sem IP e sem ponte'; selo.className = 'status-pill';
      } else if (rokuVerificada) {
        selo.textContent = 'conectada' + (CFG.roku ? ' · ' + CFG.roku : ''); selo.className = 'status-pill is-live';
      } else {
        selo.textContent = 'não verificado'; selo.className = 'status-pill';
      }
    }
    const hint = $('#roku-hint');
    if (hint) {
      hint.textContent = CFG.roku || CFG.bridge
        ? 'Use "Testar conexão" para confirmar a TV na rede. Comandos diretos sem ponte são enviados sem confirmação.'
        : 'Informe o IP da Roku ou configure a ponte em Configurações.';
    }
    const alvo = $('#roku-apps');
    if (!alvo) return;
    alvo.innerHTML = '';
    const apps = (CFG.rokuApps || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!apps.length) {
      alvo.innerHTML = '<div class="empty-inline panel-only">Nenhum app configurado. Cadastre em Configurações no formato Nome:ID.</div>';
      return;
    }
    for (const par of apps) {
      const [nome, id] = par.split(':').map(s => (s || '').trim());
      if (!nome || !id) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn compact';
      b.innerHTML = Icons.svg('play', 'ico-sm') + '<span>' + esc(nome) + '</span>';
      b.setAttribute('aria-label', 'Abrir ' + nome + ' na Roku');
      b.addEventListener('click', () => roku(id));
      alvo.append(b);
    }
  }

  function roku(tecla) {
    Adaptadores.roku(tecla)
      .then(r => registrar(r.via + ' · ' + tecla + (r.confirmado ? ' · confirmado' : ' · enviado')))
      .catch(e => toast(e.message, 'err'));
  }
  $$('[data-key]').forEach(b => b.addEventListener('click', () => roku(b.dataset.key)));

  $('#btn-testar-roku')?.addEventListener('click', async () => {
    const selo = $('#roku-status');
    selo.textContent = 'testando…'; selo.className = 'status-pill';
    try {
      if (!CFG.bridge) throw new Error('sem ponte o navegador não consegue ler a resposta da Roku');
      try {
        const d = await ponteFetch('/api/integracoes');
        const lista = Array.isArray(d) ? d : (d && Array.isArray(d.integracoes) ? d.integracoes : []);
        const rk = lista.find(x => /roku/i.test(String(x.nome || x.id || '')));
        if (rk && (rk.ok === true || rk.online === true)) {
          rokuVerificada = true; desenharRoku(); toast('Roku verificada pela ponte', 'ok'); return;
        }
      } catch {}
      const d = await ponteFetch('/api/descobrir', { method: 'POST', body: {}, timeout: 20000 });
      const achados = d && d.achados && Array.isArray(d.achados.roku) ? d.achados.roku : [];
      if (achados.length) {
        rokuVerificada = true;
        if (!CFG.roku) { CFG.roku = String(achados[0]); salvarConfig(); }
        desenharRoku(); toast('Roku encontrada em ' + achados[0], 'ok'); return;
      }
      throw new Error('nenhuma Roku respondeu na rede');
    } catch (e) {
      rokuVerificada = false; desenharRoku();
      toast('Roku não verificada: ' + e.message, 'err');
    }
  });

  /* ---------- SPOTIFY ---------- */
  const Spotify = {
    token: null, expira: 0, refresh: null, tocando: null, timer: null, volumeAtual: null,
    redirect() {
      if (CFG.spotifyRedirect && CFG.spotifyRedirect.trim()) return CFG.spotifyRedirect.trim();
      if (location.protocol.startsWith('http') && location.origin !== 'null') return location.origin;
      return 'http://127.0.0.1:8099';
    },
    async iniciar() {
      this.desenharEmbed();
      this.token = localStorage.getItem('sp_token');
      this.refresh = localStorage.getItem('sp_refresh');
      this.expira = +(localStorage.getItem('sp_expira') || 0);
      const params = new URLSearchParams(location.search);
      if (params.get('code')) await this.trocarCodigo(params.get('code'));
      else if (params.get('error')) {
        toast('Spotify: acesso negado', 'err');
        history.replaceState({}, '', location.pathname);
      }
      if (this.token && Date.now() < this.expira) this.conectado();
      else if (this.refresh) this.renovarToken();
      else this.desconectado('desconectado');
    },
    desenharEmbed() {
      const id = String(CFG.playlist || '').trim().replace(/^spotify:playlist:/, '')
        .replace(/^https:\/\/open\.spotify\.com\/playlist\//, '').split(/[?/]/)[0];
      if (id) {
        $('#sp-embed').src = 'https://open.spotify.com/embed/playlist/' + encodeURIComponent(id) + '?theme=0';
        $('#sp-embed-wrap').hidden = false;
        $('#sp-embed-hint').hidden = true;
      } else {
        $('#sp-embed').removeAttribute('src');
        $('#sp-embed-wrap').hidden = true;
        $('#sp-embed-hint').hidden = false;
      }
    },
    async entrar() {
      if (location.protocol === 'file:') {
        toast('Abra o hub pelo servidor local (http://127.0.0.1:8099) para conectar o Spotify', 'err');
        return;
      }
      if (!CFG.spotifyId) { toast('Informe o Client ID do Spotify em Configurações', 'err'); return; }
      const verifier = crypto.randomUUID() + crypto.randomUUID();
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
        .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
      localStorage.setItem('sp_verifier', verifier);
      localStorage.setItem('sp_redirect_usado', this.redirect());
      location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
        client_id: CFG.spotifyId, response_type: 'code', redirect_uri: this.redirect(),
        scope: 'user-read-playback-state user-modify-playback-state user-read-currently-playing',
        code_challenge_method: 'S256', code_challenge: challenge
      });
    },
    async trocarCodigo(codigo) {
      const verifier = localStorage.getItem('sp_verifier') || '';
      const redirectUsado = localStorage.getItem('sp_redirect_usado') || this.redirect();
      history.replaceState({}, '', location.pathname);
      try {
        const r = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: CFG.spotifyId, grant_type: 'authorization_code',
            code: codigo, redirect_uri: redirectUsado, code_verifier: verifier
          })
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.access_token) { this.guardarTokens(d); toast('Spotify conectado', 'ok'); }
        else toast('Spotify: ' + (d.error_description || d.error || ('HTTP ' + r.status)), 'err');
      } catch (err) { toast('Spotify: erro de rede (' + err.message + ')', 'err'); }
    },
    guardarTokens(d) {
      this.token = d.access_token;
      this.expira = Date.now() + Math.max(0, (d.expires_in || 3600) - 60) * 1000;
      localStorage.setItem('sp_token', this.token);
      localStorage.setItem('sp_expira', String(this.expira));
      if (d.refresh_token) {
        this.refresh = d.refresh_token;
        localStorage.setItem('sp_refresh', this.refresh);
      }
      this.conectado();
    },
    async renovarToken() {
      if (!this.refresh) return false;
      try {
        const r = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: CFG.spotifyId, grant_type: 'refresh_token', refresh_token: this.refresh })
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.access_token) { this.guardarTokens(d); return true; }
      } catch {}
      this.desconectado('sessão expirada');
      return false;
    },
    conectado() {
      $('#sp-connected').hidden = false;
      $('#sp-disconnected').hidden = true;
      $('#sp-status').textContent = 'conectado';
      $('#sp-status').className = 'status-pill is-live';
      this.atualizar();
      if (!this.timer) this.timer = setInterval(() => { if (!document.hidden && viewAtiva === 'media') this.atualizar(); }, 3500);
    },
    desconectado(motivo) {
      this.tocando = null; this.volumeAtual = null;
      $('#sp-connected').hidden = true;
      $('#sp-disconnected').hidden = false;
      $('#sp-status').textContent = motivo || 'desconectado';
      $('#sp-status').className = 'status-pill';
      $('#sp-vol').disabled = true;
      $('#sp-vol-n').textContent = '—';
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
    },
    async api(caminho, metodo = 'GET', corpo) {
      if (!this.token) throw new Error('Spotify não conectado');
      if (Date.now() >= this.expira && !(await this.renovarToken()))
        throw new Error('Sessão do Spotify expirada');
      const r = await fetch('https://api.spotify.com/v1' + caminho, {
        method: metodo,
        headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' },
        body: corpo ? JSON.stringify(corpo) : undefined
      });
      if (r.status === 204) return null;
      if (!r.ok) throw new Error('Spotify respondeu ' + r.status);
      return r.json();
    },
    async atualizar() {
      try {
        const d = await this.api('/me/player');
        $('#sp-status').textContent = 'conectado';
        $('#sp-status').className = 'status-pill is-live';
        if (!d || !d.item) {
          $('#sp-title').textContent = 'Nada tocando';
          $('#sp-artist').textContent = 'Abra o Spotify em algum aparelho';
          $('#sp-device').textContent = d && d.device ? 'Aparelho ativo: ' + d.device.name : '';
          $('#sp-bar').style.width = '0%';
          this.tocando = false;
          $('#sp-play').innerHTML = Icons.svg('play');
        } else {
          this.tocando = !!d.is_playing;
          $('#sp-play').innerHTML = Icons.svg(d.is_playing ? 'pause' : 'play');
          $('#sp-title').textContent = d.item.name || '—';
          $('#sp-artist').textContent = (d.item.artists || []).map(a => a.name).join(', ');
          $('#sp-device').textContent = d.device ? 'Tocando em ' + d.device.name : '';
          const pct = d.item.duration_ms ? Math.min(100, Math.round((d.progress_ms / d.item.duration_ms) * 100)) : 0;
          $('#sp-bar').style.width = pct + '%';
          const img = d.item.album && d.item.album.images && d.item.album.images[0];
          if (img) $('#sp-art').src = img.url;
        }
        const vol = d && d.device && typeof d.device.volume_percent === 'number' ? d.device.volume_percent : null;
        this.volumeAtual = vol;
        $('#sp-vol').disabled = vol === null;
        if (vol !== null) { $('#sp-vol').value = vol; $('#sp-vol-n').textContent = vol + '%'; }
        else $('#sp-vol-n').textContent = '—';
      } catch (e) {
        this.desconectado('sem leitura: ' + e.message);
      }
    },
    comando(caminho, metodo, rotulo) {
      return this.api(caminho, metodo)
        .then(() => { registrar('Spotify · ' + rotulo); setTimeout(() => this.atualizar(), 400); })
        .catch(e => { toast(e.message, 'err'); throw e; });
    },
    tocar() { return this.comando('/me/player/play', 'PUT', 'tocar'); },
    pausar() { return this.comando('/me/player/pause', 'PUT', 'pausar'); },
    proxima() { return this.comando('/me/player/next', 'POST', 'próxima'); },
    anterior() { return this.comando('/me/player/previous', 'POST', 'anterior'); },
    alternarPlay() {
      if (this.tocando === null) { toast('Spotify sem leitura do player', 'err'); return; }
      return this.tocando ? this.pausar() : this.tocar();
    },
    volume(v) {
      return this.api('/me/player/volume?volume_percent=' + v, 'PUT')
        .then(() => { this.volumeAtual = Number(v); })
        .catch(e => toast(e.message, 'err'));
    }
  };
  $('#sp-login')?.addEventListener('click', () => {
    if (!CFG.spotifyId && !isVisitanteRestrito()) abrirCampo('cfg-sp-id');
    else Spotify.entrar();
  });
  $('#sp-play')?.addEventListener('click', () => Spotify.alternarPlay()?.catch(() => {}));
  $('#sp-next')?.addEventListener('click', () => Spotify.proxima().catch(() => {}));
  $('#sp-prev')?.addEventListener('click', () => Spotify.anterior().catch(() => {}));
  $('#sp-vol')?.addEventListener('input', e => { $('#sp-vol-n').textContent = e.target.value + '%'; });
  $('#sp-vol')?.addEventListener('change', e => Spotify.volume(e.target.value));

  /* ---------- LEMBRETES (locais com desfazer e alarme real) ---------- */
  let lembretes = parseJSONSeguro(localStorage.getItem('hub_lembretes'), []);
  if (!Array.isArray(lembretes)) lembretes = [];
  let audioCtx = null;

  function tocarAlarme() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.frequency.value = 880;
      osc.connect(gain); gain.connect(audioCtx.destination);
      gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.1);
      osc.start(); osc.stop(audioCtx.currentTime + 1.1);
    } catch {}
  }

  function desenharLembretes() {
    const lista = $('#reminders');
    if (!lista) return;
    lista.innerHTML = '';
    if (!lembretes.length) {
      lista.innerHTML = '<li class="empty-inline">Nenhum lembrete pendente neste aparelho.</li>';
    }
    lembretes.forEach((l, i) => {
      const li = document.createElement('li');
      li.className = 'op-item';
      li.innerHTML =
        '<input type="checkbox" ' + (l.feito ? 'checked' : '') + ' aria-label="Concluir lembrete ' + esc(l.texto) + '">' +
        '<div class="op-item-body">' +
          '<span class="op-item-title' + (l.feito ? ' is-done' : '') + '">' + esc(l.texto) + '</span>' +
          (l.hora ? '<span class="op-item-meta">' + esc(l.hora) + (l.antecedenciaMin ? ' · aviso ' + l.antecedenciaMin + ' min antes' : '') + '</span>' : '') +
        '</div>' +
        '<button type="button" class="tool-btn del" aria-label="Remover lembrete ' + esc(l.texto) + '">' + Icons.svg('trash', 'ico-sm') + '</button>';
      li.querySelector('input').addEventListener('change', e => {
        l.feito = e.target.checked; guardarLembretes();
      });
      li.querySelector('.del').addEventListener('click', () => {
        const removido = lembretes.splice(i, 1)[0];
        guardarLembretes();
        toast('Lembrete removido', 'ok', {
          onUndo: () => { lembretes.splice(i, 0, removido); guardarLembretes(); }
        });
      });
      lista.append(li);
    });
    const cnt = $('#notes-count');
    if (cnt) cnt.textContent = String(lembretes.filter(l => !l.feito).length);
  }

  function guardarLembretes() {
    localStorage.setItem('hub_lembretes', JSON.stringify(lembretes));
    desenharLembretes();
  }

  function novoLembrete(texto, hora = '', antecedenciaMin = 10) {
    const t = String(texto || '').trim();
    if (!t) return;
    lembretes.push({
      texto: t, feito: false, hora: hora || '',
      antecedenciaMin: Number(antecedenciaMin) || 0, avisado: false, preAvisado: false
    });
    guardarLembretes();
    registrar('lembrete · ' + t + (hora ? ' às ' + hora : ''));
    if (hora && 'Notification' in window && Notification.permission === 'default')
      Notification.requestPermission().catch(() => {});
  }

  function verificarAlarmes() {
    const agora = new Date();
    const hhmm = String(agora.getHours()).padStart(2, '0') + ':' + String(agora.getMinutes()).padStart(2, '0');
    let mudou = false;
    for (const l of lembretes) {
      if (!l.feito && !l.preAvisado && l.hora && l.antecedenciaMin) {
        const [h, m] = l.hora.split(':').map(Number);
        const alvo = new Date(agora); alvo.setHours(h, m - l.antecedenciaMin, 0, 0);
        const pre = String(alvo.getHours()).padStart(2, '0') + ':' + String(alvo.getMinutes()).padStart(2, '0');
        if (pre === hhmm) {
          l.preAvisado = true; mudou = true;
          toast('Em ' + l.antecedenciaMin + ' min: ' + l.texto, 'ai');
          falar('Lembrete em ' + l.antecedenciaMin + ' minutos: ' + l.texto + ', às ' + l.hora.replace(':', ' e ') + '.', true);
          tocarAlarme();
        }
      }
      if (!l.feito && !l.avisado && l.hora === hhmm) {
        l.avisado = true; mudou = true;
        toast('Lembrete: ' + l.texto, 'ai');
        registrar('alarme de lembrete · ' + l.texto);
        falar('Lembrete: ' + l.texto, true);
        tocarAlarme();
        if ('Notification' in window && Notification.permission === 'granted') {
          try { new Notification('Hub de Casa Inteligente', { body: l.texto }); } catch {}
        }
      }
    }
    if (mudou) guardarLembretes();
  }
  setInterval(verificarAlarmes, 20000);

  $('#add-reminder')?.addEventListener('click', () => {
    const inp = $('#new-reminder');
    if (!inp.value.trim()) { toast('Escreva o texto do lembrete', 'err'); inp.focus(); return; }
    novoLembrete(inp.value, $('#new-time').value, $('#new-antecedencia').value);
    inp.value = ''; $('#new-time').value = '';
    toast('Lembrete adicionado', 'ok');
  });
  $('#new-reminder')?.addEventListener('keydown', e => { if (e.key === 'Enter') $('#add-reminder').click(); });
  $('#clear-log')?.addEventListener('click', () => { $('#log').innerHTML = ''; });
  $('#clear-history')?.addEventListener('click', async () => {
    if (!CFG.bridge) { $('#history-log').innerHTML = ''; return; }
    const ok = await confirmDialog({
      title: 'Limpar histórico na ponte',
      message: 'Todos os registros de atividade salvos na ponte serão apagados.',
      confirmLabel: 'Limpar histórico',
      danger: true
    });
    if (!ok) return;
    try {
      await ponteFetch('/api/historico', { method: 'DELETE' });
      $('#history-log').innerHTML = '';
      toast('Histórico apagado na ponte', 'ok');
    } catch (e) { toast('Não foi possível apagar: ' + e.message, 'err'); }
  });

  /* ---------- BARRA UNIFICADA DE COMANDO E BUSCA (Ctrl+K) ---------- */
  function intencaoLigar(t) {
    if (/\b(desligar|desliga|desligue|apagar|apaga|apague|desativar|desativa|desative)\b/.test(t)) return false;
    if (/\bnao (ligar|liga|acender|acende)\b/.test(t)) return false;
    if (/\b(ligar|liga|ligue|acender|acende|acenda|ativar|ativa|ative)\b/.test(t)) return true;
    return null;
  }

  async function executarComandoIA(fala, porVoz = false) {
    const texto = String(fala || '').trim();
    if (!texto) return;
    fecharResultadosBusca();
    registrar('Comando · "' + texto + '"');
    const sendBtn = $('#ai-send');
    if (sendBtn) sendBtn.disabled = true;
    try {
      if (CFG.bridge) {
        try {
          toast('Processando comando na ponte…', 'ai');
          const d = await ponteFetch('/api/assistente', {
            method: 'POST',
            body: {
              comando: texto,
              contexto: { clima: $('#weather').hidden ? '' : $('#w-temp').textContent + ' ' + $('#w-desc').textContent }
            }
          });
          if (d && d.resposta) { toast(d.resposta, 'ai'); falar(d.resposta, porVoz); }
          else toast('A ponte executou sem resposta textual.', 'ok');
          await carregarEstadoRemoto();
          return;
        } catch (e) {
          if (e.status !== 404) {
            toast('Comando não confirmado pela ponte: ' + e.message, 'err');
            return;
          }
        }
      }
      await interpretarLocal(texto, porVoz);
    } finally {
      if (sendBtn) sendBtn.disabled = false;
      $('#ai-input').value = '';
      atualizarLimparComando();
    }
  }

  async function interpretarLocal(fala, porVoz = false) {
    const t = semAcento(fala);
    if (/\b(lembrar|lembre|anotar|anota)\b/.test(t) || t.includes('nao esquec')) {
      const texto = fala.replace(/.*?(lembrar de|lembre-me de|me lembra de|lembrete|anota que|anotar)\s*/i, '').trim();
      const h = t.match(/\b(\d{1,2})[:h](\d{2})\b/);
      novoLembrete(texto || fala, h ? h[1].padStart(2, '0') + ':' + h[2] : '');
      falar('Anotado.', porVoz); toast('Lembrete salvo', 'ok'); return;
    }
    const ligar = intencaoLigar(t);
    const timerMatch = t.match(/\bem\s+(\d{1,3})\s*(min|minutos?|h|horas?)\b/);
    if (ligar !== null && timerMatch) {
      const i = acharDispositivo(t);
      if (i > -1) {
        const minutos = timerMatch[2].startsWith('h') ? Number(timerMatch[1]) * 60 : Number(timerMatch[1]);
        try {
          await criarTimer(CFG.devices[i].nome, ligar ? 'on' : 'off', minutos);
          toast(CFG.devices[i].nome + ': ' + (ligar ? 'ligar' : 'desligar') + ' em ' + minutos + ' min', 'ok');
          falar('Agendado.', porVoz);
        } catch (e) { toast('Timer não agendado: ' + e.message, 'err'); }
        return;
      }
    }
    if (/\b(tocar|toca|play)\b/.test(t) && !/\bpaus/.test(t) && !/\bradio\b/.test(t) && !/\bpodcast\b/.test(t) && !/\bplaylist\b/.test(t)) {
      if (!Spotify.token) { toast('Spotify não conectado', 'err'); return; }
      await Spotify.tocar().catch(() => {}); return;
    }
    if (/\b(pausa|pausar|parar a musica|para a musica)\b/.test(t)) {
      if (!Spotify.token) { toast('Spotify não conectado', 'err'); return; }
      await Spotify.pausar().catch(() => {}); return;
    }
    if (/\b(proxima|pular)\b/.test(t)) { if (Spotify.token) await Spotify.proxima().catch(() => {}); return; }
    if (/\b(anterior)\b/.test(t)) { if (Spotify.token) await Spotify.anterior().catch(() => {}); return; }
    if (/\b(aumentar|mais)\b.*\bvolume\b/.test(t) || /\bvolume\b.*\b(aumentar|mais)\b/.test(t)) {
      if (Spotify.volumeAtual === null) { toast('Volume do Spotify desconhecido', 'err'); return; }
      Spotify.volume(Math.min(100, Spotify.volumeAtual + 15)); return;
    }
    if (/\b(diminuir|abaixar|menos)\b.*\bvolume\b/.test(t) || /\bvolume\b.*\b(diminuir|abaixar|menos)\b/.test(t)) {
      if (Spotify.volumeAtual === null) { toast('Volume do Spotify desconhecido', 'err'); return; }
      Spotify.volume(Math.max(0, Spotify.volumeAtual - 15)); return;
    }
    if (/\b(tv|televisao|roku)\b/.test(t) && ligar !== null) {
      try {
        const r = await Adaptadores.roku(ligar ? 'PowerOn' : 'PowerOff');
        toast('TV: comando ' + (ligar ? 'ligar' : 'desligar') + (r.confirmado ? ' confirmado' : ' enviado'), 'ok');
      } catch (e) { toast('TV: ' + e.message, 'err'); }
      return;
    }
    if (/\b(radio)\b/.test(t) && /\b(parar|para|desligar|desliga)\b/.test(t)) {
      Radio.parar(); falar('Rádio parada.', porVoz); toast('Rádio parada', 'ok'); return;
    }
    const radioVoz = t.match(/(?:tocar|ouvir|colocar|ligar)(?: a)? radio(?: (.+))?/);
    if (radioVoz) {
      const termo = (radioVoz[1] || '').trim();
      if (!termo) { toast('Informe o nome da rádio', 'err'); return; }
      const achadas = await Radio.procurar(termo);
      if (achadas.length) await Radio.tocar(achadas[0]);
      else toast('Nenhuma rádio encontrada para "' + termo + '"', 'err');
      return;
    }
    const amazonVoz = t.match(/(?:tocar|ouvir|colocar)(?: no| na)? amazon(?: music)?(?: (.+))?/) ||
                      t.match(/amazon music(?: (.+))?/);
    if (amazonVoz) { abrirAmazonMusic((amazonVoz[1] || '').trim()); return; }
    if (/^repete/.test(t)) { falar(ultimaFala || 'Ainda não falei nada.', true); return; }
    if (/mais devagar/.test(t)) {
      const atual = Number(localStorage.getItem('hub_fala_rate')) || 1;
      localStorage.setItem('hub_fala_rate', String(Math.max(0.6, atual - 0.15)));
      falar(ultimaFala || 'Velocidade reduzida.', true); return;
    }
    const timerVoz = t.match(/timer(?: de cozinha)? (?:de )?(\d+) minutos?/);
    if (timerVoz) {
      const min = Number(timerVoz[1]);
      toast('Timer de ' + min + ' min iniciado', 'ok');
      falar('Timer de ' + min + ' minutos iniciado.', porVoz);
      setTimeout(() => { falar('Timer acabou: ' + min + ' minutos.', true); toast('Timer de ' + min + ' min finalizado', 'ai'); tocarAlarme(); }, min * 60000);
      return;
    }
    const tradVoz = t.match(/traduzir? (.+?) para (ingles|espanhol)/);
    if (tradVoz) { await traduzirFalado(tradVoz[1], tradVoz[2] === 'ingles' ? 'en' : 'es'); return; }
    const calcVoz = t.match(/quanto (?:e|da) ([\d\s+\-*/().,]+)$/);
    if (calcVoz) {
      const res = safeArithmeticEval(calcVoz[1]);
      if (res !== null) {
        const formatado = String(Number(res.toFixed(6))).replace('.', ',');
        toast('Resultado: ' + formatado, 'ai');
        falar('Dá ' + formatado + '.', porVoz);
      } else {
        toast('Expressão matemática inválida', 'err');
      }
      return;
    }
    const convVoz = t.match(/converter (\d+(?:[.,]\d+)?) (km|quilometros|milhas|kg|quilos|libras|celsius|fahrenheit)/);
    if (convVoz) {
      const v = Number(convVoz[1].replace(',', '.')), unidade = convVoz[2];
      const mapa = {
        km: [v * 0.621371, 'milhas'], quilometros: [v * 0.621371, 'milhas'],
        milhas: [v * 1.60934, 'quilômetros'], kg: [v * 2.20462, 'libras'],
        quilos: [v * 2.20462, 'libras'], libras: [v * 0.453592, 'quilos'],
        celsius: [v * 9 / 5 + 32, 'graus Fahrenheit'], fahrenheit: [(v - 32) * 5 / 9, 'graus Celsius']
      };
      const [resultado, nome] = mapa[unidade];
      const resp = v + ' ' + unidade + ' = ' + resultado.toFixed(2).replace('.', ',') + ' ' + nome;
      toast(resp, 'ai'); falar(resp, porVoz); return;
    }
    const playlistVoz = t.match(/tocar playlist (.+)/);
    if (playlistVoz) {
      if (!Spotify.token) { toast('Conecte o Spotify primeiro', 'err'); return; }
      try {
        const r = await fetch('https://api.spotify.com/v1/search?type=playlist&limit=1&q=' + encodeURIComponent(playlistVoz[1]),
          { headers: { Authorization: 'Bearer ' + Spotify.token } });
        const d = await r.json();
        const pl = d.playlists && d.playlists.items[0];
        if (!pl) throw new Error('playlist não encontrada');
        await Spotify.api('/me/player/play', 'PUT', { context_uri: pl.uri });
        toast('Tocando playlist ' + pl.name, 'ok');
        falar('Tocando a playlist ' + pl.name + '.', porVoz);
      } catch (e) { toast('Playlist: ' + e.message, 'err'); }
      return;
    }
    if (/ja tomei/.test(t)) {
      const hoje = new Date().toDateString();
      remedios.forEach(r => { r.tomadoEm = hoje; });
      localStorage.setItem('hub_remedios', JSON.stringify(remedios));
      desenharRemedios();
      toast('Remédios marcados como tomados hoje', 'ok');
      falar('Registrado.', porVoz); return;
    }
    const compraVoz = t.match(/adicionar (.+?) (?:na|a) lista(?: de compras)?$/);
    if (compraVoz) {
      try {
        await adicionarNota(compraVoz[1], 'compra');
        toast('Adicionado à lista de compras: ' + compraVoz[1], 'ok');
        falar(compraVoz[1] + ' adicionado à lista de compras.', porVoz);
      } catch (e) { toast('Não foi possível adicionar: ' + e.message, 'err'); }
      return;
    }
    if (/\b(previsao|tempo amanha|vai chover)\b/.test(t)) { await previsaoFalada(); return; }
    if (/\b(briefing|resumo do dia)\b/.test(t)) { await briefingFalado(); return; }
    if (/\b(noticias|noticia)\b/.test(t)) { await noticiasFaladas(); return; }
    const podVoz = t.match(/(?:tocar|ouvir) podcast(?: (.+))?/);
    if (podVoz && podVoz[1]) {
      ativarView('media');
      await procurarPodcast(podVoz[1]);
      return;
    }
    const cena = CENAS.find(c => t.includes(semAcento(c.nome)));
    if (cena && ligar === null) { await cena.fazer(); return; }
    if (ligar !== null) {
      if (/\b(tudo|todas|todos)\b/.test(t)) {
        relatarCena(ligar ? 'ligar tudo' : 'desligar tudo', [await tudo(ligar)]); return;
      }
      const i = acharDispositivo(t);
      if (i > -1) {
        try {
          const r = await alternar(i, ligar);
          falar(CFG.devices[i].nome + (ligar ? ' ligado' : ' desligado') + (r.confirmado ? '.' : ', sem confirmação.'), porVoz);
        } catch {}
        return;
      }
      const local = [...new Set(CFG.devices.map(d => d.local).filter(Boolean))].find(l => t.includes(semAcento(l)));
      if (local) {
        relatarCena((ligar ? 'ligar ' : 'desligar ') + local, [await ligarPorLocal(local, ligar)]); return;
      }
      toast('Dispositivo ou cômodo não encontrado: "' + fala + '"', 'err');
      return;
    }
    toast('Comando não reconhecido: "' + fala + '". Pressione ? para ver exemplos.', 'err');
  }

  function acharDispositivo(texto) {
    const t = semAcento(texto);
    let achado = -1, maior = 0;
    CFG.devices.forEach((d, i) => {
      const nome = semAcento(d.nome);
      if (nome && t.includes(nome) && nome.length > maior) { achado = i; maior = nome.length; }
    });
    if (achado > -1) return achado;
    return CFG.devices.findIndex(d =>
      semAcento(d.nome).split(/\s+/).some(p => p.length > 3 && new RegExp('\\b' + p + '\\b').test(t)));
  }

  /* Busca instantânea integrada na barra unificada (com setas ↑↓ e filtro visitante) */
  let resultadoAtivoIdx = -1;
  let resultadosBuscaAtuais = [];

  function fecharResultadosBusca() {
    const alvo = $('#search-results');
    const inp = $('#ai-input');
    resultadoAtivoIdx = -1;
    resultadosBuscaAtuais = [];
    if (alvo) { alvo.hidden = true; alvo.innerHTML = ''; }
    if (inp) { inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); }
  }

  function atualizarDestaqueBusca() {
    const btns = $$('#search-results .command-result-btn');
    const inp = $('#ai-input');
    btns.forEach((b, idx) => {
      const active = idx === resultadoAtivoIdx;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
      if (active && inp) inp.setAttribute('aria-activedescendant', b.id);
    });
    if (resultadoAtivoIdx < 0 && inp) inp.removeAttribute('aria-activedescendant');
  }

  function atualizarLimparComando() {
    const btn = $('#ai-clear');
    if (btn) btn.hidden = !$('#ai-input').value.trim();
  }

  let buscaDebounce = null;
  function atualizarResultadosBusca(valor) {
    const q = semAcento(valor.trim());
    const alvo = $('#search-results');
    if (!alvo) return;
    if (!q || q.length < 2) { fecharResultadosBusca(); return; }
    const restrito = isVisitanteRestrito();
    const resultados = [];
    CFG.devices.forEach((d, i) => {
      if (semAcento(d.nome + ' ' + (d.local || '')).includes(q)) {
        resultados.push({
          rotulo: d.nome + (d.local ? ' · ' + d.local : ''),
          meta: rotuloEstado(d),
          acao: () => {
            ativarView('overview');
            comodoAtivo = 'Todos';
            desenharComodos();
            desenharDispositivos(true);
            const card = $('.device-card[data-i="' + i + '"] .device-main-btn');
            if (card) { card.scrollIntoView({ block: 'center' }); card.focus(); }
          }
        });
      }
    });
    for (const c of CENAS) {
      if (restrito && c.global) continue;
      if (semAcento(c.nome).includes(q)) {
        resultados.push({ rotulo: 'Cena · ' + c.nome, meta: c.sub, acao: () => executarCenaComConfirmacao(c, null) });
      }
    }
    if (!restrito) {
      automacoesAtivas.forEach(a => {
        if (semAcento(a.nome + ' ' + (a.alvo || '')).includes(q)) {
          resultados.push({
            rotulo: 'Automação · ' + a.nome,
            meta: a.hora || a.evento || a.eventoSolar || '',
            acao: () => ativarView('automations')
          });
        }
      });
    }
    for (const button of $$('.panel-filters [data-view]')) {
      if (restrito && button.hasAttribute('data-visitor-hide')) continue;
      const rotulo = button.textContent.trim();
      if (semAcento(rotulo).includes(q)) {
        resultados.push({ rotulo, meta: 'Abrir painel', acao: () => ativarView(button.dataset.view) });
      }
    }
    if (!resultados.length) { fecharResultadosBusca(); return; }
    alvo.innerHTML = '';
    resultadosBuscaAtuais = resultados.slice(0, 8);
    resultadoAtivoIdx = -1;
    resultadosBuscaAtuais.forEach((r, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'cmd-res-' + idx;
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', 'false');
      b.className = 'command-result-btn';
      b.innerHTML = '<span>' + esc(r.rotulo) + '</span><span class="op-item-meta">' + esc(r.meta) + '</span>';
      b.addEventListener('click', () => {
        fecharResultadosBusca();
        $('#ai-input').value = '';
        atualizarLimparComando();
        r.acao();
      });
      alvo.append(b);
    });
    alvo.hidden = false;
    $('#ai-input')?.setAttribute('aria-expanded', 'true');
  }

  $('#ai-input')?.addEventListener('input', e => {
    atualizarLimparComando();
    clearTimeout(buscaDebounce);
    buscaDebounce = setTimeout(() => atualizarResultadosBusca(e.target.value), 120);
  });
  $('#ai-input')?.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && resultadosBuscaAtuais.length) {
      e.preventDefault();
      resultadoAtivoIdx = (resultadoAtivoIdx + 1) % resultadosBuscaAtuais.length;
      atualizarDestaqueBusca();
      return;
    }
    if (e.key === 'ArrowUp' && resultadosBuscaAtuais.length) {
      e.preventDefault();
      resultadoAtivoIdx = (resultadoAtivoIdx - 1 + resultadosBuscaAtuais.length) % resultadosBuscaAtuais.length;
      atualizarDestaqueBusca();
      return;
    }
    if (e.key === 'Enter') {
      if (resultadoAtivoIdx >= 0 && resultadosBuscaAtuais[resultadoAtivoIdx]) {
        e.preventDefault();
        const escolhido = resultadosBuscaAtuais[resultadoAtivoIdx];
        fecharResultadosBusca();
        $('#ai-input').value = '';
        atualizarLimparComando();
        escolhido.acao();
        return;
      }
      executarComandoIA($('#ai-input').value, false);
    }
    if (e.key === 'Escape') {
      clearTimeout(buscaDebounce);
      fecharResultadosBusca();
      e.target.blur();
    }
  });
  $('#ai-clear')?.addEventListener('click', () => {
    $('#ai-input').value = '';
    atualizarLimparComando();
    fecharResultadosBusca();
    $('#ai-input').focus();
  });
  $('#ai-send')?.addEventListener('click', () => executarComandoIA($('#ai-input').value, false));

  document.addEventListener('click', e => {
    if (!e.target.closest('.command-shell')) {
      clearTimeout(buscaDebounce);
      fecharResultadosBusca();
    }
  });

  $$('[data-suggest]').forEach(btn => {
    btn.addEventListener('click', () => {
      $('#ai-input').value = btn.dataset.suggest;
      atualizarLimparComando();
      $('#ai-input').focus();
    });
  });

  /* Atalhos globais de teclado (ignorados dentro de campos de edição) */
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('so-controles') &&
        !e.defaultPrevented && !$('.modal-backdrop.open') && !document.fullscreenElement &&
        !e.target.matches('input, textarea, select')) {
      modoControles(false);
      botaoControles.focus({ preventScroll: true });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      ativarView('overview');
      $('#ai-input').focus();
      $('#ai-input').select();
      return;
    }
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || $('.modal-backdrop.open')) return;
    if (e.key === '/') {
      e.preventDefault();
      ativarView('overview');
      $('#ai-input').focus();
    } else if (e.key === '?') {
      e.preventDefault();
      abrirAjuda();
    } else if (e.key === ',') {
      if (!isVisitanteRestrito()) { e.preventDefault(); abrirConfig(); }
    } else if (/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
      ativarView(VIEWS_ORDEM[Number(e.key) - 1]);
    }
  });

  /* Reconhecimento de voz */
  const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Reconhecimento) {
    const rec = new Reconhecimento();
    rec.lang = 'pt-BR'; rec.continuous = false; rec.interimResults = false;
    let ativo = false;
    const setListening = on => {
      ativo = on;
      const btn = $('#btn-mic');
      if (btn) {
        btn.classList.toggle('listening', on);
        btn.setAttribute('aria-pressed', String(on));
      }
      const badge = $('#mic-listening-pill');
      if (badge) badge.hidden = !on;
    };
    rec.onstart = () => { setListening(true); toast('Ouvindo comando…', 'ai'); };
    rec.onend = () => setListening(false);
    rec.onerror = e => {
      setListening(false);
      toast(e.error === 'not-allowed' ? 'Permita o microfone no navegador' : 'Não foi possível ouvir o comando', 'err');
    };
    rec.onresult = e => {
      const trans = e.results[0][0].transcript;
      $('#ai-input').value = trans;
      executarComandoIA(trans, true);
    };
    $('#btn-mic')?.addEventListener('click', () => {
      if (ativo) rec.stop(); else { try { rec.start(); } catch {} }
    });
  } else {
    const btn = $('#btn-mic');
    if (btn) btn.hidden = true;
  }

  /* ---------- AMAZON MUSIC, RÁDIO FM, PODCASTS E ÁUDIO ---------- */
  function abrirAmazonMusic(busca) {
    const q = String(busca || '').trim();
    const url = q ? 'https://music.amazon.com.br/search/' + encodeURIComponent(q) : 'https://music.amazon.com.br/my/library';
    window.open(url, '_blank', 'noopener');
    registrar('Amazon Music · ' + (q || 'biblioteca'));
  }
  $('#am-abrir')?.addEventListener('click', () => abrirAmazonMusic($('#am-busca').value));
  $('#am-busca')?.addEventListener('keydown', e => { if (e.key === 'Enter') abrirAmazonMusic($('#am-busca').value); });
  $('#am-biblioteca')?.addEventListener('click', () => abrirAmazonMusic(''));

  const RadioFav = {
    get() { return parseJSONSeguro(localStorage.getItem('hub_radio_fav'), []); },
    guardar(e) {
      const fav = this.get().filter(x => x.url_resolved !== e.url_resolved);
      fav.unshift({ name: e.name, url_resolved: e.url_resolved, state: e.state || '' });
      localStorage.setItem('hub_radio_fav', JSON.stringify(fav.slice(0, 10)));
    }
  };

  const Radio = {
    atual: null,
    async procurar(termo) {
      const lista = $('#radio-lista');
      lista.innerHTML = '<div class="empty-inline">Procurando estações…</div>';
      try {
        const url = 'https://de1.api.radio-browser.info/json/stations/search?' +
          new URLSearchParams({ name: termo, country: 'Brazil', hidebroken: 'true', order: 'votes', reverse: 'true', limit: '15' });
        const r = await fetch(url);
        if (!r.ok) throw new Error('diretório respondeu ' + r.status);
        const estacoes = (await r.json()).filter(e => e.url_resolved);
        if (!estacoes.length) {
          lista.innerHTML = '<div class="empty-inline">Nenhuma rádio encontrada para "' + esc(termo) + '".</div>';
          return [];
        }
        lista.innerHTML = '';
        for (const e of estacoes) {
          const linha = document.createElement('div');
          linha.className = 'op-item';
          linha.innerHTML =
            '<div class="op-item-body"><span class="op-item-title">' + esc(e.name.trim()) + '</span>' +
            '<span class="op-item-meta">' + [e.state, e.bitrate ? e.bitrate + ' kbps' : ''].filter(Boolean).map(esc).join(' · ') + '</span></div>' +
            '<button type="button" class="btn compact">Ouvir</button>';
          linha.querySelector('button').addEventListener('click', () => this.tocar(e));
          lista.append(linha);
        }
        return estacoes;
      } catch (err) {
        lista.innerHTML = '<div class="empty-inline">Falha ao buscar rádios: ' + esc(err.message) + '</div>';
        return [];
      }
    },
    async tocar(estacao, manterOrdem = false) {
      const player = $('#radio-player');
      player.src = estacao.url_resolved;
      try {
        await player.play();
        this.atual = estacao;
        RadioFav.guardar(estacao);
        if (!manterOrdem) this.fila = RadioFav.get();
        $('#radio-resume').disabled = true;
        $('#radio-status').textContent = 'tocando';
        $('#radio-status').className = 'status-pill is-live';
        $('#radio-agora').textContent = 'Tocando: ' + estacao.name.trim();
        $('#radio-parar').disabled = false;
        registrar('rádio · ' + estacao.name.trim());
      } catch (err) {
        if (err.name === 'AbortError') return;
        this.parar();
        $('#radio-agora').textContent = 'Esta rádio não respondeu (' + err.message + '). Tente outra estação.';
      }
    },
    parar() {
      const player = $('#radio-player');
      player.pause(); player.removeAttribute('src'); player.load();
      this.atual = null;
      $('#radio-status').textContent = 'parada';
      $('#radio-status').className = 'status-pill';
      $('#radio-agora').textContent = 'Nenhuma rádio tocando.';
      $('#radio-parar').disabled = true;
      $('#radio-resume').disabled = false;
    }
  };
  $('#radio-procurar')?.addEventListener('click', () => Radio.procurar($('#radio-busca').value));
  $('#radio-busca')?.addEventListener('keydown', e => { if (e.key === 'Enter') Radio.procurar($('#radio-busca').value); });
  $('#radio-parar')?.addEventListener('click', () => Radio.parar());

  $('#radio-resume').addEventListener('click', async () => {
    const termo = $('#radio-busca').value.trim();
    const ultima = RadioFav.get()[0];
    if (ultima && !termo) return Radio.tocar(ultima);
    const botao = $('#radio-resume');
    botao.disabled = true;
    const [primeira] = await Radio.procurar(termo);
    if (primeira) await Radio.tocar(primeira);
    botao.disabled = !!Radio.atual;
  });

  async function radioFavorita(delta) {
    const fav = Radio.fila || (Radio.fila = RadioFav.get());
    if (!fav.length) { toast('Escolha uma rádio na busca para começar.'); return; }
    const indice = fav.findIndex(e => e.url_resolved === Radio.atual?.url_resolved);
    const proxima = indice < 0 ? 0 : (indice + delta + fav.length) % fav.length;
    await Radio.tocar(fav[proxima], true);
  }
  $('#radio-ant')?.addEventListener('click', () => radioFavorita(-1));
  $('#radio-prox')?.addEventListener('click', () => radioFavorita(1));

  let gravador = null, pedacosGravacao = [];
  $('#radio-gravar')?.addEventListener('click', async () => {
    const btn = $('#radio-gravar');
    if (gravador && gravador.state === 'recording') { gravador.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      gravador = new MediaRecorder(stream); pedacosGravacao = [];
      gravador.ondataavailable = e => pedacosGravacao.push(e.data);
      gravador.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const url = URL.createObjectURL(new Blob(pedacosGravacao, { type: 'audio/webm' }));
        const a = document.createElement('a');
        a.href = url; a.download = 'trecho-radio-' + Date.now() + '.webm'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        btn.textContent = 'Gravar trecho';
        toast('Trecho gravado e baixado (via microfone local)', 'ok');
      };
      gravador.start();
      btn.textContent = 'Parar gravação';
    } catch { toast('Permita o acesso ao microfone para gravar', 'err'); }
  });

  async function procurarPodcast(termo) {
    const lista = $('#pod-lista');
    lista.innerHTML = '<div class="empty-inline">Procurando podcasts…</div>';
    try {
      const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: termo, media: 'podcast', country: 'BR', limit: '10' }));
      if (!r.ok) throw new Error('busca respondeu ' + r.status);
      const d = await r.json();
      if (!d.results.length) { lista.innerHTML = '<div class="empty-inline">Nenhum podcast encontrado.</div>'; return; }
      lista.innerHTML = '';
      for (const pod of d.results) {
        const linha = document.createElement('div');
        linha.className = 'op-item';
        linha.innerHTML =
          '<div class="op-item-body"><span class="op-item-title">' + esc(pod.collectionName) + '</span>' +
          '<span class="op-item-meta">' + esc(pod.artistName || '') + '</span></div>' +
          '<button type="button" class="btn compact">Episódios</button>';
        linha.querySelector('button').addEventListener('click', () => episodiosPodcast(pod));
        lista.append(linha);
      }
    } catch (err) { lista.innerHTML = '<div class="empty-inline">Falha na busca: ' + esc(err.message) + '</div>'; }
  }

  async function episodiosPodcast(pod) {
    const lista = $('#pod-lista');
    lista.innerHTML = '<div class="empty-inline">Carregando episódios de ' + esc(pod.collectionName) + '…</div>';
    try {
      const r = await fetch(pod.feedUrl);
      if (!r.ok) throw new Error('feed respondeu ' + r.status);
      const xml = new DOMParser().parseFromString(await r.text(), 'text/xml');
      const itens = [...xml.querySelectorAll('item')].slice(0, 10);
      if (!itens.length) throw new Error('feed sem episódios');
      lista.innerHTML = '';
      for (const item of itens) {
        const titulo = item.querySelector('title')?.textContent || 'Episódio';
        const audio = item.querySelector('enclosure')?.getAttribute('url');
        if (!audio) continue;
        const linha = document.createElement('div');
        linha.className = 'op-item';
        linha.innerHTML = '<div class="op-item-body"><span class="op-item-title">' + esc(titulo) + '</span></div>' +
          '<button type="button" class="btn compact">Ouvir</button>';
        linha.querySelector('button').addEventListener('click', async () => {
          const player = $('#pod-player'); player.src = audio;
          try { await player.play(); toast('Tocando: ' + titulo, 'ok'); }
          catch { toast('Este episódio não respondeu no player direto', 'err'); }
        });
        lista.append(linha);
      }
    } catch (err) {
      lista.innerHTML = '<div class="empty-inline">Não foi possível ler o feed (' + esc(err.message) + '). Alguns feeds bloqueiam leitura direta pelo navegador.</div>';
    }
  }
  $('#pod-procurar')?.addEventListener('click', () => procurarPodcast($('#pod-busca').value));
  $('#pod-busca')?.addEventListener('keydown', e => { if (e.key === 'Enter') procurarPodcast($('#pod-busca').value); });

  async function noticiasFaladas() {
    toast('Buscando manchetes…', 'ai');
    try {
      const feed = encodeURIComponent('https://g1.globo.com/rss/g1/');
      const r = await fetch('https://api.rss2json.com/v1/api.json?rss_url=' + feed);
      if (!r.ok) throw new Error('fonte respondeu ' + r.status);
      const d = await r.json();
      const titulos = (d.items || []).slice(0, 5).map(i => i.title);
      if (!titulos.length) throw new Error('sem notícias');
      falar('Principais notícias: ' + titulos.join('. ') + '.', true);
      registrar('notícias faladas · ' + titulos.length);
    } catch { toast('Não foi possível carregar as notícias agora', 'err'); }
  }
  $('#noticias-falar')?.addEventListener('click', noticiasFaladas);

  $('#btn-letra')?.addEventListener('click', async () => {
    const box = $('#letra-box'); box.hidden = false;
    box.textContent = 'Buscando letra…';
    try {
      const musica = $('#sp-title').textContent;
      const artista = ($('#sp-artist').textContent || '').split(',')[0].trim();
      if (!musica || musica === 'Nada tocando' || musica === '—' || !artista)
        throw new Error('nada tocando no Spotify');
      const r = await fetch('https://api.lyrics.ovh/v1/' + encodeURIComponent(artista) + '/' + encodeURIComponent(musica));
      if (!r.ok) throw new Error('letra não encontrada');
      const d = await r.json();
      box.textContent = d.lyrics || 'Letra não encontrada.';
    } catch (e) { box.textContent = 'Sem letra: ' + e.message; }
  });
  $('#yt-abrir')?.addEventListener('click', () => window.open('https://music.youtube.com/search?q=' + encodeURIComponent($('#pod-busca').value || ''), '_blank', 'noopener'));
  $('#btn-deezer')?.addEventListener('click', () => window.open('https://www.deezer.com/search/' + encodeURIComponent($('#pod-busca').value || ''), '_blank', 'noopener'));
  $('#btn-tidal')?.addEventListener('click', () => window.open('https://tidal.com/search?q=' + encodeURIComponent($('#pod-busca').value || ''), '_blank', 'noopener'));
  $('#btn-tv')?.addEventListener('click', () => window.open('https://www.youtube.com/results?search_query=' + encodeURIComponent('tv aberta ao vivo brasil'), '_blank', 'noopener'));
  $('#btn-onde-assistir')?.addEventListener('click', () => {
    const titulo = $('#pod-busca').value.trim();
    if (!titulo) { toast('Digite o filme ou série no campo de busca', 'err'); return; }
    window.open('https://www.justwatch.com/br/busca?q=' + encodeURIComponent(titulo), '_blank', 'noopener');
  });
  $('#btn-audiolivro')?.addEventListener('click', async () => {
    const termo = $('#pod-busca').value.trim() || 'machado de assis';
    await procurarPodcast(termo + ' audiolivro');
    window.open('https://librivox.org/search?search_form=advanced&q=' + encodeURIComponent(termo), '_blank', 'noopener');
  });

  /* Sons para dormir (WebAudio local) + EQ */
  let ctxSom = null, fonteSom = null;
  function pararSom() {
    if (fonteSom) { try { fonteSom.stop(); } catch {} fonteSom = null; }
    $$('[data-som]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  }
  $$('[data-som]').forEach(btn => {
    btn.addEventListener('click', () => {
      pararSom();
      ctxSom = ctxSom || new (window.AudioContext || window.webkitAudioContext)();
      const dur = 4, buffer = ctxSom.createBuffer(1, ctxSom.sampleRate * dur, ctxSom.sampleRate);
      const dados = buffer.getChannelData(0);
      let ultimo = 0;
      for (let i = 0; i < dados.length; i++) {
        const branco = Math.random() * 2 - 1;
        ultimo = (ultimo + 0.02 * branco) / 1.02;
        dados[i] = btn.dataset.som === 'mar' ? ultimo * 3.5 : branco * 0.25;
      }
      fonteSom = ctxSom.createBufferSource();
      fonteSom.buffer = buffer; fonteSom.loop = true;
      const filtro = ctxSom.createBiquadFilter();
      filtro.type = 'lowpass';
      filtro.frequency.value = btn.dataset.som === 'mar' ? 500 : 1400;
      const ganho = ctxSom.createGain(); ganho.gain.value = 0.45;
      fonteSom.connect(filtro).connect(ganho).connect(ctxSom.destination);
      fonteSom.start();
      btn.setAttribute('aria-pressed', 'true');
      toast(btn.dataset.som === 'mar' ? 'Som de mar ligado' : 'Som de chuva ligado', 'ok');
    });
  });
  $('#som-parar')?.addEventListener('click', () => { pararSom(); toast('Som ambiente parado'); });

  let eqCtx = null, eqGrave = null, eqAgudo = null;
  function ligarEqualizador() {
    if (eqCtx) return;
    eqCtx = new (window.AudioContext || window.webkitAudioContext)();
    eqGrave = eqCtx.createBiquadFilter(); eqGrave.type = 'lowshelf'; eqGrave.frequency.value = 200;
    eqAgudo = eqCtx.createBiquadFilter(); eqAgudo.type = 'highshelf'; eqAgudo.frequency.value = 4000;
    for (const id of ['#radio-player', '#pod-player']) {
      try {
        const fonte = eqCtx.createMediaElementSource($(id));
        fonte.connect(eqGrave).connect(eqAgudo).connect(eqCtx.destination);
      } catch {}
    }
  }
  $('#eq-grave')?.addEventListener('input', e => { ligarEqualizador(); eqGrave.gain.value = Number(e.target.value); });
  $('#eq-agudo')?.addEventListener('input', e => { ligarEqualizador(); eqAgudo.gain.value = Number(e.target.value); });
  $('#vol-geral')?.addEventListener('input', e => {
    const v = Number(e.target.value) / 100;
    if ($('#radio-player')) $('#radio-player').volume = v;
    if ($('#pod-player')) $('#pod-player').volume = v;
  });

  /* ---------- VOZ, ROTINAS, BRIEFING E ALARMES ---------- */
  async function briefingFalado() {
    const partes = [];
    const agora = new Date();
    partes.push((CFG.pessoa ? 'Olá, ' + CFG.pessoa + '. ' : '') + 'São ' + agora.getHours() + ' horas e ' + agora.getMinutes() + ' minutos.');
    if (!$('#weather').hidden)
      partes.push('Agora faz ' + $('#w-temp').textContent + ', ' + $('#w-desc').textContent + '.');
    const sensorAr = (window.__sensores || []).find(x => /co2|qualidade|pm2|umidade|temp/i.test(x.nome || ''));
    if (sensorAr && sensorAr.valor != null)
      partes.push(sensorAr.nome + ': ' + sensorAr.valor + (sensorAr.unidade || '') + '.');
    const pendentes = lembretes.filter(l => !l.feito);
    partes.push(pendentes.length
      ? 'Você tem ' + pendentes.length + ' lembrete' + (pendentes.length > 1 ? 's' : '') +
        ': ' + pendentes.map(l => l.texto + (l.hora ? ' às ' + l.hora.replace(':', ' e ') : '')).join('; ') + '.'
      : 'Nenhum lembrete pendente.');
    const texto = partes.join(' ');
    toast(texto, 'ai', { duration: 6000 });
    falar(texto, true);
  }
  $('#btn-briefing')?.addEventListener('click', briefingFalado);

  let timerSono = null;
  $('#btn-sono')?.addEventListener('click', () => {
    const min = Number($('#sono-min').value) || 30;
    clearTimeout(timerSono);
    toast('Timer de dormir ativado para ' + min + ' minutos', 'ok');
    timerSono = setTimeout(async () => {
      Radio.parar();
      if ($('#pod-player')) $('#pod-player').pause();
      if (Spotify.token) await Spotify.pausar().catch(() => {});
      const boaNoite = CENAS.find(c => semAcento(c.nome).includes('boa noite'));
      if (boaNoite) await boaNoite.fazer().catch(() => {});
      falar('Boa noite.', true);
    }, min * 60000);
  });

  $$('[data-modo]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const modo = btn.dataset.modo;
      const cena = CENAS.find(c => semAcento(c.nome).includes(modo));
      if (cena) await cena.fazer().catch(() => {});
      if (modo === 'festa') {
        const fav = RadioFav.get()[0];
        if (fav) await Radio.tocar(fav);
        else toast('Modo festa: toque uma rádio primeiro para memorizar sua estação favorita', 'err');
      } else if (modo === 'foco') {
        Radio.parar();
        if (Spotify.token) await Spotify.tocar().catch(() => {});
        toast('Modo foco ativado', 'ok');
      }
    });
  });

  /* Escuta contínua */
  let escutaContinua = false, recContinuo = null, janelaConversa = 0;
  $('#btn-escuta')?.addEventListener('click', () => {
    const btn = $('#btn-escuta');
    if (!Reconhecimento) { toast('Este navegador não oferece reconhecimento de voz', 'err'); return; }
    escutaContinua = !escutaContinua;
    btn.setAttribute('aria-pressed', String(escutaContinua));
    btn.textContent = escutaContinua ? 'Escuta contínua: ligada' : 'Escuta contínua: desligada';
    if (!escutaContinua) { if (recContinuo) recContinuo.stop(); return; }
    recContinuo = new Reconhecimento();
    recContinuo.lang = 'pt-BR'; recContinuo.continuous = true; recContinuo.interimResults = false;
    recContinuo.onresult = e => {
      const fala = e.results[e.results.length - 1][0].transcript.trim();
      const wake = (localStorage.getItem('hub_wake') || 'hub').toLowerCase();
      const padrao = new RegExp('^' + wake.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[,. ]+(.+)$', 'i');
      const m = fala.match(padrao);
      if (m) {
        janelaConversa = Date.now() + 10000;
        $('#ai-input').value = m[1]; executarComandoIA(m[1], true);
      } else if (Date.now() < janelaConversa) {
        janelaConversa = Date.now() + 10000;
        $('#ai-input').value = fala; executarComandoIA(fala, true);
      }
    };
    recContinuo.onend = () => { if (escutaContinua) { try { recContinuo.start(); } catch {} } };
    recContinuo.onerror = e => {
      if (e.error === 'not-allowed') {
        escutaContinua = false;
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = 'Escuta contínua: desligada';
        toast('Permita o microfone para usar a escuta contínua', 'err');
      }
    };
    try { recContinuo.start(); toast('Escuta contínua ativa. Diga "' + (localStorage.getItem('hub_wake') || 'Hub') + '" e o comando.', 'ok'); } catch {}
  });

  const wakeEl = $('#wake-word');
  if (wakeEl) {
    wakeEl.value = localStorage.getItem('hub_wake') || 'hub';
    wakeEl.addEventListener('change', () => {
      const w = wakeEl.value.trim().toLowerCase() || 'hub';
      localStorage.setItem('hub_wake', w);
      toast('Palavra de ativação definida para "' + w + '"', 'ok');
    });
  }

  function encherVozes() {
    const sel = $('#voz-select');
    if (!sel || !window.speechSynthesis) return;
    const vozes = speechSynthesis.getVoices().filter(v => v.lang.startsWith('pt'));
    sel.innerHTML = vozes.map(v => '<option>' + esc(v.name) + '</option>').join('') || '<option value="">Voz padrão do sistema</option>';
    sel.value = localStorage.getItem('hub_voz') || sel.value;
  }
  if ('speechSynthesis' in window) {
    encherVozes();
    speechSynthesis.onvoiceschanged = encherVozes;
  }
  $('#voz-select')?.addEventListener('change', e => {
    localStorage.setItem('hub_voz', e.target.value);
    const saud = CFG.pessoa ? 'Olá, ' + CFG.pessoa + '. Esta é a nova voz do hub.' : 'Esta é a nova voz do hub.';
    falar(saud, true);
  });

  const rateEl = $('#fala-rate');
  if (rateEl) {
    rateEl.value = String(Math.round((Number(localStorage.getItem('hub_fala_rate')) || 1) * 100));
    rateEl.addEventListener('change', () => {
      localStorage.setItem('hub_fala_rate', String(Number(rateEl.value) / 100));
      toast('Velocidade da fala atualizada', 'ok');
    });
  }
  $('#btn-ler-texto')?.addEventListener('click', () => {
    const texto = $('#texto-leitura').value.trim();
    if (texto) falar(texto, true); else toast('Cole ou digite um texto primeiro', 'err');
  });
  $('#btn-ditar-nota')?.addEventListener('click', () => {
    if (!Reconhecimento) { toast('Sem reconhecimento de voz neste navegador', 'err'); return; }
    const rec = new Reconhecimento(); rec.lang = 'pt-BR';
    toast('Pode ditar a nota…', 'ai');
    rec.onresult = async e => {
      const texto = e.results[0][0].transcript;
      const ok = await confirmDialog({
        title: 'Salvar nota ditada',
        message: 'Texto reconhecido: "' + texto + '". Salvar na ponte?',
        confirmLabel: 'Salvar nota'
      });
      if (ok) {
        try { await adicionarNota(texto, 'nota'); toast('Nota salva na ponte', 'ok'); }
        catch (err) { toast('Não foi possível salvar: ' + err.message, 'err'); }
      }
    };
    rec.start();
  });

  const briefingHoraEl = $('#briefing-hora');
  if (briefingHoraEl) {
    briefingHoraEl.value = localStorage.getItem('hub_briefing_hora') || '';
    briefingHoraEl.addEventListener('change', () => localStorage.setItem('hub_briefing_hora', briefingHoraEl.value));
  }
  let ultimoBriefingAuto = '';
  setInterval(() => {
    const hora = localStorage.getItem('hub_briefing_hora');
    if (!hora) return;
    const agora = new Date();
    const hhmm = String(agora.getHours()).padStart(2, '0') + ':' + String(agora.getMinutes()).padStart(2, '0');
    if (hhmm === hora && ultimoBriefingAuto !== agora.toDateString()) {
      ultimoBriefingAuto = agora.toDateString();
      briefingFalado();
    }
  }, 30000);

  /* Alarmes locais com validação de dias e limpeza após envio */
  const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  if ($('#alarme-dias')) {
    $('#alarme-dias').innerHTML = DIAS_SEMANA.map((d, i) =>
      '<label class="weekday-pill"><input type="checkbox" value="' + i + '" checked>' + d + '</label>').join('');
  }
  let alarmes = parseJSONSeguro(localStorage.getItem('hub_alarmes'), []);
  function desenharAlarmes() {
    const lista = $('#alarmes-lista');
    if (!lista) return;
    lista.innerHTML = alarmes.length ? '' : '<li class="empty-inline">Nenhum alarme cadastrado.</li>';
    alarmes.forEach((a, i) => {
      const li = document.createElement('li');
      li.className = 'op-item';
      li.innerHTML =
        '<div class="op-item-body">' +
          '<span class="op-item-title mono tabular">' + esc(a.hora) + ' · ' + esc(a.nome) + '</span>' +
          '<span class="op-item-meta">' + a.dias.map(d => DIAS_SEMANA[d]).join(', ') + '</span>' +
        '</div>' +
        '<button type="button" class="tool-btn del" aria-label="Remover alarme ' + esc(a.nome) + '">' + Icons.svg('trash', 'ico-sm') + '</button>';
      li.querySelector('.del').addEventListener('click', () => {
        const rem = alarmes.splice(i, 1)[0];
        localStorage.setItem('hub_alarmes', JSON.stringify(alarmes));
        desenharAlarmes();
        toast('Alarme removido', 'ok', {
          onUndo: () => { alarmes.splice(i, 0, rem); localStorage.setItem('hub_alarmes', JSON.stringify(alarmes)); desenharAlarmes(); }
        });
      });
      lista.append(li);
    });
  }
  $('#btn-alarme')?.addEventListener('click', () => {
    const hora = $('#alarme-hora').value;
    if (!hora) { toast('Escolha a hora do alarme', 'err'); $('#alarme-hora').focus(); return; }
    const dias = $$('#alarme-dias input:checked').map(c => Number(c.value));
    if (!dias.length) { toast('Selecione pelo menos um dia da semana para o alarme', 'err'); return; }
    const nome = $('#alarme-nome').value.trim() || 'Alarme';
    alarmes.push({ hora, nome, dias });
    localStorage.setItem('hub_alarmes', JSON.stringify(alarmes));
    $('#alarme-hora').value = '';
    $('#alarme-nome').value = '';
    desenharAlarmes();
    toast('Alarme "' + nome + '" agendado para ' + hora, 'ok');
  });
  desenharAlarmes();

  let ultimoAlarme = '';
  setInterval(() => {
    const agora = new Date();
    const hhmm = String(agora.getHours()).padStart(2, '0') + ':' + String(agora.getMinutes()).padStart(2, '0');
    for (const a of alarmes) {
      const chave = agora.toDateString() + a.hora + a.nome;
      if (a.hora === hhmm && a.dias.includes(agora.getDay()) && ultimoAlarme !== chave) {
        ultimoAlarme = chave;
        falar('Alarme: ' + a.nome + '. São ' + hhmm.replace(':', ' e ') + '.', true);
        toast('Alarme: ' + a.nome, 'ai');
        tocarAlarme();
      }
    }
  }, 20000);

  async function traduzirFalado(texto, destino) {
    try {
      const u = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(texto) +
        '&langpair=' + (destino === 'en' ? 'pt|en' : 'pt|es');
      const r = await fetch(u); if (!r.ok) throw new Error('tradutor ' + r.status);
      const d = await r.json();
      const traducao = d.responseData && d.responseData.translatedText;
      if (!traducao) throw new Error('sem tradução');
      toast('Tradução: ' + traducao, 'ai');
      falar(traducao, true);
    } catch { toast('Não foi possível traduzir agora', 'err'); }
  }

  /* ---------- ENERGIA (contrato /api/energia 100% corrigido + barras semânticas) ---------- */
  function numeroOuNull(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (v && typeof v === 'object') {
      for (const c of ['medidaKwh', 'kwh', 'kwhTotal', 'total', 'valor'])
        if (typeof v[c] === 'number' && Number.isFinite(v[c])) return v[c];
    }
    return null;
  }

  async function atualizarEnergiaUI() {
    const selo = $('#energy-status');
    if (!CFG.bridge) {
      if (selo) { selo.textContent = 'sem ponte'; selo.className = 'status-pill'; }
      if ($('#energy-medida')) $('#energy-medida').textContent = '—';
      if ($('#energy-estimada')) $('#energy-estimada').textContent = '—';
      if ($('#energy-cost')) $('#energy-cost').textContent = '—';
      ultimoResumoEnergia = null;
      renderEnergyBars($('#energy-bars'), [], { emptyText: 'Conecte a ponte local para ler medidores reais (Shelly, Kasa, Tuya ou Home Assistant).' });
      atualizarTelemetriaTopo();
      return;
    }
    try {
      const d = await ponteFetch('/api/energia');
      const src = (d && d.energia && typeof d.energia === 'object') ? d.energia : d;
      const medidaKwh = numeroOuNull(src && (src.medida ?? src.kwhMedido));
      const estimadaKwh = numeroOuNull(src && (src.estimadaDeclarada ?? src.estimada ?? src.kwhEstimado));
      const custo =
        (src && src.medida && typeof src.medida.custoReais === 'number' ? src.medida.custoReais : null) ??
        (src && typeof src.custoReais === 'number' ? src.custoReais : null) ??
        (src && src.estimadaDeclarada && typeof src.estimadaDeclarada.custoReais === 'number' ? src.estimadaDeclarada.custoReais : null);

      ultimoResumoEnergia = {
        medidaKwh: (medidaKwh !== null && medidaKwh > 0) ? medidaKwh : (medidaKwh === 0 ? 0 : null),
        estimadaKwh: (estimadaKwh !== null && estimadaKwh > 0) ? estimadaKwh : null,
        custo
      };

      const porDisp = (src && src.dispositivos && typeof src.dispositivos === 'object') ? src.dispositivos : {};
      const barras = [];
      for (const [nome, info] of Object.entries(porDisp)) {
        const mKwh = info && typeof info.medidaKwh === 'number' ? info.medidaKwh : 0;
        const eKwh = info && typeof info.estimadaDeclaradaKwh === 'number' ? info.estimadaDeclaradaKwh : 0;
        const pot = info && Number.isFinite(info.potenciaW) ? info.potenciaW + ' W' : '';
        if (mKwh > 0) {
          barras.push({ label: nome, value: mKwh, formatted: mKwh.toFixed(3) + ' kWh', extra: pot || 'medido', estimated: false });
        } else if (eKwh > 0) {
          barras.push({ label: nome, value: eKwh, formatted: eKwh.toFixed(3) + ' kWh', extra: 'estimativa declarada', estimated: true });
        }
      }
      barras.sort((a, b) => b.value - a.value);
      renderEnergyBars($('#energy-bars'), barras, {
        emptyText: 'Sem leitura de consumo hoje. Dispositivos sem medidor não geram números inventados.'
      });

      const temMedidaReal = medidaKwh !== null && (medidaKwh > 0 || Object.values(porDisp).some(x => x && x.ultimaLeituraKwh !== null));
      $('#energy-medida').textContent = temMedidaReal ? medidaKwh.toFixed(3) + ' kWh' : 'sem medição';
      $('#energy-estimada').textContent = estimadaKwh !== null && estimadaKwh > 0
        ? estimadaKwh.toFixed(3) + ' kWh (estimativa)'
        : '—';
      $('#energy-cost').textContent = custo !== null ? 'R$ ' + custo.toFixed(2).replace('.', ',') : '—';

      if (selo) {
        if (temMedidaReal) { selo.textContent = 'medindo'; selo.className = 'status-pill is-live'; }
        else if (estimadaKwh > 0) { selo.textContent = 'estimativa declarada'; selo.className = 'status-pill is-info'; }
        else { selo.textContent = 'sem leitura'; selo.className = 'status-pill'; }
      }

      /* Barra de meta mensal quando há custo + meta */
      const metaVal = Number(localStorage.getItem('hub_meta_luz'));
      const metaBox = $('#energy-budget-status');
      if (metaBox) {
        if (metaVal > 0 && custo !== null) {
          const pct = Math.round((custo / metaVal) * 100);
          metaBox.hidden = false;
          renderEnergyBars(metaBox, [{
            label: 'Progresso frente à meta mensal (R$ ' + metaVal.toFixed(2).replace('.', ',') + ')',
            value: Math.min(custo, metaVal),
            formatted: pct + '%',
            over: custo > metaVal
          }]);
        } else {
          metaBox.hidden = true;
        }
      }
      atualizarTelemetriaTopo();
    } catch {
      if (selo) { selo.textContent = 'indisponível'; selo.className = 'status-pill is-err'; }
    }
  }

  if ($('#meta-luz')) {
    $('#meta-luz').value = localStorage.getItem('hub_meta_luz') || '';
    $('#meta-luz').addEventListener('change', e => {
      localStorage.setItem('hub_meta_luz', e.target.value);
      atualizarEnergiaUI();
    });
  }

  $('#btn-conta-luz')?.addEventListener('click', async () => {
    const box = $('#casa-info');
    try {
      const d = await ponteFetch('/api/energia');
      const src = (d && d.energia && typeof d.energia === 'object') ? d.energia : d;
      const dias = Array.isArray(src.historicoDias) ? src.historicoDias : [];
      const totalKwh = dias.reduce((a, x) => a + (Number(x.medidaKwh) || 0), 0) || (src.medida ? Number(src.medida.kwh) || 0 : 0);
      const tarifa = src.tarifaKwh;
      const ranking = Object.entries(src.dispositivos || {})
        .sort((a, b) => (b[1].medidaKwh || 0) - (a[1].medidaKwh || 0))
        .filter(([, v]) => (v.medidaKwh || 0) > 0)
        .map(([nome, v]) => nome + ': ' + (v.medidaKwh || 0).toFixed(3) + ' kWh').join('\n');
      let texto = (dias.length
        ? 'Energia medida nos últimos ' + dias.length + ' dias: '
        : 'Energia medida hoje: ') + totalKwh.toFixed(2) + ' kWh.';
      if (tarifa) {
        const custo = totalKwh * tarifa;
        texto += ' Custo: R$ ' + custo.toFixed(2).replace('.', ',') + '.';
        const meta = Number(localStorage.getItem('hub_meta_luz'));
        if (meta && custo > meta) texto += ' Atenção: acima da meta de R$ ' + meta + '.';
      } else {
        texto += ' Defina a tarifa kWh na ponte para calcular o custo.';
      }
      box.textContent = texto + (ranking ? '\nRanking de hoje:\n' + ranking : '');
      box.hidden = false;
    } catch (e) {
      box.textContent = 'Energia indisponível: ' + e.message;
      box.hidden = false;
    }
  });

  $('#btn-desligar-tudo')?.addEventListener('click', async () => {
    const excecoes = ($('#excecoes-desligar').value || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
    const alvos = CFG.devices.filter(d => !excecoes.some(ex => d.nome.toLowerCase().includes(ex)));
    if (!alvos.length) { toast('Nenhum dispositivo selecionado para desligar', 'err'); return; }
    const ok = await confirmDialog({
      title: 'Desligar dispositivos da casa',
      message: 'Desligar ' + alvos.length + ' dispositivo(s)? Exceções preservadas: ' + (excecoes.join(', ') || 'nenhuma') + '.',
      confirmLabel: 'Desligar ' + alvos.length + ' dispositivo(s)',
      danger: true
    });
    if (!ok) return;
    const idxs = alvos.map(d => CFG.devices.indexOf(d));
    relatarCena('Desligar tudo', [await comandarVarios(idxs, false)]);
  });

  /* Câmera, Irrigação e Ar-condicionado */
  if ($('#camera-url')) $('#camera-url').value = localStorage.getItem('hub_camera_url') || '';
  function carregarCamera() {
    const url = ($('#camera-url').value || '').trim();
    if (!url) { toast('Informe a URL do snapshot da câmera', 'err'); return; }
    localStorage.setItem('hub_camera_url', url);
    const wrap = $('#camera-preview-wrap');
    wrap.innerHTML = '';
    const img = document.createElement('img');
    img.alt = 'Snapshot atual da câmera residencial';
    img.src = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
    img.onerror = () => { wrap.hidden = true; toast('A câmera não respondeu nessa URL', 'err'); };
    const bar = document.createElement('div');
    bar.className = 'inline-row';
    const bRef = document.createElement('button');
    bRef.type = 'button'; bRef.className = 'btn compact'; bRef.textContent = 'Atualizar imagem';
    bRef.addEventListener('click', carregarCamera);
    const bClose = document.createElement('button');
    bClose.type = 'button'; bClose.className = 'btn compact ghost'; bClose.textContent = 'Fechar';
    bClose.addEventListener('click', () => { wrap.hidden = true; wrap.innerHTML = ''; });
    bar.append(bRef, bClose);
    wrap.append(img, bar);
    wrap.hidden = false;
  }
  $('#btn-camera')?.addEventListener('click', carregarCamera);

  $('#btn-irrigacao')?.addEventListener('click', async () => {
    const ll = latLonValidos();
    if (ll) {
      try {
        const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + ll.lat + '&longitude=' + ll.lon + '&daily=precipitation_probability_max&timezone=auto&forecast_days=1');
        const d = await r.json();
        const chance = (d.daily && d.daily.precipitation_probability_max && d.daily.precipitation_probability_max[0]) || 0;
        if (chance >= 60) {
          toast('Irrigação pausada: ' + chance + '% de chance de chuva hoje.', 'ok');
          return;
        }
      } catch {}
    }
    await executarComandoIA('ligar irrigação');
  });

  $('#btn-manutencao-ar')?.addEventListener('click', () => {
    const horas = Number(localStorage.getItem('hub_ar_horas')) || 0;
    const limite = 500;
    const msg = horas >= limite
      ? 'Hora de limpar o filtro do ar-condicionado (' + horas.toFixed(1) + 'h registradas).'
      : 'Filtro do ar em dia: ' + horas.toFixed(1) + 'h de ' + limite + 'h até a próxima limpeza.';
    toast(msg, horas >= limite ? 'err' : 'ok');
  });
  setInterval(() => {
    const ar = CFG.devices.find(d => /ar.condicionado|ar split/i.test(d.nome));
    if (ar && estadoDe(ar.nome).ligado === true) {
      const horas = (Number(localStorage.getItem('hub_ar_horas')) || 0) + 1 / 60;
      localStorage.setItem('hub_ar_horas', horas.toFixed(2));
    }
  }, 60000);

  async function previsaoFalada() {
    const ll = latLonValidos();
    if (!ll) { toast('Configure latitude e longitude em Configurações para consultar a previsão', 'err'); return; }
    try {
      const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + ll.lat + '&longitude=' + ll.lon +
        '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3';
      const r = await fetch(u); if (!r.ok) throw new Error('previsão ' + r.status);
      const d = await r.json();
      const nomes = ['Hoje', 'Amanhã', 'Depois de amanhã'];
      const partes = nomes.map((nome, i) =>
        nome + ': ' + Math.round(d.daily.temperature_2m_min[i]) + '° a ' + Math.round(d.daily.temperature_2m_max[i]) +
        '°C, chuva ' + (d.daily.precipitation_probability_max[i] ?? 0) + '%');
      const txt = partes.join(' · ');
      toast(txt, 'ai', { duration: 6500 });
      falar(txt, true);
    } catch { toast('Não foi possível consultar a previsão do tempo', 'err'); }
  }
  $('#btn-previsao')?.addEventListener('click', previsaoFalada);

  /* ---------- PRESENÇA (contrato /api/presenca 100% corrigido!) ---------- */
  let presencaUsuario = null;
  function nomePessoaPresenca() {
    return CFG.pessoa || CFG.nome || 'Morador';
  }

  async function carregarPresenca() {
    const selo = $('#presenca-status'), lista = $('#presenca-list'), btn = $('#btn-presenca');
    if (!selo || !lista || !btn) return;
    if (!CFG.bridge) {
      selo.textContent = 'sem ponte'; selo.className = 'status-pill';
      lista.innerHTML = '<div class="empty-inline">Configure a ponte local para sincronizar presença.</div>';
      btn.disabled = true; presencaUsuario = null; return;
    }
    try {
      const d = await ponteFetch('/api/presenca');
      const mapa = (d && d.presenca && typeof d.presenca === 'object' && !Array.isArray(d.presenca)) ? d.presenca : {};
      const entradas = Object.entries(mapa);
      const eu = nomePessoaPresenca();
      const meuReg = mapa[eu];
      presencaUsuario = meuReg && typeof meuReg.emCasa === 'boolean' ? meuReg.emCasa : null;
      const alguemEmCasa = entradas.some(([, info]) => info && info.emCasa === true);

      if (entradas.length) {
        lista.innerHTML = '<div class="kv-list">' + entradas.map(([pessoa, info]) =>
          '<div class="kv-row"><span>' + esc(pessoa) + '</span><strong>' +
          (info && info.emCasa === true ? 'Em casa' : info && info.emCasa === false ? 'Ausente' : 'Desconhecido') +
          '</strong></div>').join('') + '</div>';
      } else {
        lista.innerHTML = '<div class="empty-inline">Nenhum registro de presença ainda. Use os botões abaixo para marcar sua chegada ou saída.</div>';
      }
      selo.textContent = !entradas.length ? 'desconhecida' : alguemEmCasa ? 'em casa' : 'ausente';
      selo.className = 'status-pill' + (alguemEmCasa ? ' is-live' : '');
      btn.disabled = false;
      btn.textContent = presencaUsuario === true ? 'Marcar saída (' + eu + ')' : 'Marcar chegada (' + eu + ')';
    } catch (e) {
      selo.textContent = 'indisponível'; selo.className = 'status-pill is-err';
      lista.innerHTML = '<div class="empty-inline">Presença indisponível: ' + esc(e.message) + '</div>';
      btn.disabled = true;
    }
  }

  async function marcarPresenca(emCasa, silencioso = false) {
    const pessoa = nomePessoaPresenca();
    const d = await ponteFetch('/api/presenca', { method: 'POST', body: { pessoa, emCasa: !!emCasa } });
    await carregarPresenca();
    if (!silencioso) toast(pessoa + ': marcado como ' + (emCasa ? 'em casa' : 'ausente'), 'ok');
    return d;
  }
  $('#btn-presenca')?.addEventListener('click', () => {
    marcarPresenca(presencaUsuario !== true).catch(e => toast('Presença não atualizada: ' + e.message, 'err'));
  });
  $('#btn-cheguei')?.addEventListener('click', () => {
    marcarPresenca(true).catch(e => toast('Presença: ' + e.message, 'err'));
  });
  $('#btn-sai')?.addEventListener('click', () => {
    marcarPresenca(false).catch(e => toast('Presença: ' + e.message, 'err'));
  });

  /* ---------- NOTAS, COMPRAS, VIDA & ORGANIZAÇÃO ---------- */
  async function carregarNotas() {
    const lista = $('#notas-lista');
    if (!lista) return;
    if (!CFG.bridge) {
      lista.innerHTML = '<li class="empty-inline">Configure a ponte para sincronizar notas e compras entre aparelhos.</li>';
      return;
    }
    try {
      const d = await ponteFetch('/api/notas');
      const itens = Array.isArray(d && d.notas) ? d.notas : [];
      lista.innerHTML = '';
      if (!itens.length) {
        lista.innerHTML = '<li class="empty-inline">Lista vazia. Adicione itens abaixo ou por voz.</li>';
        return;
      }
      for (const n of itens) {
        const li = document.createElement('li');
        li.className = 'op-item';
        li.innerHTML =
          '<input type="checkbox" ' + (n.feito ? 'checked' : '') + ' aria-label="Marcar ' + esc(n.texto) + '">' +
          '<div class="op-item-body">' +
            '<span class="op-item-title' + (n.feito ? ' is-done' : '') + '">' + esc(n.texto) + '</span>' +
            '<span class="op-item-meta">' + (n.tipo === 'compra' ? 'Lista de compras' : 'Nota') + ' · sincronizado na ponte</span>' +
          '</div>' +
          '<button type="button" class="tool-btn del" aria-label="Remover ' + esc(n.texto) + '">' + Icons.svg('trash', 'ico-sm') + '</button>';
        li.querySelector('input').addEventListener('change', async () => {
          try {
            await ponteFetch('/api/notas', { method: 'DELETE', body: { alternar: n.id } });
            await carregarNotas();
          } catch (err) {
            toast('Não foi possível atualizar item: ' + err.message, 'err');
            await carregarNotas();
          }
        });
        li.querySelector('.del').addEventListener('click', async () => {
          try {
            await ponteFetch('/api/notas', { method: 'DELETE', body: { id: n.id } });
            await carregarNotas();
            toast('Item removido', 'ok', {
              onUndo: async () => {
                await adicionarNota(n.texto, n.tipo).catch(() => {});
              }
            });
          } catch (err) {
            toast('Não foi possível remover: ' + err.message, 'err');
          }
        });
        lista.append(li);
      }
    } catch (e) {
      lista.innerHTML = '<li class="empty-inline">Notas indisponíveis: ' + esc(e.message) + '</li>';
    }
  }

  async function adicionarNota(texto, tipo) {
    const d = await ponteFetch('/api/notas', { method: 'POST', body: { texto, tipo } });
    await carregarNotas();
    return d.nota;
  }

  $('#add-nota')?.addEventListener('click', async () => {
    const inp = $('#nova-nota');
    const texto = inp.value.trim();
    if (!texto) { inp.focus(); return; }
    try { await adicionarNota(texto, $('#nova-nota-tipo').value); inp.value = ''; toast('Salvo na ponte', 'ok'); }
    catch (e) { toast('Nota: ' + e.message, 'err'); }
  });
  $('#nova-nota')?.addEventListener('keydown', e => { if (e.key === 'Enter') $('#add-nota').click(); });

  /* Agenda iCal */
  if ($('#agenda-ics')) $('#agenda-ics').value = localStorage.getItem('hub_agenda_ics') || '';
  $('#btn-agenda')?.addEventListener('click', async () => {
    const url = ($('#agenda-ics').value || '').trim();
    if (!url) { toast('Cole a URL iCal secreta do Google Agenda', 'err'); return; }
    localStorage.setItem('hub_agenda_ics', url);
    const out = $('#vida-info');
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('agenda respondeu ' + r.status);
      const texto = await r.text();
      const hoje = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const eventos = [];
      for (const bloco of texto.split('BEGIN:VEVENT').slice(1)) {
        const inicio = (bloco.match(/DTSTART[^:]*:(\d{8}T?\d{0,6})/) || [])[1] || '';
        const titulo = (bloco.match(/SUMMARY:(.+)/) || [])[1] || 'Evento';
        if (inicio.startsWith(hoje)) eventos.push(titulo.trim());
      }
      const fala = eventos.length ? 'Hoje na agenda: ' + eventos.join('; ') + '.' : 'Nenhum evento hoje na agenda.';
      out.textContent = fala; out.hidden = false;
    } catch (e) {
      out.textContent = 'Agenda indisponível: ' + e.message + ' (alguns servidores bloqueiam leitura direta pelo navegador).';
      out.hidden = false;
    }
  });

  /* Remédios (com lista visível, marcar tomado e excluir!) */
  let remedios = parseJSONSeguro(localStorage.getItem('hub_remedios'), []);
  if (!Array.isArray(remedios)) remedios = [];
  function desenharRemedios() {
    const lista = $('#remedios-lista');
    if (!lista) return;
    lista.innerHTML = remedios.length ? '' : '<li class="empty-inline">Nenhum remédio cadastrado.</li>';
    const hoje = new Date().toDateString();
    remedios.forEach((r, i) => {
      const tomado = r.tomadoEm === hoje;
      const li = document.createElement('li');
      li.className = 'op-item';
      li.innerHTML =
        '<div class="op-item-body">' +
          '<span class="op-item-title' + (tomado ? ' is-done' : '') + '">' + esc(r.nome) + '</span>' +
          '<span class="op-item-meta mono tabular">' + esc(r.hora) + (tomado ? ' · tomado hoje' : ' · pendente') + '</span>' +
        '</div>' +
        '<button type="button" class="btn compact toggle-med">' + (tomado ? 'Desmarcar' : 'Já tomei') + '</button>' +
        '<button type="button" class="tool-btn del" aria-label="Remover remédio ' + esc(r.nome) + '">' + Icons.svg('trash', 'ico-sm') + '</button>';
      li.querySelector('.toggle-med').addEventListener('click', () => {
        r.tomadoEm = tomado ? '' : hoje;
        localStorage.setItem('hub_remedios', JSON.stringify(remedios));
        desenharRemedios();
      });
      li.querySelector('.del').addEventListener('click', () => {
        const rem = remedios.splice(i, 1)[0];
        localStorage.setItem('hub_remedios', JSON.stringify(remedios));
        desenharRemedios();
        toast('Remédio removido', 'ok', {
          onUndo: () => { remedios.splice(i, 0, rem); localStorage.setItem('hub_remedios', JSON.stringify(remedios)); desenharRemedios(); }
        });
      });
      lista.append(li);
    });
  }
  $('#btn-remedio')?.addEventListener('click', () => {
    const nome = $('#remedio-nome').value.trim(), hora = $('#remedio-hora').value;
    if (!nome || !hora) { toast('Informe o nome e o horário do remédio', 'err'); return; }
    remedios.push({ nome, hora, tomadoEm: '' });
    localStorage.setItem('hub_remedios', JSON.stringify(remedios));
    $('#remedio-nome').value = ''; $('#remedio-hora').value = '';
    desenharRemedios();
    toast('Remédio "' + nome + '" agendado para ' + hora, 'ok');
  });
  desenharRemedios();
  setInterval(() => {
    const agora = new Date();
    const hhmm = String(agora.getHours()).padStart(2, '0') + ':' + String(agora.getMinutes()).padStart(2, '0');
    for (const r of remedios)
      if (r.hora === hhmm && r.tomadoEm !== agora.toDateString()) {
        falar('Hora do remédio: ' + r.nome + '.', true);
        toast('Hora do remédio: ' + r.nome, 'ai');
      }
  }, 30000);

  /* Aniversários (formulário inline + lista visível) */
  let aniversarios = parseJSONSeguro(localStorage.getItem('hub_aniversarios'), []);
  if (!Array.isArray(aniversarios)) aniversarios = [];
  function desenharAniversarios() {
    const lista = $('#aniversarios-lista');
    if (!lista) return;
    if (!aniversarios.length) {
      lista.innerHTML = '<li class="empty-inline">Nenhum aniversário cadastrado.</li>';
      return;
    }
    const hoje = new Date();
    const ordenados = aniversarios.map((a, idx) => {
      const [d, m] = String(a.data || '').split('/').map(Number);
      let quando = new Date(hoje.getFullYear(), (m || 1) - 1, d || 1);
      if (quando < new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) quando.setFullYear(hoje.getFullYear() + 1);
      const dias = Math.ceil((quando - hoje) / 86400000);
      return { ...a, idx, dias };
    }).sort((a, b) => a.dias - b.dias);

    lista.innerHTML = '';
    for (const a of ordenados) {
      const li = document.createElement('li');
      li.className = 'op-item';
      li.innerHTML =
        '<div class="op-item-body">' +
          '<span class="op-item-title">' + esc(a.nome) + '</span>' +
          '<span class="op-item-meta mono tabular">' + esc(a.data) + ' · ' + (a.dias === 0 ? 'hoje' : 'em ' + a.dias + ' dia(s)') + '</span>' +
        '</div>' +
        '<button type="button" class="tool-btn del" aria-label="Remover aniversário de ' + esc(a.nome) + '">' + Icons.svg('trash', 'ico-sm') + '</button>';
      li.querySelector('.del').addEventListener('click', () => {
        aniversarios.splice(a.idx, 1);
        localStorage.setItem('hub_aniversarios', JSON.stringify(aniversarios));
        desenharAniversarios();
      });
      lista.append(li);
    }
  }
  $('#btn-aniversarios')?.addEventListener('click', () => {
    const nome = $('#aniv-nome').value.trim();
    const data = $('#aniv-data').value.trim();
    if (!nome || !/^\d{1,2}\/\d{1,2}$/.test(data)) {
      toast('Informe nome e data no formato DD/MM', 'err'); return;
    }
    aniversarios.push({ nome, data });
    localStorage.setItem('hub_aniversarios', JSON.stringify(aniversarios));
    $('#aniv-nome').value = ''; $('#aniv-data').value = '';
    desenharAniversarios();
    toast('Aniversário de ' + nome + ' salvo', 'ok');
  });
  desenharAniversarios();

  /* Treino guiado (com estado visual + botão Parar + proteção contra clique duplo) */
  let treinoCancelado = false, treinoRodando = false;
  function pararTreino() {
    treinoCancelado = true;
    treinoRodando = false;
    if (window.speechSynthesis) speechSynthesis.cancel();
    if ($('#workout-active')) $('#workout-active').hidden = true;
    if ($('#btn-treino')) $('#btn-treino').disabled = false;
  }
  $('#btn-treino-parar')?.addEventListener('click', () => { pararTreino(); toast('Treino interrompido'); });
  $('#btn-treino')?.addEventListener('click', async () => {
    if (treinoRodando) return;
    treinoRodando = true;
    treinoCancelado = false;
    $('#btn-treino').disabled = true;
    const box = $('#workout-active');
    const lbl = $('#workout-status');
    box.hidden = false;
    const exercicios = ['Agachamento', 'Flexão', 'Prancha', 'Afundo'];
    const esperar = ms => new Promise(res => {
      const fim = Date.now() + ms;
      const tick = () => {
        if (treinoCancelado || Date.now() >= fim) return res();
        setTimeout(tick, 250);
      };
      tick();
    });
    falar('Treino guiado: 4 exercícios, 40 segundos cada, 20 de descanso.', true);
    for (let i = 0; i < exercicios.length; i++) {
      if (treinoCancelado) break;
      lbl.textContent = 'Exercício ' + (i + 1) + '/4: ' + exercicios[i] + ' (40s)';
      falar('Comece: ' + exercicios[i] + '.', true);
      await esperar(40000);
      if (treinoCancelado) break;
      lbl.textContent = 'Descanso após ' + exercicios[i] + ' (20s)';
      falar('Descanso de 20 segundos.', true);
      await esperar(20000);
    }
    if (!treinoCancelado) {
      falar('Treino concluído. Bom trabalho!', true);
      toast('Treino guiado concluído', 'ok');
    }
    pararTreino();
  });

  /* Diário falado e Receita passo a passo */
  $('#btn-diario')?.addEventListener('click', () => {
    if (!Reconhecimento) { toast('Sem reconhecimento de voz neste navegador', 'err'); return; }
    const rec = new Reconhecimento(); rec.lang = 'pt-BR';
    toast('Fale sobre o seu dia…', 'ai');
    rec.onresult = async e => {
      const texto = new Date().toLocaleDateString('pt-BR') + ' · ' + e.results[0][0].transcript;
      try { await adicionarNota(texto, 'nota'); toast('Diário salvo na ponte', 'ok'); }
      catch (err) { toast('Não foi possível salvar: ' + err.message, 'err'); }
    };
    rec.start();
  });

  let passoReceita = 0;
  $('#btn-receita')?.addEventListener('click', () => {
    const passos = ($('#receita-passos').value || '').split('\n').map(x => x.trim()).filter(Boolean);
    if (!passos.length) { toast('Cole a receita com um passo por linha', 'err'); return; }
    if (passoReceita >= passos.length) {
      passoReceita = 0;
      toast('Receita concluída!', 'ok');
      falar('Receita concluída.', true);
      return;
    }
    const msg = 'Passo ' + (passoReceita + 1) + ' de ' + passos.length + ': ' + passos[passoReceita];
    $('#vida-info').textContent = msg;
    $('#vida-info').hidden = false;
    falar(msg, true);
    passoReceita++;
  });

  /* Cofre de arquivos (com listagem real e feedback visual) */
  async function carregarCofre() {
    const lista = $('#cofre-lista');
    if (!lista || !CFG.bridge) return;
    try {
      const d = await ponteFetch('/api/cofre');
      const arqs = Array.isArray(d && d.arquivos) ? d.arquivos : [];
      lista.innerHTML = arqs.length
        ? arqs.map(a => '<div class="kv-row"><span>' + esc(a.nome) + '</span><strong>' + Math.max(1, Math.round(a.bytes / 1024)) + ' KB</strong></div>').join('')
        : '<div class="empty-inline">Nenhum arquivo guardado no cofre.</div>';
    } catch {
      lista.innerHTML = '<div class="empty-inline">Cofre disponível apenas com a ponte conectada.</div>';
    }
  }
  $('#btn-cofre')?.addEventListener('click', async () => {
    const arquivo = $('#cofre-arquivo').files[0];
    if (!arquivo) { toast('Escolha um arquivo para guardar', 'err'); return; }
    const buffer = await arquivo.arrayBuffer();
    let binario = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.length; i += 8192)
      binario += String.fromCharCode(...bytes.subarray(i, i + 8192));
    try {
      await ponteFetch('/api/cofre', { method: 'POST', body: { nome: arquivo.name, conteudoBase64: btoa(binario) } });
      $('#cofre-arquivo').value = '';
      toast('"' + arquivo.name + '" guardado no cofre do hub', 'ok');
      carregarCofre();
    } catch (e) { toast('Cofre: ' + e.message, 'err'); }
  });

  /* QR local (zero vazamento externo!) + Modo Visita corrigido com PIN modal e persistência */
  $('#btn-qr-visita')?.addEventListener('click', () => {
    const box = $('#qr-visita-wrap');
    const url = location.href;
    const svg = renderQrSvg(url, 180);
    box.innerHTML = '';
    if (svg) {
      const frame = document.createElement('div');
      frame.className = 'qr-frame';
      frame.innerHTML = svg;
      box.append(frame);
    } else {
      const fallback = document.createElement('p');
      fallback.className = 'hint';
      fallback.textContent = 'Endereço longo para QR compacto: ' + url;
      box.append(fallback);
    }
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button'; closeBtn.className = 'btn compact ghost'; closeBtn.textContent = 'Ocultar QR';
    closeBtn.addEventListener('click', () => { box.hidden = true; box.innerHTML = ''; });
    box.append(closeBtn);
    box.hidden = false;
    toast('QR gerado localmente (sem serviços externos)', 'ok');
  });

  function aplicarEstadoModoVisita() {
    const ativo = !!sessionStorage.getItem('hub_visita_pin');
    document.body.classList.toggle('modo-visita', ativo);
    const banner = $('#banner-visita');
    if (banner) banner.hidden = !ativo;
    const btn = $('#btn-modo-visita');
    if (btn) {
      btn.setAttribute('aria-pressed', String(ativo));
      btn.textContent = ativo ? 'Sair do modo visita' : 'Ativar modo visita';
    }
    if (ativo && ['automations', 'system'].includes(viewAtiva)) ativarView('overview');
  }

  async function alternarModoVisita() {
    const pinSalvo = sessionStorage.getItem('hub_visita_pin');
    if (pinSalvo) {
      const tentativa = await promptDialog({
        title: 'Sair do modo visita',
        message: 'Informe o PIN de 4 ou mais dígitos definido ao ativar o modo visita.',
        label: 'PIN de saída',
        inputType: 'password',
        inputMode: 'numeric',
        placeholder: 'Digite o PIN',
        confirmLabel: 'Desbloquear painel',
        validate: v => v !== pinSalvo ? 'PIN incorreto. Tente novamente.' : ''
      });
      if (tentativa === pinSalvo) {
        sessionStorage.removeItem('hub_visita_pin');
        aplicarEstadoModoVisita();
        toast('Modo visita desativado', 'ok');
      }
      return;
    }
    const novoPin = await promptDialog({
      title: 'Ativar modo visita',
      message: 'Oculta configurações, automações, backup, cofre e sistema. Defina um PIN para desbloquear depois.',
      label: 'PIN (mínimo 4 dígitos)',
      inputType: 'password',
      inputMode: 'numeric',
      placeholder: 'Ex.: 2468',
      confirmLabel: 'Ativar modo visita',
      validate: v => v.length < 4 ? 'Informe pelo menos 4 caracteres para o PIN.' : ''
    });
    if (novoPin) {
      sessionStorage.setItem('hub_visita_pin', novoPin);
      aplicarEstadoModoVisita();
      toast('Modo visita ativado: apenas controles permitidos visíveis', 'ok');
    }
  }
  $('#btn-modo-visita')?.addEventListener('click', alternarModoVisita);
  $('#btn-sair-visita-banner')?.addEventListener('click', alternarModoVisita);
  aplicarEstadoModoVisita();

  /* ---------- SISTEMA: INTEGRAÇÕES, LOGS, BACKUP, SAÚDE, ACESSIBILIDADE ---------- */
  function listaDe(d, chaves) {
    if (Array.isArray(d)) return d;
    for (const c of chaves) if (d && Array.isArray(d[c])) return d[c];
    return null;
  }

  async function carregarIntegracoes() {
    const alvo = $('#integracoes-list');
    if (!alvo) return;
    if (!CFG.bridge) {
      alvo.innerHTML = '<div class="empty-inline">Ponte não configurada: saúde das integrações indisponível.</div>';
      $('#ai-engine-status').textContent = 'NLP local (sem ponte)';
      $('#ai-engine-status').className = 'status-pill';
      return;
    }
    try {
      const d = await ponteFetch('/api/integracoes');
      const lista = listaDe(d, ['integracoes', 'itens']);
      if (!lista) throw new Error('resposta inesperada da ponte');
      if (!lista.length) {
        alvo.innerHTML = '<div class="empty-inline">Nenhuma integração reportada pela ponte.</div>';
      } else {
        alvo.innerHTML = '<div class="kv-list">' + lista.map(x => {
          const nome = x.nome || x.id || 'integração';
          const ok = x.ok === true || x.online === true;
          const offline = x.ok === false || x.online === false;
          const status = x.status || (ok ? 'online' : offline ? 'offline' : x.configurado === false ? 'não configurada' : 'configurada');
          const detalhe = x.erro || (x.latenciaMs != null ? x.latenciaMs + ' ms' : '') || x.observacao || '';
          const pipCls = ok ? 'confirmed' : offline ? 'sent' : 'unknown';
          const pillCls = ok ? 'is-live' : offline ? 'is-err' : '';
          return '<div class="kv-row"><span>' + esc(nome) + '</span>' +
            '<span class="status-pill ' + pillCls + '"><span class="state-pip ' + pipCls + '"></span>' +
            esc(status) + (detalhe ? ' · ' + esc(detalhe) : '') + '</span></div>';
        }).join('') + '</div>';
      }
      const gemini = lista.find(x => /gemini/i.test(String(x.nome || x.id || '')));
      const hasGemini = (window.__PONTE_CONFIG__ && window.__PONTE_CONFIG__.hasGemini) || (gemini && gemini.configurado);
      if (hasGemini) {
        $('#ai-engine-status').textContent = 'Gemini na ponte';
        $('#ai-engine-status').className = 'status-pill is-live';
      } else {
        $('#ai-engine-status').textContent = 'NLP local';
        $('#ai-engine-status').className = 'status-pill';
      }
    } catch (e) {
      alvo.innerHTML = '<div class="empty-inline">Integrações indisponíveis: ' + esc(e.message) + '</div>';
      $('#ai-engine-status').textContent = 'Ponte sem resposta';
      $('#ai-engine-status').className = 'status-pill is-err';
    }
  }

  async function carregarLogs() {
    const alvo = $('#logs-list');
    if (!alvo) return;
    if (!CFG.bridge) {
      alvo.innerHTML = '<div class="empty-inline">Ponte não configurada: logs indisponíveis.</div>';
      return;
    }
    const linhas = [];
    try {
      const d = await ponteFetch('/api/logs');
      const lista = listaDe(d, ['logs', 'itens']) || [];
      for (const x of lista.slice(-60))
        linhas.push(typeof x === 'string' ? x : [x.quando || x.hora || x.ts || '', x.texto || x.mensagem || x.evento || ''].filter(Boolean).join(' · '));
    } catch (e) { linhas.push('Logs indisponíveis: ' + e.message); }
    try {
      const d = await ponteFetch('/api/historico');
      const lista = listaDe(d, ['historico', 'itens']) || [];
      for (const x of lista.slice(-60))
        linhas.push(typeof x === 'string' ? x : [x.quando || x.hora || '', x.texto || x.mensagem || ''].filter(Boolean).join(' · '));
    } catch {}
    alvo.innerHTML = linhas.length
      ? linhas.filter(Boolean).map(l => '<div>' + esc(l) + '</div>').join('')
      : '<div class="empty-inline">Nenhum registro ainda.</div>';
  }

  $('#btn-refresh-system')?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const tarefas = [carregarIntegracoes(), carregarPresenca(), atualizarEnergiaUI()];
      if (papelAtual !== 'morador') tarefas.push(carregarLogs(), carregarCofre());
      await Promise.allSettled(tarefas);
      toast('Diagnóstico atualizado', 'ok');
    } finally {
      btn.disabled = false;
    }
  });
  $('#btn-refresh-logs')?.addEventListener('click', carregarLogs);

  async function baixarBackup() {
    try {
      const dados = await ponteFetch('/api/backup');
      const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'hub-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast('Backup baixado da ponte', 'ok');
    } catch (e) { toast('Backup indisponível: ' + e.message, 'err'); }
  }
  $('#btn-backup')?.addEventListener('click', baixarBackup);
  $('#btn-exportar-tudo')?.addEventListener('click', baixarBackup);

  $('#backup-file')?.addEventListener('change', async e => {
    const arquivo = e.target.files[0];
    e.target.value = '';
    if (!arquivo) return;
    let dados;
    try { dados = JSON.parse(await arquivo.text()); }
    catch { toast('Arquivo inválido (não é um JSON de backup)', 'err'); return; }
    const ok = await confirmDialog({
      title: 'Restaurar backup na ponte',
      message: 'A configuração atual da ponte será substituída pelo arquivo "' + arquivo.name + '".',
      confirmLabel: 'Restaurar backup',
      danger: true
    });
    if (!ok) return;
    try {
      await ponteFetch('/api/backup/restaurar', { method: 'POST', body: dados });
      toast('Backup restaurado na ponte', 'ok');
      await recarregarTudo();
    } catch (err) { toast('Restauração falhou: ' + err.message, 'err'); }
  });

  $('#btn-atualizar-hub')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Atualizar hub via Git',
      message: 'A ponte executará git pull --ff-only na pasta do servidor. Será necessário reiniciar a ponte depois.',
      confirmLabel: 'Atualizar agora'
    });
    if (!ok) return;
    try {
      const d = await ponteFetch('/api/atualizar', { method: 'POST', body: {}, timeout: 70000 });
      const out = $('#sistema-info');
      if (out) { out.textContent = (d.saida || 'Atualizado.') + (d.observacao ? ' ' + d.observacao : ''); out.hidden = false; }
      toast('Atualização concluída', 'ok');
    } catch (e) { toast('Atualização falhou: ' + e.message, 'err'); }
  });

  $('#btn-saude-hub')?.addEventListener('click', async () => {
    try {
      const [sis, smoke] = await Promise.all([ponteFetch('/api/sistema'), ponteFetch('/api/smoke')]);
      const texto = 'Hub v' + sis.versao + ' · ativo há ' + Math.floor(sis.uptimeSegundos / 3600) + 'h · RAM ' +
        sis.memoriaMB + ' MB' + (sis.discoLivreMB != null ? ' · disco livre ' + sis.discoLivreMB + ' MB' : '') +
        ' · testes internos: ' + (smoke.ok ? 'aprovados' : 'com falha');
      const out = $('#sistema-info');
      if (out) { out.textContent = texto; out.hidden = false; }
      toast(texto, smoke.ok ? 'ok' : 'err');
    } catch (e) { toast('Saúde indisponível: ' + e.message, 'err'); }
  });

  /* Acessibilidade (sincroniza aria-pressed na carga e alternância!) */
  function aplicarAcessibilidade() {
    const fonte = localStorage.getItem('hub_fonte_grande') === '1';
    const contraste = localStorage.getItem('hub_contraste') === '1';
    document.documentElement.classList.toggle('fonte-grande', fonte);
    document.body.classList.toggle('alto-contraste', contraste);
    const btnF = $('#btn-fonte-grande');
    if (btnF) btnF.setAttribute('aria-pressed', String(fonte));
    const btnC = $('#btn-contraste');
    if (btnC) btnC.setAttribute('aria-pressed', String(contraste));
  }
  $('#btn-fonte-grande')?.addEventListener('click', () => {
    localStorage.setItem('hub_fonte_grande', localStorage.getItem('hub_fonte_grande') === '1' ? '0' : '1');
    aplicarAcessibilidade();
  });
  $('#btn-contraste')?.addEventListener('click', () => {
    localStorage.setItem('hub_contraste', localStorage.getItem('hub_contraste') === '1' ? '0' : '1');
    aplicarAcessibilidade();
  });
  aplicarAcessibilidade();

  /* ---------- MODO FÉRIAS (bug do sensor-wipe removido!) ---------- */
  let modoFeriasAtivo = false;
  function atualizarModoFeriasUI(ativo) {
    modoFeriasAtivo = !!ativo;
    const btn = $('#btn-toggle-ferias');
    if (!btn) return;
    btn.textContent = modoFeriasAtivo ? 'Desativar' : 'Ativar';
    btn.setAttribute('aria-pressed', String(modoFeriasAtivo));
  }
  $('#btn-toggle-ferias')?.addEventListener('click', async () => {
    try {
      const d = await ponteFetch('/api/modo-ferias', { method: 'POST', body: { ativo: !modoFeriasAtivo } });
      if (d && typeof d.modoFerias === 'boolean') atualizarModoFeriasUI(d.modoFerias);
      toast('Modo Férias ' + (modoFeriasAtivo ? 'ativado' : 'desativado'), 'ok');
    } catch (e) { toast('Modo Férias não alterado: ' + e.message, 'err'); }
  });

  /* ---------- SSE EM TEMPO REAL ---------- */
  let sse = null, sseTentativa = 0, sseTimer = null;

  function seloSSE(texto, tipo, detalhe = '') {
    ultimoErroPonte = detalhe || '';
    const el = $('#sse-status');
    const rail = $('#rail-sse-status');
    const pipCls = tipo === 'live' ? 'confirmed' : tipo === 'err' ? 'sent' : 'unknown';
    const pillCls = tipo === 'live' ? 'is-live' : tipo === 'err' ? 'is-err' : tipo === 'info' ? 'is-info' : '';

    if (el) {
      el.className = 'status-pill ' + pillCls;
      el.innerHTML = '<span class="state-pip ' + pipCls + '"></span><span>Ponte: ' + esc(texto) + '</span>';
    }
    if (rail) {
      const pipCor = tipo === 'live' ? 'rail-accent-ok' : tipo === 'err' ? 'rail-accent-danger' : tipo === 'info' ? 'rail-accent-light' : 'rail-muted';
      rail.innerHTML = '<span class="state-pip ' + pipCls + '" style="color:var(--' + pipCor + ')"></span><span>Ponte: ' + esc(texto) + '</span>';
    }

    const banner = $('#banner-ponte');
    if (banner) {
      const mostrar = (tipo === 'err' || tipo === 'info') && location.protocol !== 'file:';
      banner.hidden = !mostrar;
      banner.className = 'op-banner ' + (tipo === 'info' ? 'is-info' : 'is-danger');
      const msgEl = $('#banner-ponte-msg');
      if (msgEl && mostrar) {
        msgEl.textContent = tipo === 'info'
          ? detalhe
          : (detalhe
            ? 'Ponte desconectada: ' + detalhe + '. Automações salvas no servidor seguem ativas lá.'
            : 'Não foi possível conectar à ponte local. Verifique se o servidor está ativo e o token está configurado.');
      }
    }
  }

  function pararSSE() {
    if (sseTimer) { clearTimeout(sseTimer); sseTimer = null; }
    if (sse) { sse.close(); sse = null; }
  }

  async function iniciarSSE() {
    pararSSE();
    if (!CFG.bridge) { seloSSE('não configurada', 'err', 'endereço da ponte não informado'); return; }
    seloSSE('conectando…', '');
    let ticket;
    try {
      const d = await ponteFetch('/api/stream/ticket', { method: 'POST', body: {} });
      ticket = d && (d.ticket || d.token);
      if (!ticket) throw new Error('a ponte não emitiu ticket SSE');
    } catch (e) {
      seloSSE('desconectada', 'err', e.message);
      agendarReconectarSSE();
      return;
    }
    const ev = new EventSource(ponteBase() + '/api/stream?ticket=' + encodeURIComponent(ticket));
    sse = ev;
    ev.onopen = () => { sseTentativa = 0; seloSSE('ao vivo', 'live'); };
    ev.onerror = () => {
      seloSSE('desconectada', 'err', 'conexão SSE interrompida');
      ev.close(); if (sse === ev) sse = null;
      agendarReconectarSSE();
    };
    const aoReceber = fn => e => { try { fn(parseJSONSeguro(e.data, null)); } catch {} };
    ev.addEventListener('conectado', aoReceber(d => {
      if (!d) return;
      if (d.estado) estados = normalizarEstadoBruto(d.estado);
      if (Array.isArray(d.timers)) timersAtivos = d.timers;
      if (Array.isArray(d.automacoes)) { automacoesAtivas = d.automacoes; automacoesCarregadas = true; }
      if (typeof d.modoFerias === 'boolean') atualizarModoFeriasUI(d.modoFerias);
      desenharDispositivos(); desenharTimers(); desenharAutomacoes();
    }));
    ev.addEventListener('estado', aoReceber(d => {
      const bruto = d && d.estado ? d.estado : d;
      Object.assign(estados, normalizarEstadoBruto(bruto));
      desenharDispositivos();
    }));
    ev.addEventListener('timers', aoReceber(d => {
      timersAtivos = Array.isArray(d) ? d : (d && d.timers) || [];
      desenharTimers(); desenharDispositivos();
    }));
    ev.addEventListener('automacoes', aoReceber(d => {
      automacoesAtivas = Array.isArray(d) ? d : (d && d.automacoes) || [];
      automacoesCarregadas = true; desenharAutomacoes();
    }));
    ev.addEventListener('modo_ferias', aoReceber(d => {
      if (d && typeof d.modoFerias === 'boolean') atualizarModoFeriasUI(d.modoFerias);
    }));
    ev.addEventListener('notas', aoReceber(() => carregarNotas()));
    ev.addEventListener('historico', aoReceber(d => { if (d && d.texto) registrar(String(d.texto)); }));
    ev.addEventListener('historico_limpo', aoReceber(() => { if ($('#history-log')) $('#history-log').innerHTML = ''; }));
    ev.addEventListener('presenca', aoReceber(() => carregarPresenca()));
    ev.addEventListener('energia', aoReceber(() => atualizarEnergiaUI()));
    ev.addEventListener('sensores', aoReceber(d => { if (d) renderizarSensores(d.sensores || d); }));
    ev.addEventListener('campainha', aoReceber(() => {
      falar('A campainha tocou.', true);
      toast('Campainha acionada', 'ai');
      tocarAlarme();
    }));
  }

  function agendarReconectarSSE() {
    if (sseTimer || !CFG.bridge) return;
    const espera = Math.min(30000, 1000 * 2 ** sseTentativa);
    sseTentativa++;
    sseTimer = setTimeout(() => { sseTimer = null; iniciarSSE(); }, espera);
  }

  $('#btn-reconectar-ponte')?.addEventListener('click', () => { sseTentativa = 0; recarregarTudo(); });
  function abrirCampo(id) {
    abrirConfig();
    requestAnimationFrame(() => {
      const campo = document.getElementById(id);
      if ($('#modal').getAttribute('aria-hidden') === 'false') {
        campo.focus();
        campo.scrollIntoView({ block: 'center' });
      }
    });
  }
  $('#btn-config-ponte-banner')?.addEventListener('click', () => abrirCampo('cfg-bridge-token'));
  $('#rail-sse-status')?.addEventListener('click', () => {
    if (ultimoErroPonte) abrirConfig();
    else { sseTentativa = 0; recarregarTudo(); toast('Reconectando à ponte…'); }
  });
  $('#sse-status')?.addEventListener('click', () => {
    if (ultimoErroPonte) abrirConfig();
    else { sseTentativa = 0; recarregarTudo(); toast('Verificando ponte…'); }
  });

  /* ---------- CONFIGURAÇÕES + EDITOR ESTRUTURADO DE DISPOSITIVOS ---------- */
  function sincronizarJsonDoRascunho() {
    $('#cfg-devices').value = JSON.stringify(devicesDraft, null, 2);
    desenharEditorDispositivos();
  }

  function desenharEditorDispositivos() {
    const lista = $('#device-editor-list');
    if (!lista) return;
    lista.innerHTML = '';
    if (!devicesDraft.length) {
      lista.innerHTML = '<div class="empty-inline">Nenhum dispositivo cadastrado. Adicione abaixo pelo formulário ou importe em JSON avançado.</div>';
      return;
    }
    devicesDraft.forEach((d, idx) => {
      const row = document.createElement('div');
      row.className = 'device-editor-row';
      row.innerHTML =
        '<div class="op-item-body">' +
          '<span class="op-item-title">' + esc(d.nome) + '</span>' +
          '<span class="op-item-meta">' + esc(d.local || 'Geral') + ' · via ' + esc(d.via || 'sem via') + '</span>' +
        '</div>' +
        '<button type="button" class="btn compact danger">Remover</button>';
      row.querySelector('button').addEventListener('click', () => {
        devicesDraft.splice(idx, 1);
        sincronizarJsonDoRascunho();
      });
      lista.append(row);
    });
  }

  $('#btn-add-dev-form')?.addEventListener('click', () => {
    const nome = $('#dev-add-nome').value.trim();
    const local = $('#dev-add-local').value.trim() || 'Sala';
    const via = normalizarVia($('#dev-add-via').value);
    const on = $('#dev-add-on').value.trim();
    const off = $('#dev-add-off').value.trim();
    if (!nome) { toast('Informe o nome do dispositivo', 'err'); $('#dev-add-nome').focus(); return; }
    if (devicesDraft.some(d => d.nome.toLowerCase() === nome.toLowerCase())) {
      toast('Já existe um dispositivo com esse nome', 'err'); return;
    }
    const novo = { nome, local, via, cor: Icons.isLightingDevice({ nome }) ? 'brand' : 'ok' };
    if (via === 'home-assistant') novo.entityId = on;
    else if (via === 'shelly' || via === 'kasa' || via === 'esphome') novo.ip = on;
    else { if (on) novo.on = on; if (off) novo.off = off; }
    devicesDraft.push(novo);
    $('#dev-add-nome').value = '';
    $('#dev-add-on').value = '';
    $('#dev-add-off').value = '';
    sincronizarJsonDoRascunho();
    toast('Dispositivo adicionado à lista (clique em Salvar para aplicar)', 'ok');
  });

  function limparErrosConfig() {
    $$('#modal .field-error').forEach(el => { el.textContent = ''; el.hidden = true; });
    $$('#modal [aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  }

  function marcarErroCampo(inputId, errId, msg) {
    const inp = $(inputId), err = $(errId);
    if (inp) { inp.setAttribute('aria-invalid', 'true'); inp.focus(); }
    if (err) { err.textContent = msg; err.hidden = false; }
    toast(msg, 'err');
  }

  function abrirConfig() {
    if (isVisitanteRestrito()) {
      toast('Configurações indisponíveis no modo ou perfil visitante', 'err');
      return;
    }
    limparErrosConfig();
    $('#cfg-nome').value = CFG.nome;
    $('#cfg-pessoa').value = CFG.pessoa;
    $('#cfg-voz').value = CFG.voz ? '1' : '0';
    $('#cfg-tema').value = CFG.tema;
    $('#cfg-lat').value = CFG.lat; $('#cfg-lon').value = CFG.lon;
    $('#cfg-roku').value = CFG.roku; $('#cfg-roku-apps').value = CFG.rokuApps;
    $('#cfg-bridge').value = CFG.bridge; $('#cfg-bridge-token').value = CFG.bridgeToken;
    $('#cfg-sp-id').value = CFG.spotifyId;
    $('#cfg-sp-redirect').value = CFG.spotifyRedirect;
    $('#cfg-sp-play').value = CFG.playlist;
    devicesDraft = CFG.devices.map(d => ({ ...d }));
    sincronizarJsonDoRascunho();
    $('#cfg-redirect').textContent = Spotify.redirect();
    openModal($('#modal'), $('#cfg-nome'));
  }

  function fecharConfig() { closeModal($('#modal')); }
  $('#btn-config')?.addEventListener('click', abrirConfig);
  $('#btn-quick-add-dev')?.addEventListener('click', () => abrirCampo('dev-add-nome'));
  $('#rail-config-btn')?.addEventListener('click', abrirConfig);
  $('#modal-close')?.addEventListener('click', fecharConfig);
  $('#cfg-cancel')?.addEventListener('click', fecharConfig);
  $('#modal')?.addEventListener('click', e => { if (e.target === $('#modal')) fecharConfig(); });

  $('#cfg-devices')?.addEventListener('change', () => {
    const parsed = parseJSONSeguro($('#cfg-devices').value, null);
    if (Array.isArray(parsed)) {
      devicesDraft = parsed.filter(d => d && typeof d === 'object' && d.nome);
      desenharEditorDispositivos();
    }
  });

  $('#btn-modelo-devices')?.addEventListener('click', () => {
    devicesDraft.push({
      nome: 'Luz da sala ' + (devicesDraft.length + 1),
      local: 'Sala',
      cor: 'brand',
      via: 'home-assistant',
      entityId: 'light.sala'
    });
    sincronizarJsonDoRascunho();
    toast('Modelo acrescentado ao final da lista (sem apagar existentes)', 'ok');
  });

  $('#btn-geo')?.addEventListener('click', () => {
    if (!navigator.geolocation) { toast('Geolocalização indisponível neste navegador', 'err'); return; }
    navigator.geolocation.getCurrentPosition(
      p => {
        $('#cfg-lat').value = p.coords.latitude.toFixed(3);
        $('#cfg-lon').value = p.coords.longitude.toFixed(3);
        toast('Localização preenchida', 'ok');
      },
      () => toast('Não foi possível obter a localização', 'err')
    );
  });

  $('#btn-descobrir-roku')?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = 'Buscando na rede…';
    try {
      const d = await ponteFetch('/api/descobrir', { method: 'POST', body: {}, timeout: 20000 });
      const achados = d && d.achados && Array.isArray(d.achados.roku) ? d.achados.roku : [];
      if (achados.length) {
        $('#cfg-roku').value = String(achados[0]);
        rokuVerificada = true;
        toast('Roku encontrada em ' + achados[0], 'ok');
      } else toast('Nenhuma Roku respondeu na rede local', 'err');
    } catch (err) { toast('Busca falhou: ' + err.message, 'err'); }
    finally { btn.disabled = false; btn.textContent = 'Buscar Roku na rede local'; }
  });

  $('#btn-limpar-local')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Limpar dados deste navegador',
      message: 'Apaga configurações locais, token da ponte, tokens do Spotify, lembretes e favoritos apenas deste navegador. Nada na ponte é alterado.',
      confirmLabel: 'Limpar dados locais',
      danger: true
    });
    if (!ok) return;
    pararSSE();
    for (const k of Object.keys(localStorage))
      if (k.startsWith('hub_') || k.startsWith('sp_')) localStorage.removeItem(k);
    CFG = carregarConfig(); CFG.bridge = ''; CFG.bridgeToken = '';
    estados = {}; sensoresAtuais = {}; favoritos = new Set(); lembretes = [];
    timersAtivos = []; automacoesAtivas = []; automacoesCarregadas = false;
    Spotify.token = null; Spotify.refresh = null; Spotify.desconectado('desconectado');
    aplicarTema(); atualizarIdentidadeCasa(); atualizarBotaoVoz(); relogio();
    desenharComodos(); desenharDispositivos(true); desenharRoku(); desenharLembretes();
    desenharTimers(); desenharAutomacoes(); desenharAlvosAutomacao();
    Spotify.desenharEmbed(); clima();
    seloSSE('não configurada', 'err', 'dados locais limpos');
    fecharConfig();
    toast('Dados locais apagados', 'ok');
  });

  $('#cfg-save')?.addEventListener('click', async () => {
    limparErrosConfig();
    let devs;
    try {
      devs = JSON.parse($('#cfg-devices').value);
      if (!Array.isArray(devs)) throw new Error('formato');
    } catch {
      const adv = $('#cfg-json-details'); if (adv) adv.open = true;
      marcarErroCampo('#cfg-devices', '#err-cfg-devices', 'O JSON de dispositivos tem um erro de sintaxe. Verifique vírgulas e aspas.');
      return;
    }
    const lat = $('#cfg-lat').value.trim(), lon = $('#cfg-lon').value.trim();
    if ((lat && (!Number.isFinite(Number(lat)) || Number(lat) < -90 || Number(lat) > 90)) ||
        (lon && (!Number.isFinite(Number(lon)) || Number(lon) < -180 || Number(lon) > 180))) {
      marcarErroCampo('#cfg-lat', '#err-cfg-geo', 'Informe latitude entre -90 e 90 e longitude entre -180 e 180.');
      return;
    }
    const invalidos = devs.filter(d => !d || !String(d.nome || '').trim());
    if (invalidos.length) {
      const adv = $('#cfg-json-details'); if (adv) adv.open = true;
      marcarErroCampo('#cfg-devices', '#err-cfg-devices', 'Todo dispositivo precisa ter um campo "nome" preenchido.');
      return;
    }
    devs = devs.map(d => ({ ...d, via: normalizarVia(d.via) }));
    Object.assign(CFG, {
      nome: $('#cfg-nome').value.trim() || 'Casa',
      pessoa: $('#cfg-pessoa').value.trim(),
      voz: $('#cfg-voz').value === '1',
      tema: $('#cfg-tema').value,
      lat, lon,
      roku: $('#cfg-roku').value.trim(), rokuApps: $('#cfg-roku-apps').value.trim(),
      bridge: $('#cfg-bridge').value.trim(), bridgeToken: $('#cfg-bridge-token').value.trim(),
      spotifyId: $('#cfg-sp-id').value.trim(),
      spotifyRedirect: $('#cfg-sp-redirect').value.trim(),
      playlist: $('#cfg-sp-play').value.trim(),
      devices: devs
    });
    salvarConfig();
    aplicarTema(); atualizarIdentidadeCasa(); atualizarBotaoVoz(); relogio();
    rokuVerificada = false;
    desenharComodos(); desenharDispositivos(true); desenharRoku(); desenharAlvosAutomacao();
    Spotify.desenharEmbed(); clima();
    fecharConfig();
    toast('Configurações salvas', 'ok');
    await recarregarTudo();
  });

  /* ---------- AJUDA & REFERÊNCIA DE COMANDOS (?) ---------- */
  function abrirAjuda() { openModal($('#help-modal'), $('#help-close')); }
  $('#btn-help')?.addEventListener('click', abrirAjuda);
  $('#rail-help-btn')?.addEventListener('click', abrirAjuda);
  $('#help-close')?.addEventListener('click', () => closeModal($('#help-modal')));
  $('#help-modal')?.addEventListener('click', e => { if (e.target === $('#help-modal')) closeModal($('#help-modal')); });

  /* ---------- TEMA, VOZ E TELA CHEIA ---------- */
  function alternarTema() {
    CFG.tema = CFG.tema === 'light' ? 'dark' : 'light';
    salvarConfig();
    aplicarTema(true);
    toast('Tema ' + (CFG.tema === 'light' ? 'claro' : 'escuro') + ' ativado');
  }
  $('#btn-theme')?.addEventListener('click', alternarTema);
  $('#rail-theme-btn')?.addEventListener('click', alternarTema);

  $('#btn-voice-toggle')?.addEventListener('click', () => {
    CFG.voz = !CFG.voz;
    salvarConfig();
    atualizarBotaoVoz();
    toast(CFG.voz ? 'Resposta falada ligada' : 'Resposta falada silenciada');
  });

  const tela = $('#screen-modal');
  const manter = $('#keep-screen');
  manter.checked = localStorage.getItem('hub_tela_acesa') !== '0';
  let wakeLock = null;
  let solicitandoTela = false;

  function deveManterTela() {
    return manter.checked && !document.hidden &&
      (document.body.classList.contains('so-controles') || document.fullscreenElement);
  }

  function estadoTela(mensagem) {
    $('#screen-status').textContent = mensagem;
    $('#btn-screen').classList.toggle('acordada', !!wakeLock);
    $('#btn-screen').title = 'Zoom e tela · ' + mensagem;
  }

  async function atualizarTela() {
    if (!deveManterTela()) {
      if (wakeLock) await wakeLock.release().catch(() => {});
      estadoTela('O aparelho segue o tempo de bloqueio do sistema.');
      return;
    }
    if (!navigator.wakeLock) {
      estadoTela(window.isSecureContext ? 'Este navegador não oferece a opção de manter a tela ligada.'
        : 'Abra o painel por HTTPS ou localhost para manter a tela ligada.');
      return;
    }
    if (wakeLock || solicitandoTela) return;
    solicitandoTela = true;
    try {
      const trava = await navigator.wakeLock.request('screen');
      if (!deveManterTela()) { await trava.release(); return; }
      wakeLock = trava;
      estadoTela('Tela ligada enquanto o painel estiver visível.');
      trava.addEventListener('release', () => {
        if (wakeLock !== trava) return;
        wakeLock = null;
        estadoTela(manter.checked ? 'O sistema liberou a tela. Desative e ative a opção para tentar novamente.' : 'Bloqueio normal do aparelho.');
      }, { once: true });
    } catch {
      estadoTela('O aparelho não permitiu manter a tela ligada. Verifique a economia de bateria.');
    } finally {
      solicitandoTela = false;
    }
  }

  manter.addEventListener('change', () => {
    localStorage.setItem('hub_tela_acesa', manter.checked ? '1' : '0');
    atualizarTela();
  });
  document.addEventListener('fullscreenchange', atualizarTela);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      relogio();
      atualizarTela();
      if (CFG.bridge) atualizarEnergiaUI();
    }
  });

  const niveisZoom = [90, 100, 110, 125];
  let zoom = Number(localStorage.getItem('hub_zoom'));
  function aplicarZoom(valor) {
    zoom = niveisZoom.includes(valor) ? valor : 100;
    document.documentElement.style.setProperty('--zoom-controles', String(zoom / 100));
    $('#zoom-value').textContent = zoom + '%';
    $('#zoom-out').disabled = zoom === niveisZoom[0];
    $('#zoom-in').disabled = zoom === niveisZoom[niveisZoom.length - 1];
    localStorage.setItem('hub_zoom', String(zoom));
  }
  aplicarZoom(zoom);
  $('#zoom-out').addEventListener('click', () => aplicarZoom(niveisZoom[niveisZoom.indexOf(zoom) - 1]));
  $('#zoom-in').addEventListener('click', () => aplicarZoom(niveisZoom[niveisZoom.indexOf(zoom) + 1]));
  $('#zoom-reset').addEventListener('click', () => aplicarZoom(100));
  $('#btn-screen').addEventListener('click', () => {
    atualizarTela();
    openModal(tela, $('#screen-close'));
  });
  $('#screen-close').addEventListener('click', () => closeModal(tela));
  tela.addEventListener('click', e => { if (e.target === tela) closeModal(tela); });

  $('#btn-full')?.addEventListener('click', () => {
    if (!document.fullscreenEnabled) {
      toast('Tela cheia indisponível neste navegador.', 'err');
      return;
    }
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => toast('Tela cheia bloqueada pelo navegador', 'err'));
  });

  /* ---------- CARREGAMENTO REMOTO E INICIALIZAÇÃO ---------- */
  async function carregarEstadoRemoto() {
    if (!CFG.bridge) return;
    try {
      const d = await ponteFetch('/api/estado');
      if (d && d.papel) {
        papelAtual = d.papel;
        document.body.dataset.role = d.papel;
        const roleEl = $('#rail-role-label');
        if (roleEl) { roleEl.textContent = 'Perfil: ' + d.papel; roleEl.hidden = false; }
      }
      if (d && Array.isArray(d.dispositivos) && d.dispositivos.length) {
        const locais = new Map(CFG.devices.map(x => [x.nome, x]));
        CFG.devices = d.dispositivos.map(x => Object.assign({}, locais.get(x.nome) || {}, x));
        desenharComodos();
        desenharAlvosAutomacao();
      }
      if (d && d.estado) estados = normalizarEstadoBruto(d.estado);
      else if (d && Array.isArray(d.dispositivos)) {
        estados = {};
        for (const disp of d.dispositivos)
          if (disp && disp.nome && typeof disp.ligado === 'boolean')
            estados[disp.nome] = { ligado: disp.ligado, confirmado: !!disp.confirmado };
      }
      if (d && Array.isArray(d.timers)) timersAtivos = d.timers;
      if (d && Array.isArray(d.automacoes)) { automacoesAtivas = d.automacoes; automacoesCarregadas = true; }
      if (d && typeof d.modoFerias === 'boolean') atualizarModoFeriasUI(d.modoFerias);
      renderizarSensores(d && d.sensores ? d.sensores : {});
      desenharDispositivos();
      desenharTimers();
      desenharAutomacoes();
    } catch {}
  }

  async function recarregarTudo() {
    if (!CFG.bridge) {
      seloSSE('não configurada', 'info', 'Configure o endereço e o token da ponte local para sincronizar dispositivos em tempo real.');
      return;
    }
    /* Evita disparar 8 requisições 401 em paralelo (que acionam rate limit) quando o token ainda não foi colado */
    if (!CFG.bridgeToken) {
      pararSSE();
      try {
        const r = await fetch(ponteBase() + '/api/saude', { signal: AbortSignal.timeout(4000) });
        if (r.ok) {
          seloSSE('aguardando token', 'info', 'Conecte a ponte local com o token de ponte.config.json.');
          return;
        }
      } catch {}
      seloSSE('sem token', 'info', 'Informe o endereço e o token da ponte em Configurações para iniciar a sincronização ao vivo.');
      return;
    }
    iniciarSSE();
    await Promise.allSettled([
      carregarEstadoRemoto(), carregarTimers(), carregarAutomacoes(),
      atualizarEnergiaUI(), carregarIntegracoes(), carregarPresenca(),
      carregarLogs(), carregarNotas()
    ]);
  }

  /* Registro limpo de Service Worker (PWA offline) */
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  if (location.protocol === 'file:') {
    const bf = $('#banner-file');
    if (bf) bf.hidden = false;
  }

  /* Preenchimento inicial de ícones estáticos */
  $$('[data-ico]').forEach(el => {
    el.innerHTML = Icons.svg(el.dataset.ico, el.dataset.icoClass || '');
  });

  desenharCenas();
  desenharComodos();
  desenharDispositivos(true);
  desenharRoku();
  desenharLembretes();
  desenharDiasSelecionaveis(null);
  desenharAlvosAutomacao();
  atualizarCamposTipoAutomacao();
  desenharTimers();
  desenharAutomacoes();
  if (localStorage.getItem('hub_so_controles') === '1') modoControles(true);
  Spotify.iniciar();
  registrar('Hub iniciado · leituras exibidas apenas com confirmação real');
  recarregarTudo();
  setInterval(() => { if (!document.hidden && CFG.bridge) atualizarEnergiaUI(); }, 60000);
})();
