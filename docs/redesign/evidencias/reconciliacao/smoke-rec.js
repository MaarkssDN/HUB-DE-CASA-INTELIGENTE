// Fumaça da reconciliação (só teste, fora do produto)
const { JSDOM, VirtualConsole } = require(process.env.JSDOM_PATH || 'jsdom');
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
const tema = process.argv[3] || 'dark';
const falhas = [];
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + msg); if (!cond) falhas.push(msg); };
function abrir(devices, extra = {}, sess = {}){
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => erros.push('jsdomError: ' + (e.message || e)));
  vc.on('error', e => erros.push('console.error: ' + e));
  const dom = new JSDOM(html, { runScripts:'dangerously', url:'http://192.168.0.10:8099/', virtualConsole:vc, pretendToBeVisual:true,
    beforeParse(w){
      w.localStorage.setItem('hub_cfg', JSON.stringify({ tema, devices, voz:false }));
      for (const [k, v] of Object.entries(extra)) w.localStorage.setItem(k, v);
      for (const [k, v] of Object.entries(sess)) w.sessionStorage.setItem(k, v);
      w.fetch = () => Promise.reject(new Error('sem rede no teste'));
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.matchMedia = () => ({ matches:false, addEventListener(){}, removeEventListener(){} });
      w.HTMLElement.prototype.scrollIntoView = function(){}; w.scrollTo = () => {};
    }});
  return { w: dom.window, d: dom.window.document, erros };
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const DEVS = [
  { nome:'Luz da sala', local:'Sala', via:'url', on:'http://x/on', off:'http://x/off' },
  { nome:'Geladeira', local:'Cozinha', via:'tuya' },
  { nome:'Ventilador', local:'Quarto', via:'tuya' }];
