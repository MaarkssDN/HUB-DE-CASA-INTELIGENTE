/* ============================================================================
   HUB DE CASA INTELIGENTE — COMPONENTES UI REUTILIZÁVEIS
   Diálogos acessíveis (sem confirm/prompt), Toasts com Desfazer,
   Parser aritmético compatível com a CSP e utilitários de foco/acessibilidade.
   ============================================================================ */
'use strict';

window.HubUI = (function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- TOASTS ACESSÍVEIS COM UNDO ---------- */
  function toast(msg, tipo = '', opts = {}) {
    const stack = document.getElementById('toasts');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast' + (tipo ? ' ' + tipo : '');
    el.setAttribute('role', tipo === 'err' ? 'alert' : 'status');

    const textSpan = document.createElement('span');
    textSpan.textContent = msg;
    el.append(textSpan);

    let timerId = null;
    const dismiss = () => {
      if (timerId) clearTimeout(timerId);
      el.remove();
    };

    if (opts && typeof opts.onUndo === 'function') {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'btn compact';
      undoBtn.textContent = opts.undoLabel || 'Desfazer';
      undoBtn.addEventListener('click', () => {
        dismiss();
        opts.onUndo();
      });
      el.append(undoBtn);
    }

    stack.append(el);
    const dur = opts.duration || (opts.onUndo ? 6500 : (tipo === 'err' ? 5500 : 4200));
    timerId = setTimeout(dismiss, dur);
  }

  /* ---------- GERENCIADOR DE MODAIS COM INERT + FOCUS TRAP ---------- */
  const modalStack = [];

  function setShellInert(flag) {
    for (const el of [document.getElementById('app-shell'), document.querySelector('.mobile-nav')]) {
      if (!el) continue;
      if ('inert' in el) el.inert = flag;
      if (flag) el.setAttribute('aria-hidden', 'true');
      else el.removeAttribute('aria-hidden');
    }
  }

  function getFocusable(root) {
    return [...root.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )].filter(el => el.offsetParent !== null && !el.closest('[hidden]'));
  }

  function openModal(modalEl, initialFocus) {
    if (!modalEl) return;
    const prev = document.activeElement;
    modalEl.classList.add('open');
    modalEl.setAttribute('aria-hidden', 'false');
    modalStack.push({ el: modalEl, prev });
    setShellInert(true);
    const target = initialFocus || getFocusable(modalEl)[0];
    if (target && target.focus) target.focus();
  }

  function closeModal(modalEl) {
    if (!modalEl) return;
    modalEl.classList.remove('open');
    modalEl.setAttribute('aria-hidden', 'true');
    const idx = modalStack.findIndex(m => m.el === modalEl);
    const entry = idx >= 0 ? modalStack.splice(idx, 1)[0] : null;
    if (modalStack.length === 0) setShellInert(false);
    if (entry && entry.prev && entry.prev.focus) {
      try { entry.prev.focus(); } catch {}
    }
  }

  document.addEventListener('keydown', e => {
    if (!modalStack.length) return;
    const current = modalStack[modalStack.length - 1].el;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (typeof current._onCancel === 'function') current._onCancel();
      else closeModal(current);
      return;
    }
    if (e.key === 'Tab') {
      const list = getFocusable(current);
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  /* ---------- DIÁLOGO REUTILIZÁVEL DE CONFIRMAÇÃO / ENTRADA ---------- */
  function openDialog(opts) {
    return new Promise(resolve => {
      const backdrop = document.getElementById('dialog-modal');
      const titleEl = document.getElementById('dialog-title');
      const msgEl = document.getElementById('dialog-message');
      const fieldWrap = document.getElementById('dialog-field');
      const labelEl = document.getElementById('dialog-label');
      const inputEl = document.getElementById('dialog-input');
      const errEl = document.getElementById('dialog-error');
      const cancelBtn = document.getElementById('dialog-cancel');
      const confirmBtn = document.getElementById('dialog-confirm');

      titleEl.textContent = opts.title || 'Confirmar ação';
      msgEl.textContent = opts.message || '';
      errEl.textContent = '';
      errEl.hidden = true;
      inputEl.removeAttribute('aria-invalid');

      const hasInput = !!opts.input;
      fieldWrap.hidden = !hasInput;
      if (hasInput) {
        labelEl.textContent = opts.label || 'Valor';
        inputEl.type = opts.inputType || 'text';
        inputEl.placeholder = opts.placeholder || '';
        inputEl.value = opts.defaultValue || '';
        inputEl.autocomplete = 'off';
        if (opts.inputMode) inputEl.setAttribute('inputmode', opts.inputMode);
        else inputEl.removeAttribute('inputmode');
      }

      confirmBtn.textContent = opts.confirmLabel || 'Confirmar';
      confirmBtn.className = 'btn ' + (opts.danger ? 'danger' : 'primary');
      cancelBtn.textContent = opts.cancelLabel || 'Cancelar';

      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        backdrop._onCancel = null;
        backdrop.onclick = null;
        cancelBtn.onclick = null;
        confirmBtn.onclick = null;
        inputEl.onkeydown = null;
        closeModal(backdrop);
        resolve(value);
      };

      const submit = () => {
        if (hasInput) {
          const val = inputEl.value.trim();
          if (typeof opts.validate === 'function') {
            const problem = opts.validate(val);
            if (problem) {
              errEl.textContent = problem;
              errEl.hidden = false;
              inputEl.setAttribute('aria-invalid', 'true');
              inputEl.focus();
              return;
            }
          }
          finish(val);
        } else {
          finish(true);
        }
      };

      backdrop._onCancel = () => finish(hasInput ? null : false);
      backdrop.onclick = e => { if (e.target === backdrop) finish(hasInput ? null : false); };
      cancelBtn.onclick = () => finish(hasInput ? null : false);
      confirmBtn.onclick = submit;
      inputEl.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };

      openModal(backdrop, hasInput ? inputEl : confirmBtn);
    });
  }

  function confirmDialog(opts) {
    return openDialog({ ...opts, input: false });
  }

  function promptDialog(opts) {
    return openDialog({ ...opts, input: true });
  }

  /* ---------- PARSER ARITMÉTICO SEGURO (CSP-SAFE, ZERO EVAL) ---------- */
  function safeArithmeticEval(raw) {
    const src = String(raw || '').replace(/,/g, '.').replace(/\s+/g, '');
    if (!src || !/^[\d+\-*/().]+$/.test(src)) return null;
    let pos = 0;

    function parseExpr() {
      let left = parseTerm();
      while (pos < src.length && (src[pos] === '+' || src[pos] === '-')) {
        const op = src[pos++];
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parseFactor();
      while (pos < src.length && (src[pos] === '*' || src[pos] === '/')) {
        const op = src[pos++];
        const right = parseFactor();
        if (op === '/' && right === 0) throw new Error('Divisão por zero');
        left = op === '*' ? left * right : left / right;
      }
      return left;
    }

    function parseFactor() {
      if (src[pos] === '+') { pos++; return parseFactor(); }
      if (src[pos] === '-') { pos++; return -parseFactor(); }
      if (src[pos] === '(') {
        pos++;
        const v = parseExpr();
        if (src[pos] !== ')') throw new Error('Parêntese não fechado');
        pos++;
        return v;
      }
      const start = pos;
      let dots = 0;
      while (pos < src.length && ((src[pos] >= '0' && src[pos] <= '9') || src[pos] === '.')) {
        if (src[pos] === '.') dots++;
        if (dots > 1) throw new Error('Número inválido');
        pos++;
      }
      if (pos === start) throw new Error('Expressão inválida');
      return Number(src.slice(start, pos));
    }

    try {
      const result = parseExpr();
      if (pos !== src.length || !Number.isFinite(result)) return null;
      return result;
    } catch {
      return null;
    }
  }

  /* ---------- BARRAS DE ENERGIA ACESSÍVEIS (SEMÂNTICAS, SEM CANVAS VAZIO) ---------- */
  function renderEnergyBars(container, entries, opts = {}) {
    if (!container) return;
    container.innerHTML = '';
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-inline';
      empty.textContent = opts.emptyText || 'Sem medição real de energia hoje.';
      container.append(empty);
      return;
    }
    const max = Math.max(...entries.map(e => e.value), 0.001);
    for (const item of entries.slice(0, opts.limit || 10)) {
      const pct = Math.max(4, Math.min(100, Math.round((item.value / max) * 100)));
      const row = document.createElement('div');
      row.className = 'energy-bar-row';
      row.innerHTML =
        '<div class="energy-bar-meta">' +
          '<span>' + esc(item.label) + (item.extra ? ' <small style="color:var(--text-secondary)">(' + esc(item.extra) + ')</small>' : '') + '</span>' +
          '<strong class="mono tabular">' + esc(item.formatted) + '</strong>' +
        '</div>' +
        '<div class="energy-track" role="progressbar" aria-label="' + esc(item.label) + ': ' + esc(item.formatted) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '">' +
          '<div class="energy-fill' + (item.estimated ? ' is-estimated' : '') + (item.over ? ' is-over' : '') + '" style="width:' + pct + '%"></div>' +
        '</div>';
      container.append(row);
    }
  }

  /* ---------- CÓDIGO QR LOCAL (SVG PURO — SEM VAZAR URL PRIVADA PARA TERCEIROS) ---------- */
  // Mini codificador QR Byte-Mode (versões 1–4, ECC L) 100% offline/local.
  const LocalQR = (function () {
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) {
      EXP[i] = x; LOG[x] = i;
      x <<= 1; if (x & 256) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

    function gfMul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
    function rsPoly(ecLen) {
      let p = [1];
      for (let i = 0; i < ecLen; i++) {
        const next = new Array(p.length + 1).fill(0);
        for (let j = 0; j < p.length; j++) {
          next[j] ^= p[j];
          next[j + 1] ^= gfMul(p[j], EXP[i]);
        }
        p = next;
      }
      return p;
    }
    function rsRem(data, ecLen) {
      const gen = rsPoly(ecLen);
      const rem = data.concat(new Array(ecLen).fill(0));
      for (let i = 0; i < data.length; i++) {
        const coef = rem[i];
        if (coef !== 0) {
          for (let j = 0; j < gen.length; j++) rem[i + j] ^= gfMul(gen[j], coef);
        }
      }
      return rem.slice(data.length);
    }

    // Versões 1..6 ECC-L (1 bloco até v2, múltiplos simples para v3-v4 — usamos v1..v4)
    const SPECS = [
      null,
      { size: 21, dataBytes: 19, ecBytes: 7, align: [] },
      { size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
      { size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
      { size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] }
    ];

    function encode(text) {
      const bytes = Array.from(new TextEncoder().encode(text));
      let ver = 0;
      for (let v = 1; v <= 4; v++) {
        if (bytes.length + 2 <= SPECS[v].dataBytes) { ver = v; break; }
      }
      if (!ver) return null;
      const spec = SPECS[ver];
      const bits = [];
      const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
      push(0b0100, 4); // Byte mode
      push(bytes.length, 8);
      for (const b of bytes) push(b, 8);
      const maxBits = spec.dataBytes * 8;
      push(0, Math.min(4, maxBits - bits.length));
      while (bits.length % 8) bits.push(0);
      const cw = [];
      for (let i = 0; i < bits.length; i += 8) {
        let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
        cw.push(v);
      }
      const pads = [0xec, 0x11];
      for (let i = 0; cw.length < spec.dataBytes; i++) cw.push(pads[i & 1]);
      const all = cw.concat(rsRem(cw, spec.ecBytes));

      const n = spec.size;
      const m = Array.from({ length: n }, () => new Int8Array(n).fill(-1));
      const func = Array.from({ length: n }, () => new Uint8Array(n));
      const setF = (r, c, v) => { if (r >= 0 && r < n && c >= 0 && c < n) { m[r][c] = v; func[r][c] = 1; } };

      const finder = (r0, c0) => {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const on = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
              (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
            setF(r0 + dr, c0 + dc, on ? 1 : 0);
          }
        }
      };
      finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
      for (let i = 8; i < n - 8; i++) { setF(6, i, (i & 1) ? 0 : 1); setF(i, 6, (i & 1) ? 0 : 1); }
      if (spec.align.length) {
        const p = spec.align[1];
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
          setF(p + dr, p + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1 ? 1 : 0);
        }
      }
      // Reserve format areas + dark module
      for (let i = 0; i <= 8; i++) { setF(8, i, 0); setF(i, 8, 0); }
      for (let i = n - 8; i < n; i++) { setF(8, i, 0); setF(i, 8, 0); }
      setF(n - 8, 8, 1);

      // Place data bits (mask 0: (r + c) % 2 === 0)
      let bitIdx = 0;
      const totalBits = all.length * 8;
      for (let col = n - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        const up = (((col > 6 ? col - 1 : col) >> 1) & 1) === (((n - 1) >> 1) & 1);
        for (let step = 0; step < n; step++) {
          const r = up ? n - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = col - dx;
            if (func[r][c]) continue;
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (all[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            if (((r + c) & 1) === 0) bit ^= 1;
            m[r][c] = bit;
          }
        }
      }

      // Format info for ECC L (01) + Mask 0 (000) -> 0b01000 -> 15-bit BCH + XOR 0x5412 = 0x77c4
      const fmt = 0x77c4;
      for (let i = 0; i < 6; i++) setF(8, i, (fmt >> (14 - i)) & 1);
      setF(8, 7, (fmt >> 8) & 1); setF(8, 8, (fmt >> 7) & 1); setF(7, 8, (fmt >> 6) & 1);
      for (let i = 0; i < 6; i++) setF(5 - i, 8, (fmt >> (5 - i)) & 1);
      for (let i = 0; i < 8; i++) setF(8, n - 1 - i, (fmt >> i) & 1);
      for (let i = 0; i < 7; i++) setF(n - 1 - i, 8, (fmt >> (14 - i)) & 1);
      return m;
    }

    function toSvg(text, px = 180) {
      const m = encode(text);
      if (!m) return null;
      const n = m.length, q = 4, total = n + q * 2;
      let rects = '';
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (m[r][c] === 1) rects += '<rect x="' + (c + q) + '" y="' + (r + q) + '" width="1" height="1"/>';
        }
      }
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + px + '" height="' + px +
        '" viewBox="0 0 ' + total + ' ' + total + '" role="img" aria-label="QR code local do endereço do hub">' +
        '<rect width="100%" height="100%" fill="#ffffff"/>' +
        '<g fill="#111312">' + rects + '</g></svg>';
    }
    return { toSvg };
  })();

  return {
    esc,
    toast,
    openModal,
    closeModal,
    confirmDialog,
    promptDialog,
    safeArithmeticEval,
    renderEnergyBars,
    renderQrSvg: LocalQR.toSvg
  };
})();