(async () => {
  const errosTodos = [];
  { const { w, d, erros } = abrir(DEVS, { hub_excecoes_desligar:'geladeira' });
    await espera(600);
    const q = s => d.querySelector(s), qq = s => [...d.querySelectorAll(s)];
    ok(d.documentElement.dataset.theme === (tema === 'light' ? 'light' : 'dark'), 'tema aplicado: ' + d.documentElement.dataset.theme);
    ok(q('link[href="/design/tokens.css"]') !== null, 'tokens do main carregados');
    // estados
    ok(qq('.device.unk').length === 3, 'sem leitura, os 3 cartões ficam desconhecidos (tracejado)');
    w.eval("ponteForaDesde = null; estados = { 'Luz da sala': { ligado:true, confirmado:true }, 'Geladeira': { ligado:true, confirmado:true } }; desenharDispositivos();");
    ok(qq('.device.unk').length === 1, 'com leitura, só o Ventilador segue desconhecido');
    w.eval('marcarPonteFora()');
    const estadosTxt = qq('.device .state').map(s => s.textContent);
    ok(estadosTxt.some(t => /ponte sem resposta/.test(t)) && qq('.device.stale').length >= 2, 'ponte cai: leitura marcada como antiga: ' + estadosTxt[0]);
    ok(/ponte sem resposta/.test(q('#summary-devices').textContent), 'resumo diz que a ponte não responde: ' + q('#summary-devices').textContent);
    // toque em aparelho desconhecido não chuta
    const vent = qq('.device').find(c => c.textContent.includes('Ventilador'));
    vent.querySelector('.device-main').click(); await espera(30);
    ok(d.activeElement && d.activeElement.dataset && d.activeElement.dataset.explicit === 'on', 'toque em desconhecido leva o foco ao botão Ligar');
    // cenas em dois toques
    const cena = qq('.scene').find(b => b.textContent.includes('Boa noite'));
    cena.click();
    ok(cena.classList.contains('armada') && /Toque de novo/.test(cena.textContent), 'Boa noite armada no 1º toque: ' + cena.textContent.trim());
    ok(/menos 1/.test(cena.textContent), 'contagem respeita Nunca desligar (geladeira)');
    cena.dispatchEvent(new w.FocusEvent('blur'));
    ok(!cena.classList.contains('armada'), 'perder o foco desarma');
    const bomDia = qq('.scene').find(b => b.textContent.includes('Bom dia'));
    ok(!bomDia.textContent.includes('Toque de novo'), 'cena não ampla não pede 2º toque');
    // exceções
    q('#excecoes-desligar').value = 'geladeira, ventilador';
    q('#excecoes-desligar').dispatchEvent(new w.Event('change'));
    ok(JSON.stringify(w.eval('indicesParaDesligar()')) === '[0]', 'Nunca desligar vale para desligar em massa: ' + JSON.stringify(w.eval('indicesParaDesligar()')));
    // desligar tudo pede confirmação no diálogo próprio
    q('#btn-desligar-tudo').click(); await espera(30);
    const dlg = q('#hub-dialog');
    ok(dlg && !dlg.hidden && /Nunca desligar/.test(dlg.textContent), 'Desligar tudo abre o diálogo com as exceções');
    const cancelar = [...dlg.querySelectorAll('button')].find(b => /cancelar/i.test(b.textContent));
    if (cancelar) cancelar.click();
    // QR local
    q('#btn-qr-visita').click(); await espera(20);
    const src = q('#qr-visita').getAttribute('src') || '';
    ok(src.startsWith('data:image/svg+xml') && !q('#qr-visita').hidden, 'QR gerado localmente (data: SVG)');
    ok(!/qrserver|https?%3A%2F%2Fapi/i.test(src), 'QR sem serviço externo');
    ok(decodeURIComponent(src).includes('<svg'), 'QR é SVG');
    // legenda da fala
    ok(!q('#legenda').hidden && q('#legenda').textContent.includes('QR do hub'), 'legenda mostra o que foi falado');
    // vias e backup
    ok(/webhook vale como url/.test(q('#vias-aceitas').textContent), 'vias aceitas vêm do código');
    let abriu = false; q('#backup-file').click = () => { abriu = true; };
    q('#btn-restaurar').click();
    ok(q('#btn-restaurar').tagName === 'BUTTON' && abriu, 'restaurar backup é botão e abre o arquivo');
    // config
    const salvar = async v => { q('#cfg-devices').value = v; q('#cfg-save').click(); await espera(40); return qq('.toast').pop().textContent; };
    ok(/aparece duas vezes/.test(await salvar('[{"nome":"Luz","via":"url"},{"nome":"luz","via":"url"}]')), 'config: nome repetido recusado');
    ok(/não conhece/.test(await salvar('[{"nome":"Luz","via":"tapo"}]')), 'config: via desconhecida recusada');
    ok(/não tem "nome"/.test(await salvar('[{"via":"url"}]')), 'config: item sem nome apontado');
    ok(/JSON dos dispositivos inválido/.test(await salvar('[{"nome":"Luz",}]')), 'config: JSON quebrado explicado');
    ok(q('#cfg-devices').getAttribute('aria-invalid') === 'true', 'config: campo marcado aria-invalid');
    ok(/precisa ser uma lista/.test(await salvar('{"nome":"Luz"}')), 'config: objeto em vez de lista recusado');
    // abas por setas
    const tabs = qq('.tab'); tabs[0].focus();
    tabs[0].dispatchEvent(new w.KeyboardEvent('keydown', { key:'ArrowRight', bubbles:true }));
    ok(d.activeElement === tabs[1], 'setas andam entre as abas');
    // sem confirm/prompt nativo
    ok(!/[^.\w]confirm\(|[^.\w]prompt\(|[^.\w]alert\(/.test(w.eval('String(alternar)+String(armarCena)+String(rodarCena)')), 'sem diálogos nativos nas ações');
    errosTodos.push(...erros);
  }
  // modo visita sobrevive ao recarregar
  { const { d, erros } = abrir(DEVS, {}, { hub_visita_pin:'1234' });
    await espera(300);
    ok(d.body.classList.contains('modo-visita') && d.querySelector('#btn-modo-visita').getAttribute('aria-pressed') === 'true', 'modo visita mantido após recarregar');
    errosTodos.push(...erros); }
  // casa vazia
  { const { d, erros } = abrir([]);
    await espera(300);
    ok(/Nenhum|0 configurados|ponte sem resposta|lendo a ponte/i.test(d.querySelector('#summary-devices').textContent) && d.querySelectorAll('.device').length === 0, 'casa vazia aparece vazia: ' + d.querySelector('#summary-devices').textContent);
    errosTodos.push(...erros); }
  const relevantes = errosTodos.filter(e => !/Not implemented|sem rede|speechSynthesis|EventSource|AudioContext|getContext/.test(e));
  console.log('erros de script relevantes:', relevantes.length ? relevantes : 'nenhum');
  console.log('RESULTADO', tema, falhas.length ? 'FALHAS: ' + falhas.length : 'tudo ok');
  process.exit(0);
})();
