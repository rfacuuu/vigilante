'use strict';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const KEY = 'negocio-caja-v1';
const ONB_KEY = 'negocio-onb-v2';

const fmt = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const dec = Number.isInteger(v) ? 0 : 2;
  return '$' + new Intl.NumberFormat('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: 2 }).format(v);
};
const nfInt = new Intl.NumberFormat('es-AR');

function numTxt(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const dec = Number.isInteger(v) ? 0 : 2;
  return new Intl.NumberFormat('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: 2 }).format(v);
}

function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function pad2(n) { return String(n).padStart(2, '0'); }
function fechaISO(d = new Date()) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function horaCorta(d = new Date()) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function fechaLinda(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const s = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).format(dt);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function fechaCorta(iso) {
  const [y, m, d] = iso.split('-');
  return d + '/' + m;
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function parseMoney(v) {
  let s = String(v == null ? '' : v).trim();
  if (!s) return 0;
  s = s.replace(/[^\d.,]/g, '');
  const ld = s.lastIndexOf('.'), lc = s.lastIndexOf(',');
  if (ld > -1 && lc > -1) {
    if (lc > ld) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lc > -1) {
    const parts = s.split(',');
    s = parts[parts.length - 1].length <= 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (ld > -1) {
    const parts = s.split('.');
    if (parts.length > 2 || parts[parts.length - 1].length === 3) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2400);
}

async function copiar(texto, okMsg) {
  try {
    await navigator.clipboard.writeText(texto);
    toast(okMsg || 'Copiado');
    return;
  } catch (e) { /* sigue abajo */ }
  const ta = document.createElement('textarea');
  ta.value = texto;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  toast(ok ? (okMsg || 'Copiado') : 'No se pudo copiar');
}

/* ---------- estado ---------- */
const BILLETES = [20000, 10000, 2000, 1000, 500, 200, 100, 50, 20, 10];

function defaultState() {
  return {
    v: 2,
    caja: { fecha: fechaISO(), abierta: false, apertura: 0, movs: [], cierres: [] },
    lista: { items: [], hist: [], desc: 0, descUsos: {} },
    productos: [],
    faltantes: [],
    checklist: [
      { id: uid(), hora: '08:00', texto: 'Abrir, prender luces y el cartel', hecho: false },
      { id: uid(), hora: '08:15', texto: 'Contar el efectivo y abrir la caja', hecho: false },
      { id: uid(), hora: '09:00', texto: 'Repasar la vidriera y reponer', hecho: false },
      { id: uid(), hora: '12:00', texto: 'Anotar los faltantes', hecho: false },
      { id: uid(), hora: '13:00', texto: 'Cerrar caja, contar billetes y anotar el traspaso', hecho: false }
    ],
    notas: '',
    notasGuardado: null
  };
}

let S = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    const d = JSON.parse(raw);
    const base = defaultState();
    const st = Object.assign(base, d);
    st.caja = Object.assign(base.caja, d.caja || {});
    // la versión vieja guardaba la lista de compra en "calc"
    const listaVieja = d.lista || (d.calc ? { items: d.calc.items || [], hist: d.calc.hist || [] } : {});
    st.lista = Object.assign(base.lista, listaVieja);
    if (!Array.isArray(st.lista.items)) st.lista.items = [];
    if (!Array.isArray(st.lista.hist)) st.lista.hist = [];
    st.lista.desc = Math.max(0, Number(st.lista.desc) || 0);
    if (!st.lista.descUsos || typeof st.lista.descUsos !== 'object') st.lista.descUsos = {};
    if (!Array.isArray(st.productos)) st.productos = [];
    if (!Array.isArray(st.faltantes)) st.faltantes = [];
    if (!Array.isArray(st.checklist)) st.checklist = base.checklist;
    if (!Array.isArray(st.caja.movs)) st.caja.movs = [];
    if (!Array.isArray(st.caja.cierres)) st.caja.cierres = [];
    return st;
  } catch (e) {
    console.warn('No se pudo leer lo guardado', e);
    return defaultState();
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    return true;
  } catch (e) {
    toast('No se pudo guardar en el teléfono');
    return false;
  }
}

/* ---------- navegación ---------- */
let TAB = 'caja';

function setTab(t) {
  TAB = t;
  document.body.classList.toggle('calc-on', t === 'calc');
  $$('.tab').forEach((el) => { el.hidden = el.id !== 'tab-' + t; });
  $$('.nav-b').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  render();
  window.scrollTo(0, 0);
}

function render() {
  renderTop();
  if (TAB === 'caja') renderCaja();
  if (TAB === 'calc') renderCalc();
  if (TAB === 'prod') renderProductos();
  if (TAB === 'turno') renderTurno();
}

function renderTop() {
  $('#topDate').textContent = fechaLinda(fechaISO());
  $('#topState').textContent = S.caja.abierta
    ? 'Caja abierta · ' + fmt(cajaEsperado()) + ' en efectivo'
    : 'Caja cerrada';
}

/* ---------- hojas (sheets) ---------- */
function abrirSheet(html) {
  const w = $('#sheetWrap');
  $('#sheet').innerHTML = html;
  w.hidden = false;
  document.body.style.overflow = 'hidden';
}
function cerrarSheet() {
  $('#sheetWrap').hidden = true;
  $('#sheet').innerHTML = '';
  document.body.style.overflow = '';
}

/* ---------- caja ---------- */
function movsDe(tipo) { return S.caja.movs.filter((m) => !tipo || m.tipo === tipo); }
function suma(arr) { return arr.reduce((a, m) => a + (Number(m.monto) || 0), 0); }
function ventasEfectivo() { return suma(S.caja.movs.filter((m) => m.tipo === 'venta' && m.medio === 'efectivo')); }
function egresosEfectivo() { return suma(S.caja.movs.filter((m) => m.tipo === 'egreso' && m.medio === 'efectivo')); }
function cajaEsperado() { return r2((Number(S.caja.apertura) || 0) + ventasEfectivo() - egresosEfectivo()); }

function renderCaja() {
  const abierta = S.caja.abierta;
  $('#cajaAbierta').hidden = !abierta;
  $('#cajaCerrada').hidden = abierta;

  if (!abierta) {
    $('#aperturaInput').value = S.caja.apertura ? numTxt(S.caja.apertura) : '';
    renderCierres();
    return;
  }

  const ventas = movsDe('venta');
  const egresos = movsDe('egreso');
  const ventasTr = suma(ventas.filter((m) => m.medio !== 'efectivo'));
  $('#kEsperado').textContent = fmt(cajaEsperado());
  $('#kResumen').textContent = 'Apertura ' + fmt(S.caja.apertura) + ' · Ventas ' + fmt(suma(ventas)) +
    (ventasTr ? ' (transfer. ' + fmt(ventasTr) + ')' : '') + ' · Egresos ' + fmt(suma(egresos));

  const cont = $('#movs');
  const movs = S.caja.movs.slice().reverse();
  if (!movs.length) {
    cont.innerHTML = '<div class="empty">Todavía no hay movimientos. Cargá la primera venta con “＋ Nueva venta”.</div>';
  } else {
    cont.innerHTML = movs.map((m) => `
      <div class="item ${m.tipo === 'venta' ? 'sale' : 'out'}">
        <div class="grow">
          <div class="t1">${m.tipo === 'venta' ? 'Venta' : 'Egreso'}${m.nota ? ' · ' + esc(m.nota) : ''}</div>
          <div class="t2">${m.hora} · ${m.medio === 'efectivo' ? 'Efectivo' : 'Transferencia'}${m.desc ? ' · desc. ' + fmt(m.desc) : ''}</div>
        </div>
        <div class="amt">${m.tipo === 'venta' ? '' : '−'}${fmt(m.monto)}</div>
        <button class="x" data-del-mov="${m.id}" aria-label="Borrar movimiento">✕</button>
      </div>`).join('');
  }

  const hoy = (S.caja.cierres || []).filter((c) => c.fecha === S.caja.fecha);
  cont.innerHTML += hoy.length ? '<h3 class="h3">Cierre de hoy</h3>' + hoy.map(cierreHTML).join('') : '';
}

function cierreHTML(c) {
  const dif = c.contado - c.esperado;
  const clase = Math.abs(dif) < 0.01 ? 'ok' : 'bad';
  const txt = Math.abs(dif) < 0.01 ? 'Cuadra justo' : (dif > 0 ? 'Sobra ' + fmt(dif) : 'Falta ' + fmt(-dif));
  return `<div class="card">
    <div class="t2 muted">${fechaCorta(c.fecha)} · cerrada ${c.hora}</div>
    <div class="arq-total"><span>Contado</span><span>${fmt(c.contado)}</span></div>
    <div class="t2 muted">Esperado ${fmt(c.esperado)} · ventas efectivo ${fmt(c.ventasEfectivo)} · egresos ${fmt(c.egresosEfectivo)}</div>
    <div class="dif ${clase}"><span>Diferencia</span><span>${txt}</span></div>
  </div>`;
}

function renderCierres() {
  const cont = $('#cierresPrevios');
  const prev = (S.caja.cierres || []).slice().reverse().slice(0, 8);
  if (!prev.length) { cont.innerHTML = ''; return; }
  cont.innerHTML = '<h3 class="h3">Cierres guardados</h3>' + prev.map(cierreHTML).join('');
}

function abrirCaja() {
  const monto = parseMoney($('#aperturaInput').value);
  S.caja = { fecha: fechaISO(), abierta: true, apertura: monto, movs: [], cierres: S.caja.cierres || [] };
  save();
  render();
  toast('Caja abierta con ' + fmt(monto));
}

/* ---------- egreso ---------- */
function sheetEgreso() {
  abrirSheet(`
    <h3>Nuevo egreso</h3>
    <label class="lbl" for="egMonto">Monto</label>
    <input class="input big" id="egMonto" inputmode="numeric" placeholder="0" autocomplete="off">
    <label class="lbl" for="egNota">En qué se fue</label>
    <input class="input" id="egNota" placeholder="Ej: hielo" autocomplete="off">
    <div class="row2">
      <button class="btn ghost" data-close="1">Cancelar</button>
      <button class="btn red" id="egOk">Cargar egreso</button>
    </div>
  `);
  $('#egMonto').focus();
  $('#egOk').addEventListener('click', () => {
    const monto = parseMoney($('#egMonto').value);
    if (!monto) { toast('Poné un monto'); return; }
    S.caja.movs.push({ id: uid(), tipo: 'egreso', monto, medio: 'efectivo', nota: $('#egNota').value.trim(), hora: horaCorta() });
    save(); cerrarSheet(); render();
    toast('Egreso cargado');
  });
}

/* ---------- cierre y arqueo ---------- */
let arqueo = null;

function abrirCierre() {
  arqueo = {};
  BILLETES.forEach((d) => { arqueo[d] = 0; });
  arqueo.monedas = 0;
  renderCierreSheet();
}

function arqueoTotal() {
  let t = Number(arqueo.monedas) || 0;
  BILLETES.forEach((d) => { t += d * (Number(arqueo[d]) || 0); });
  return r2(t);
}

function renderCierreSheet() {
  const esperado = cajaEsperado();
  const contado = arqueoTotal();
  const dif = contado - esperado;
  const clase = Math.abs(dif) < 0.01 ? 'ok' : 'bad';
  const txt = Math.abs(dif) < 0.01 ? 'Cuadra justo' : (dif > 0 ? 'Sobra ' + fmt(dif) : 'Falta ' + fmt(-dif));

  abrirSheet(`
    <h3>Contar y cerrar</h3>
    <div class="muted small">Efectivo esperado: <b>${fmt(esperado)}</b>. Contá los billetes y monedas que hay en la caja.</div>
    <div style="margin-top:10px">
      ${BILLETES.map((d) => `
        <div class="arq-row">
          <span class="arq-den">${fmt(d)}</span>
          <div class="stepper">
            <button data-dec="${d}" aria-label="Restar">−</button>
            <input class="arq-in" data-cnt="${d}" inputmode="numeric" value="${arqueo[d] || ''}" placeholder="0" aria-label="Cantidad de ${fmt(d)}">
            <button data-inc="${d}" aria-label="Sumar">+</button>
          </div>
          <span class="arq-sub" id="sub-${d}">${fmt(d * (arqueo[d] || 0))}</span>
        </div>`).join('')}
      <div class="arq-row">
        <span class="arq-den">Monedas</span>
        <input class="arq-in" id="arqMonedas" inputmode="decimal" value="${arqueo.monedas || ''}" placeholder="0" style="width:120px;flex:0 0 120px;text-align:left" aria-label="Monedas">
        <span class="arq-sub" style="flex:1">total en $</span>
      </div>
    </div>
    <div class="sheet-foot">
      <div class="arq-total"><span>Contado</span><span id="arqTotal">${fmt(contado)}</span></div>
      <div class="dif ${clase}" id="arqDif"><span>Diferencia</span><span>${txt}</span></div>
      <div class="row2">
        <button class="btn ghost" data-close="1">Cancelar</button>
        <button class="btn primary" id="arqOk">Guardar cierre</button>
      </div>
    </div>
  `);

  const refrescar = () => {
    const c = arqueoTotal();
    const d = c - esperado;
    const cl = Math.abs(d) < 0.01 ? 'ok' : 'bad';
    const t = Math.abs(d) < 0.01 ? 'Cuadra justo' : (d > 0 ? 'Sobra ' + fmt(d) : 'Falta ' + fmt(-d));
    $('#arqTotal').textContent = fmt(c);
    const el = $('#arqDif');
    el.className = 'dif ' + cl;
    el.innerHTML = '<span>Diferencia</span><span>' + t + '</span>';
    BILLETES.forEach((b) => { const s = $('#sub-' + b); if (s) s.textContent = fmt(b * (arqueo[b] || 0)); });
  };

  $$('[data-inc]').forEach((b) => b.addEventListener('click', () => {
    const d = b.dataset.inc;
    arqueo[d] = (arqueo[d] || 0) + 1;
    $('[data-cnt="' + d + '"]').value = arqueo[d];
    refrescar();
  }));
  $$('[data-dec]').forEach((b) => b.addEventListener('click', () => {
    const d = b.dataset.dec;
    arqueo[d] = Math.max(0, (arqueo[d] || 0) - 1);
    $('[data-cnt="' + d + '"]').value = arqueo[d] || '';
    refrescar();
  }));
  $$('[data-cnt]').forEach((inp) => inp.addEventListener('input', () => {
    arqueo[inp.dataset.cnt] = Math.max(0, Math.round(parseMoney(inp.value)));
    refrescar();
  }));
  $('#arqMonedas').addEventListener('input', (e) => {
    arqueo.monedas = parseMoney(e.target.value);
    refrescar();
  });
  $('#arqOk').addEventListener('click', guardarCierre);
}

function guardarCierre() {
  const esperado = cajaEsperado();
  const contado = arqueoTotal();
  const cierre = {
    fecha: S.caja.fecha,
    hora: horaCorta(),
    apertura: Number(S.caja.apertura) || 0,
    ventasEfectivo: ventasEfectivo(),
    ventasTotal: suma(movsDe('venta')),
    egresosEfectivo: egresosEfectivo(),
    egresosTotal: suma(movsDe('egreso')),
    esperado,
    contado,
    diferencia: r2(contado - esperado),
    conteo: Object.assign({}, arqueo),
    movs: S.caja.movs.slice()
  };
  S.caja.cierres = S.caja.cierres || [];
  S.caja.cierres.push(cierre);
  S.caja.abierta = false;
  S.caja.movs = [];
  save();
  cerrarSheet();
  render();
  toast('Cierre guardado · ' + (Math.abs(cierre.diferencia) < 0.01 ? 'cuadra justo' : (cierre.diferencia > 0 ? 'sobra ' + fmt(cierre.diferencia) : 'falta ' + fmt(-cierre.diferencia))));
}

/* ---------- calculadora ---------- */
const CALC = { entry: '0', acc: null, op: null, fresh: true };

function calcVal() { const n = parseFloat(CALC.entry); return isFinite(n) ? n : 0; }

function calcReset() { CALC.entry = '0'; CALC.acc = null; CALC.op = null; CALC.fresh = true; }

function fmtEntry() {
  let e = CALC.entry;
  if (!e || e === '-') return '0';
  const neg = e.startsWith('-');
  if (neg) e = e.slice(1);
  const [i, dec] = e.split('.');
  const ii = nfInt.format(Number(i || '0'));
  return (neg ? '−' : '') + ii + (e.includes('.') ? ',' + (dec || '') : '');
}

function aplicar(a, b, op) {
  if (op === '+') return a + b;
  if (op === '−') return a - b;
  if (op === '×') return a * b;
  if (op === '÷') return b ? a / b : 0;
  return b;
}

function calcTecla(k) {
  if (/^\d$/.test(k)) {
    if (CALC.fresh || CALC.entry === '0') { CALC.entry = k; CALC.fresh = false; }
    else if (CALC.entry.replace(/[^\d]/g, '').length < 9) CALC.entry += k;
  } else if (k === '00') {
    if (CALC.fresh || CALC.entry === '0') { CALC.entry = '0'; CALC.fresh = false; }
    else if (CALC.entry.replace(/[^\d]/g, '').length < 8) CALC.entry += '00';
  } else if (k === ',') {
    if (CALC.fresh) { CALC.entry = '0.'; CALC.fresh = false; }
    else if (!CALC.entry.includes('.')) CALC.entry += '.';
  } else if (k === 'C') {
    calcReset();
  } else if (k === 'del') {
    if (CALC.fresh) { CALC.entry = '0'; }
    else {
      CALC.entry = CALC.entry.slice(0, -1);
      if (!CALC.entry || CALC.entry === '-') CALC.entry = '0';
    }
  } else if (k === '=') {
    if (CALC.acc !== null && CALC.op) {
      CALC.acc = r2(aplicar(CALC.acc, calcVal(), CALC.op));
      CALC.entry = String(CALC.acc);
    }
    CALC.op = null; CALC.acc = null; CALC.fresh = true;
  } else {
    const v = calcVal();
    if (CALC.acc === null) CALC.acc = v;
    else if (!CALC.fresh) CALC.acc = r2(aplicar(CALC.acc, v, CALC.op));
    CALC.op = k;
    CALC.fresh = true;
    CALC.entry = String(CALC.acc);
  }
  renderCalc();
}

function listaTotal() { return r2(S.lista.items.reduce((a, i) => a + (Number(i.precio) || 0), 0)); }
function baseACobrar() { return S.lista.items.length ? listaTotal() : r2(calcVal()); }
function descuentoAplicado() { return r2(Math.min(Math.max(0, Number(S.lista.desc) || 0), baseACobrar())); }
function montoACobrar() { return r2(Math.max(0, baseACobrar() - descuentoAplicado())); }

function listaAgregar(precio, nota, prodId) {
  const p = r2(precio);
  if (!p) { toast('Poné un monto'); return; }
  S.lista.items.push({ id: uid(), precio: p, nota: nota || '', prodId: prodId || null });
  if (prodId) {
    const prod = S.productos.find((x) => x.id === prodId);
    if (prod) prod.usos = (Number(prod.usos) || 0) + 1;
  }
  save();
  renderCalc();
}

function renderCalc() {
  $('#calcDisp').textContent = '$' + fmtEntry();
  const opLine = (CALC.acc !== null && CALC.op) ? numTxt(CALC.acc) + ' ' + CALC.op : '';
  $('#calcOpLine').textContent = opLine || '\u00A0';

  $('#calcAviso').hidden = S.caja.abierta;

  const chips = $('#calcProds');
  const prods = S.productos.slice()
    .sort((a, b) => (Number(b.usos) || 0) - (Number(a.usos) || 0) || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, 12);
  chips.innerHTML = prods.length
    ? prods.map((p) => `<button class="chip" data-add-prod="${p.id}">${esc(p.nombre)} <span class="precio">${fmt(p.precio)}</span></button>`).join('')
    : '<span class="muted small">Cargá tus productos en la pestaña Productos y después los tocás acá.</span>';

  const cont = $('#calcItems');
  if (!S.lista.items.length) {
    cont.innerHTML = '';
  } else {
    cont.innerHTML = S.lista.items.map((i) => `
      <div class="item">
        <button class="grow tagbtn" data-tag="${i.id}" style="border:0;background:none;text-align:left;font:inherit;padding:0;cursor:pointer">
          <div class="t1">${i.nota ? esc(i.nota) : '<span class="muted">＋ qué es</span>'}</div>
          <div class="t2">${fmt(i.precio)}</div>
        </button>
        <button class="x" data-del-item="${i.id}" aria-label="Sacar">✕</button>
      </div>`).join('');
  }

  const total = montoACobrar();
  const desc = descuentoAplicado();
  $('#calcTotal').textContent = fmt(total);
  $('#calcTotalL').textContent = desc
    ? 'Total ' + fmt(baseACobrar()) + ' − ' + fmt(desc)
    : 'Total a cobrar';
  const n = S.lista.items.length;
  $('#calcCount').textContent = n ? (n === 1 ? '1 cosa' : n + ' cosas') : 'lo que escribiste';
}

function cobrar(medio) {
  if (!S.caja.abierta) {
    toast('Primero abrí la caja');
    setTab('caja');
    return;
  }
  const total = montoACobrar();
  if (!total) { toast('Poné un monto o sumá algo'); return; }

  const desc = descuentoAplicado();
  const items = S.lista.items.length
    ? S.lista.items.slice()
    : [{ id: uid(), precio: total, nota: '' }];
  const nota = items.map((i) => i.nota).filter(Boolean).join(', ');

  S.caja.movs.push({ id: uid(), tipo: 'venta', monto: total, medio, nota, items, desc, hora: horaCorta() });
  S.lista.items = [];
  S.lista.desc = 0;
  calcReset();
  save();
  render();
  if (medio === 'efectivo') abrirVuelto(total);
  else toast('Venta cargada · ' + fmt(total));
}

function abrirVuelto(total) {
  const chips = [];
  chips.push({ label: 'Justo', val: total });
  [500, 1000, 2000, 5000, 10000, 20000].forEach((r) => {
    const v = Math.ceil(total / r) * r;
    if (v > total && !chips.some((c) => c.val === v)) chips.push({ label: fmt(v), val: v });
  });

  abrirSheet(`
    <h3>Vuelto</h3>
    <div class="vuelto-cobrado">Cobraste ${fmt(total)} en efectivo.</div>
    <label class="lbl" for="vPago">¿Con cuánto te paga?</label>
    <input class="input big" id="vPago" inputmode="numeric" placeholder="0" autocomplete="off">
    <div class="chips" id="vChips">
      ${chips.slice(0, 6).map((c) => '<button class="chip" data-pago="' + c.val + '">' + c.label + '</button>').join('')}
    </div>
    <div class="vuelto" id="vVuelto">$0</div>
    <div class="bills" id="vBills"></div>
    <button class="btn primary wide" data-close="1">Listo</button>
  `);

  const pintar = () => {
    const pago = parseMoney($('#vPago').value);
    const el = $('#vVuelto');
    const bills = $('#vBills');
    if (!pago) {
      el.textContent = fmt(0);
      el.classList.remove('neg');
      bills.innerHTML = '';
      return;
    }
    const v = r2(pago - total);
    if (v < 0) {
      el.textContent = fmt(-v);
      el.classList.add('neg');
      bills.innerHTML = '<span class="bill">Falta plata</span>';
      return;
    }
    el.classList.remove('neg');
    el.textContent = fmt(v);
    bills.innerHTML = v > 0
      ? billetesSugeridos(v).map((b) => '<span class="bill">' + (b.d === 'monedas' ? fmt(b.n) + ' en monedas' : fmt(b.d) + ' x ' + b.n) + '</span>').join('')
      : '<span class="bill">Justo, sin vuelto</span>';
  };

  $('#vPago').addEventListener('input', pintar);
  $('#vChips').addEventListener('click', (e) => {
    const v = e.target.dataset.pago;
    if (!v) return;
    $('#vPago').value = numTxt(v);
    pintar();
  });
}

function billetesSugeridos(monto) {
  let resto = Math.round(monto);
  const out = [];
  [20000, 10000, 2000, 1000, 500, 200, 100, 50, 20, 10].forEach((d) => {
    const n = Math.floor(resto / d);
    if (n > 0) { out.push({ d, n }); resto -= n * d; }
  });
  if (resto > 0) out.push({ d: 'monedas', n: resto });
  return out;
}

/* ---------- descuento ---------- */
const DESC_ATAJOS = [500, 1000, 2000, 5000];

function descAtajos() {
  const usos = S.lista.descUsos || {};
  const salida = Object.keys(usos)
    .map((k) => ({ m: Number(k) || 0, n: Number(usos[k]) || 0 }))
    .filter((x) => x.m > 0 && x.n > 0)
    .sort((a, b) => b.n - a.n || a.m - b.m)
    .map((x) => x.m)
    .slice(0, 4);
  DESC_ATAJOS.forEach((m) => { if (salida.length < 4 && salida.indexOf(m) < 0) salida.push(m); });
  return salida.slice(0, 4);
}

function setDescuento(m) {
  S.lista.desc = r2(Math.min(Math.max(Number(m) || 0, 0), baseACobrar()));
  save();
  renderCalc();
}

function abrirDescuento() {
  const base = baseACobrar();
  if (!base) { toast('Poné un monto o sumá algo'); return; }
  const desc = descuentoAplicado();

  abrirSheet(`
    <h3>Descuento</h3>
    <div class="desc-total"><span>Total</span><b>${fmt(base)}</b></div>
    <label class="lbl" for="dDesc">Descontás</label>
    <input class="input big" id="dDesc" inputmode="numeric" placeholder="0" value="${desc ? numTxt(desc) : ''}" autocomplete="off">
    <div class="chips" id="dChips">
      ${descAtajos().map((m) => '<button class="chip" data-desc="' + m + '">' + fmt(m) + '</button>').join('')}
    </div>
    <label class="lbl" for="dCobro">Cobrás</label>
    <input class="input big" id="dCobro" inputmode="numeric" value="${numTxt(r2(base - desc))}" autocomplete="off">
    <p class="muted small">Cambiás uno y el otro se acomoda solo.</p>
    <button class="btn primary wide" id="dOk">Listo</button>
    <button class="btn ghost wide" id="dQuitar">Sin descuento</button>
  `);

  const dDesc = $('#dDesc');
  const dCobro = $('#dCobro');

  dDesc.addEventListener('input', () => {
    const d = Math.min(parseMoney(dDesc.value), base);
    dCobro.value = numTxt(r2(base - d));
    setDescuento(d);
  });
  dCobro.addEventListener('input', () => {
    const c = Math.min(parseMoney(dCobro.value), base);
    const d = r2(base - c);
    dDesc.value = d ? numTxt(d) : '';
    setDescuento(d);
  });
  $('#dChips').addEventListener('click', (e) => {
    const v = e.target.dataset.desc;
    if (!v) return;
    const d = Math.min(Number(v), base);
    dDesc.value = numTxt(d);
    dCobro.value = numTxt(r2(base - d));
    setDescuento(d);
  });
  $('#dOk').addEventListener('click', () => {
    const d = descuentoAplicado();
    if (d) {
      const k = Math.round(d);
      S.lista.descUsos[k] = (Number(S.lista.descUsos[k]) || 0) + 1;
    }
    save();
    cerrarSheet();
    renderCalc();
  });
  $('#dQuitar').addEventListener('click', () => {
    S.lista.desc = 0;
    save();
    cerrarSheet();
    renderCalc();
  });
}

/* ---------- elegir qué es cada monto ---------- */
function elegirProducto(itemId) {
  const item = S.lista.items.find((i) => i.id === itemId);
  if (!item) return;

  abrirSheet(`
    <h3>¿Qué es este monto?</h3>
    <input class="input" id="epBuscar" placeholder="Buscar o escribir el nombre" value="${esc(item.nota || '')}" autocomplete="off">
    <div class="chips" id="epProds"></div>
    <div class="row2">
      <button class="btn ghost" data-close="1">Cancelar</button>
      <button class="btn primary" id="epOk">Guardar</button>
    </div>
  `);

  const pintar = (todos) => {
    const q = todos ? '' : ($('#epBuscar').value || '').trim().toLowerCase();
    const list = S.productos
      .filter((p) => !q || p.nombre.toLowerCase().includes(q))
      .slice(0, 20);
    $('#epProds').innerHTML = list.length
      ? list.map((p) => `<button class="chip" data-ep="${p.id}">${esc(p.nombre)}</button>`).join('')
      : '<span class="muted small">No hay productos con ese nombre. Escribilo y tocá Guardar.</span>';
  };
  pintar(true);

  $('#epBuscar').addEventListener('input', () => pintar(false));
  $('#epProds').addEventListener('click', (e) => {
    const id = e.target.dataset.ep;
    if (!id) return;
    const p = S.productos.find((x) => x.id === id);
    if (!p) return;
    item.nota = p.nombre;
    item.prodId = p.id;
    p.usos = (Number(p.usos) || 0) + 1;
    save(); cerrarSheet(); renderCalc();
    toast(p.nombre);
  });
  $('#epOk').addEventListener('click', () => {
    item.nota = ($('#epBuscar').value || '').trim();
    item.prodId = null;
    save(); cerrarSheet(); renderCalc();
  });
}

/* ---------- productos + fotos ---------- */
const DBNAME = 'negocio-fotos';
let dbPromise = null;
const fotoURL = new Map();

function db() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((res, rej) => {
    const r = indexedDB.open(DBNAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('fotos'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbPromise;
}
function fotoPut(id, blob) {
  return db().then((d) => new Promise((res, rej) => {
    const tx = d.transaction('fotos', 'readwrite');
    tx.objectStore('fotos').put(blob, id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  }));
}
function fotoGet(id) {
  return db().then((d) => new Promise((res) => {
    const tx = d.transaction('fotos', 'readonly');
    const rq = tx.objectStore('fotos').get(id);
    rq.onsuccess = () => res(rq.result || null);
    rq.onerror = () => res(null);
  })).catch(() => null);
}
function fotoDel(id) {
  fotoURL.delete(id);
  return db().then((d) => new Promise((res) => {
    const tx = d.transaction('fotos', 'readwrite');
    tx.objectStore('fotos').delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
  })).catch(() => {});
}

async function achicar(file) {
  try {
    const bmp = await createImageBitmap(file);
    const max = 900;
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * s));
    const h = Math.max(1, Math.round(bmp.height * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.72));
    return blob || file;
  } catch (e) {
    return file;
  }
}

function productosFiltrados() {
  const q = ($('#prodBuscar').value || '').trim().toLowerCase();
  const list = S.productos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!q) return list;
  return list.filter((p) => p.nombre.toLowerCase().includes(q));
}

async function pintarFotos(scope) {
  const slots = Array.from(scope.querySelectorAll('[data-foto]'));
  for (const slot of slots) {
    const id = slot.dataset.foto;
    let url = fotoURL.get(id);
    if (!url) {
      const blob = await fotoGet(id);
      if (!blob) continue;
      url = URL.createObjectURL(blob);
      fotoURL.set(id, url);
    }
    const img = document.createElement('img');
    img.className = slot.className;
    img.src = url;
    img.alt = '';
    slot.replaceWith(img);
  }
}

async function renderProductos() {
  const list = productosFiltrados();
  const cont = $('#prodList');
  $('#prodVacio').hidden = S.productos.length > 0;

  if (!list.length) {
    cont.innerHTML = S.productos.length ? '<div class="empty">No hay nada con ese nombre.</div>' : '';
    return;
  }

  cont.innerHTML = list.map((p) => `
    <div class="item" data-prod="${p.id}">
      ${p.tieneFoto ? `<span class="thumb ph" data-foto="${p.id}">${esc((p.nombre || '?').trim().charAt(0).toUpperCase())}</span>` : `<span class="thumb ph">${esc((p.nombre || '?').trim().charAt(0).toUpperCase())}</span>`}
      <button class="grow" data-edit-prod="${p.id}" style="border:0;background:none;text-align:left;font:inherit;padding:0;cursor:pointer">
        <div class="t1">${esc(p.nombre)}</div>
        <div class="t2">${fmt(p.precio)}</div>
      </button>
      <button class="btn green sm" data-add-prod="${p.id}" aria-label="Sumar a la lista">＋</button>
    </div>`).join('');

  pintarFotos(cont);
}

let fotoPendiente = null;

function sheetProducto(id) {
  const p = id ? S.productos.find((x) => x.id === id) : null;
  fotoPendiente = null;
  abrirSheet(`
    <h3>${p ? 'Editar producto' : 'Nuevo producto'}</h3>
    <label class="lbl" for="pNombre">Nombre</label>
    <input class="input" id="pNombre" autocomplete="off" value="${p ? esc(p.nombre) : ''}" placeholder="Ej: Coca 1,5 L">
    <label class="lbl" for="pPrecio">Precio</label>
    <input class="input big" id="pPrecio" inputmode="numeric" autocomplete="off" value="${p ? numTxt(p.precio) : ''}" placeholder="0">
    <label class="lbl">Foto (opcional)</label>
    <div class="add-row" style="align-items:center">
      <span class="thumb ph" id="pFotoPrev">Foto</span>
      <button class="btn ghost sm" id="pFotoBtn">Sacar foto</button>
      ${p && p.tieneFoto ? '<button class="btn ghost sm" id="pFotoQuitar">Quitar</button>' : ''}
    </div>
    <div class="row2">
      <button class="btn ghost" data-close="1">Cancelar</button>
      <button class="btn primary" id="pOk">Guardar</button>
    </div>
    ${p ? '<button class="btn red wide" id="pDel">Eliminar producto</button>' : ''}
  `);

  if (p && p.tieneFoto) {
    fotoGet(p.id).then((blob) => {
      if (!blob) return;
      let url = fotoURL.get(p.id);
      if (!url) { url = URL.createObjectURL(blob); fotoURL.set(p.id, url); }
      const prev = $('#pFotoPrev');
      if (!prev) return;
      const img = document.createElement('img');
      img.className = 'thumb'; img.src = url; img.id = 'pFotoPrev';
      prev.replaceWith(img);
    });
  }

  $('#pFotoBtn').addEventListener('click', () => { $('#fotoInput').click(); });
  if ($('#pFotoQuitar')) $('#pFotoQuitar').addEventListener('click', () => { fotoPendiente = 'quitar'; toast('Se quita al guardar'); });

  $('#pOk').addEventListener('click', async () => {
    const nombre = $('#pNombre').value.trim();
    const precio = parseMoney($('#pPrecio').value);
    if (!nombre) { toast('Falta el nombre'); return; }
    if (!precio) { toast('Falta el precio'); return; }
    if (p) {
      p.nombre = nombre; p.precio = precio;
      if (fotoPendiente === 'quitar') { p.tieneFoto = false; await fotoDel(p.id); }
      else if (fotoPendiente) { await fotoPut(p.id, fotoPendiente); p.tieneFoto = true; fotoURL.delete(p.id); }
    } else {
      const nuevo = { id: uid(), nombre, precio, tieneFoto: false, usos: 0 };
      if (fotoPendiente && fotoPendiente !== 'quitar') { await fotoPut(nuevo.id, fotoPendiente); nuevo.tieneFoto = true; }
      S.productos.push(nuevo);
    }
    fotoPendiente = null;
    save(); cerrarSheet(); renderProductos(); renderCalc();
    toast('Guardado');
  });

  if ($('#pDel')) $('#pDel').addEventListener('click', async () => {
    S.productos = S.productos.filter((x) => x.id !== p.id);
    await fotoDel(p.id);
    save(); cerrarSheet(); renderProductos(); renderCalc();
    toast('Producto eliminado');
  });
}

/* ---------- turno ---------- */
let SEG = 'faltantes';

function renderTurno() {
  $$('#turnoSeg .seg-b').forEach((b) => b.classList.toggle('on', b.dataset.seg === SEG));
  $('#seg-faltantes').hidden = SEG !== 'faltantes';
  $('#seg-checklist').hidden = SEG !== 'checklist';
  $('#seg-notas').hidden = SEG !== 'notas';

  if (SEG === 'faltantes') {
    const c = $('#falList');
    if (!S.faltantes.length) {
      c.innerHTML = '<div class="empty">Anotá lo que está por acabarse y copiás la lista con un toque.</div>';
    } else {
      c.innerHTML = S.faltantes.map((f) => `
        <div class="item ${f.pedido ? 'off' : ''}">
          <input class="chk" type="checkbox" data-fal-chk="${f.id}" ${f.pedido ? 'checked' : ''} aria-label="Ya pedido">
          <div class="grow">
            <div class="t1">${esc(f.nombre)}</div>
            ${f.nota ? '<div class="t2">' + esc(f.nota) + '</div>' : ''}
          </div>
          <button class="x" data-fal-del="${f.id}" aria-label="Borrar">✕</button>
        </div>`).join('');
    }
  }

  if (SEG === 'checklist') {
    const c = $('#chkList');
    if (!S.checklist.length) {
      c.innerHTML = '<div class="empty">Agregá las tareas del turno con su horario.</div>';
    } else {
      const orden = S.checklist.slice().sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
      c.innerHTML = orden.map((t) => `
        <div class="item ${t.hecho ? 'off' : ''}">
          <input class="chk" type="checkbox" data-chk="${t.id}" ${t.hecho ? 'checked' : ''} aria-label="Hecho">
          <div class="grow" data-chk-edit="${t.id}">
            <div class="t1">${esc(t.texto)}</div>
            <div class="t2">${t.hora || 'sin hora'}</div>
          </div>
          <button class="x" data-chk-edit="${t.id}" aria-label="Editar">✎</button>
        </div>`).join('');
    }
  }

  if (SEG === 'notas') {
    const ta = $('#notas');
    if (ta.value !== S.notas) ta.value = S.notas;
    $('#notasEstado').textContent = S.notasGuardado
      ? 'Guardado ' + fechaCorta(S.notasGuardado.fecha) + ' ' + S.notasGuardado.hora
      : 'Se guarda solo';
  }
}

function sheetChecklist(id) {
  const t = id ? S.checklist.find((x) => x.id === id) : null;
  abrirSheet(`
    <h3>${t ? 'Editar tarea' : 'Nueva tarea'}</h3>
    <label class="lbl" for="cHora">Hora</label>
    <input class="input" id="cHora" type="time" value="${t ? esc(t.hora || '') : '09:00'}">
    <label class="lbl" for="cTexto">Tarea</label>
    <input class="input" id="cTexto" autocomplete="off" value="${t ? esc(t.texto) : ''}" placeholder="Ej: reponer la heladera">
    <div class="row2">
      <button class="btn ghost" data-close="1">Cancelar</button>
      <button class="btn primary" id="cOk">Guardar</button>
    </div>
    ${t ? '<button class="btn red wide" id="cDel">Eliminar tarea</button>' : ''}
  `);
  $('#cOk').addEventListener('click', () => {
    const texto = $('#cTexto').value.trim();
    if (!texto) { toast('Falta la tarea'); return; }
    const hora = $('#cHora').value;
    if (t) { t.texto = texto; t.hora = hora; }
    else S.checklist.push({ id: uid(), texto, hora, hecho: false });
    save(); cerrarSheet(); renderTurno();
  });
  if ($('#cDel')) $('#cDel').addEventListener('click', () => {
    S.checklist = S.checklist.filter((x) => x.id !== t.id);
    save(); cerrarSheet(); renderTurno();
  });
}

function textoFaltantes() {
  const pend = S.faltantes.filter((f) => !f.pedido);
  const lista = (pend.length ? pend : S.faltantes);
  if (!lista.length) return 'Faltantes: no hay nada anotado.';
  return 'Faltantes para reponer (' + fechaCorta(fechaISO()) + '):\n' + lista.map((f) => '• ' + f.nombre + (f.nota ? ' (' + f.nota + ')' : '')).join('\n');
}

/* ---------- cómo se usa ---------- */
function abrirAyuda() {
  abrirSheet(`
    <h3>Cómo se usa</h3>
    <ol class="pasos">
      <li><p><b>Abrí la caja</b> con la plata del arranque.</p></li>
      <li><p><b>Cada venta:</b> tocás “＋ Nueva venta”, escribís el monto o tocás el producto, y “Cobrar efectivo”. Ahí te dice el vuelto.</p></li>
      <li><p><b>Si hacés un descuento:</b> tocás “Descuento”, ponés cuánto descontás (o cuánto cobrás) y el total y el vuelto se acomodan solos.</p></li>
      <li><p><b>Al final del día:</b> tocás “Cerrar caja”, contás los billetes y te dice si falta o sobra.</p></li>
    </ol>
    <p class="muted small">La calculadora también hace cuentas sueltas: sumás, restás, multiplicás y dividís sin que quede nada en la caja.</p>
    <button class="btn primary wide" data-close="1">Entendido</button>
  `);
}

/* ---------- datos y respaldo ---------- */
function sheetDatos() {
  abrirSheet(`
    <h3>Datos de la app</h3>
    <p class="muted small">Todo queda guardado en este teléfono, sin internet. Si cambiás de teléfono, copiá el respaldo y pegalo en el nuevo.</p>
    <button class="btn ghost wide" id="dTutorial">Cómo se usa</button>
    <button class="btn ghost wide" id="dCopiar">Copiar respaldo</button>
    <label class="lbl" for="dTexto">Restaurar desde un respaldo</label>
    <textarea class="textarea" id="dTexto" style="min-height:110px" placeholder="Pegá acá el respaldo y tocá Restaurar"></textarea>
    <button class="btn primary wide" id="dRestaurar">Restaurar</button>
    <button class="btn red wide" id="dBorrar">Borrar todo</button>
    <button class="btn ghost wide" data-close="1">Cerrar</button>
  `);
  $('#dTutorial').addEventListener('click', () => { cerrarSheet(); abrirAyuda(); });
  $('#dCopiar').addEventListener('click', () => copiar(JSON.stringify(S), 'Respaldo copiado'));
  $('#dRestaurar').addEventListener('click', () => {
    const txt = $('#dTexto').value.trim();
    if (!txt) { toast('Pegá el respaldo'); return; }
    try {
      const d = JSON.parse(txt);
      if (!d || typeof d !== 'object' || !d.caja) throw new Error('formato');
      S = Object.assign(defaultState(), d);
      if (!S.lista) S.lista = { items: [], hist: [] };
      save(); cerrarSheet(); render();
      toast('Restaurado');
    } catch (e) { toast('Ese respaldo no se entiende'); }
  });
  $('#dBorrar').addEventListener('click', () => {
    if (!confirm('¿Borrar todos los datos de la app? No se puede deshacer.')) return;
    S = defaultState();
    localStorage.removeItem(KEY);
    save(); cerrarSheet(); render();
    toast('Datos borrados');
  });
}

/* ---------- eventos ---------- */
function init() {
  $$('.nav-b').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

  $('#btnAbrir').addEventListener('click', abrirCaja);
  $('#aperturaInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') abrirCaja(); });
  $('#aperturaChips').addEventListener('click', (e) => {
    const v = e.target.dataset.ap;
    if (v === undefined) return;
    $('#aperturaInput').value = v === '0' ? '0' : numTxt(v);
    $('#aperturaInput').focus();
  });
  $('#btnVenta').addEventListener('click', () => { setTab('calc'); });
  $('#btnIrCaja').addEventListener('click', () => setTab('caja'));
  $('#btnEgreso').addEventListener('click', sheetEgreso);
  $('#btnCerrar').addEventListener('click', abrirCierre);
  $('#btnDatos').addEventListener('click', sheetDatos);

  $('#movs').addEventListener('click', (e) => {
    const id = e.target.dataset.delMov;
    if (!id) return;
    S.caja.movs = S.caja.movs.filter((m) => m.id !== id);
    save(); render();
  });

  /* calculadora */
  $('#calcKeys').addEventListener('click', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    calcTecla(k);
  });
  $('#btnSumar').addEventListener('click', () => {
    const v = calcVal();
    if (!v) { toast('Escribí un monto'); return; }
    listaAgregar(v, '', null);
    calcReset();
    renderCalc();
    toast('Sumado a la lista');
  });
  $('#calcItems').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del-item]');
    if (del) {
      S.lista.items = S.lista.items.filter((i) => i.id !== del.dataset.delItem);
      save(); renderCalc();
      return;
    }
    const tag = e.target.closest('[data-tag]');
    if (tag) elegirProducto(tag.dataset.tag);
  });
  $('#calcProds').addEventListener('click', (e) => {
    const id = e.target.closest('[data-add-prod]') && e.target.closest('[data-add-prod]').dataset.addProd;
    if (!id) return;
    const p = S.productos.find((x) => x.id === id);
    if (!p) return;
    listaAgregar(p.precio, p.nombre, p.id);
    toast(p.nombre + ' · ' + fmt(p.precio));
  });
  $('#btnCobrarEf').addEventListener('click', () => cobrar('efectivo'));
  $('#btnCobrarTr').addEventListener('click', () => cobrar('transferencia'));
  $('#btnDesc').addEventListener('click', abrirDescuento);
  $('#btnVaciar').addEventListener('click', () => {
    if (!S.lista.items.length) { S.lista.desc = 0; calcReset(); renderCalc(); return; }
    if (!confirm('¿Vaciar la lista?')) return;
    S.lista.items = [];
    S.lista.desc = 0;
    calcReset();
    save(); renderCalc();
  });

  /* productos */
  $('#btnProdNuevo').addEventListener('click', () => sheetProducto(null));
  $('#prodBuscar').addEventListener('input', () => renderProductos());
  $('#prodList').addEventListener('click', (e) => {
    const add = e.target.closest('[data-add-prod]');
    if (add) {
      const p = S.productos.find((x) => x.id === add.dataset.addProd);
      if (!p) return;
      listaAgregar(p.precio, p.nombre, p.id);
      toast(p.nombre + ' sumado');
      return;
    }
    const ed = e.target.closest('[data-edit-prod]');
    if (ed) { sheetProducto(ed.dataset.editProd); return; }
    const row = e.target.closest('[data-prod]');
    if (row) sheetProducto(row.dataset.prod);
  });

  /* turno */
  $('#turnoSeg').addEventListener('click', (e) => {
    const s = e.target.dataset.seg;
    if (!s) return;
    SEG = s; renderTurno();
  });

  $('#btnFalAdd').addEventListener('click', () => {
    const nombre = $('#falInput').value.trim();
    if (!nombre) { toast('Escribí qué falta'); return; }
    S.faltantes.push({ id: uid(), nombre, nota: '', pedido: false });
    $('#falInput').value = '';
    save(); renderTurno();
  });
  $('#falInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnFalAdd').click(); });
  $('#falList').addEventListener('click', (e) => {
    const chk = e.target.dataset.falChk;
    if (chk) {
      const f = S.faltantes.find((x) => x.id === chk);
      if (f) { f.pedido = e.target.checked; save(); renderTurno(); }
      return;
    }
    const del = e.target.dataset.falDel;
    if (del) { S.faltantes = S.faltantes.filter((x) => x.id !== del); save(); renderTurno(); }
  });
  $('#btnFalCopiar').addEventListener('click', () => copiar(textoFaltantes(), 'Lista copiada'));

  $('#btnChkAdd').addEventListener('click', () => {
    const texto = $('#chkInput').value.trim();
    if (!texto) { toast('Escribí la tarea'); return; }
    S.checklist.push({ id: uid(), texto, hora: $('#chkHora').value, hecho: false });
    $('#chkInput').value = '';
    save(); renderTurno();
  });
  $('#chkInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnChkAdd').click(); });
  $('#chkList').addEventListener('click', (e) => {
    const chk = e.target.dataset.chk;
    if (chk && e.target.type === 'checkbox') {
      const t = S.checklist.find((x) => x.id === chk);
      if (t) { t.hecho = e.target.checked; save(); renderTurno(); }
      return;
    }
    const ed = e.target.dataset.chkEdit;
    if (ed) sheetChecklist(ed);
  });
  $('#btnChkReset').addEventListener('click', () => {
    S.checklist.forEach((t) => { t.hecho = false; });
    save(); renderTurno();
    toast('Checklist lista para el próximo turno');
  });

  let notaTimer = null;
  $('#notas').addEventListener('input', (e) => {
    S.notas = e.target.value;
    clearTimeout(notaTimer);
    notaTimer = setTimeout(() => {
      S.notasGuardado = { fecha: fechaISO(), hora: horaCorta() };
      save();
      $('#notasEstado').textContent = 'Guardado ' + fechaCorta(S.notasGuardado.fecha) + ' ' + S.notasGuardado.hora;
    }, 350);
  });
  $('#btnNotasCopiar').addEventListener('click', () => copiar(S.notas || 'Sin notas.', 'Notas copiadas'));

  $('#fotoInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const blob = await achicar(file);
    fotoPendiente = blob;
    const prev = $('#pFotoPrev');
    if (prev) {
      const url = URL.createObjectURL(blob);
      const img = document.createElement('img');
      img.className = 'thumb'; img.src = url; img.id = 'pFotoPrev';
      prev.replaceWith(img);
    }
    toast('Foto lista');
  });

  $('#sheetBg').addEventListener('click', cerrarSheet);
  document.addEventListener('click', (e) => {
    if (e.target.dataset && e.target.dataset.close) cerrarSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cerrarSheet();
  });

  // día nuevo: si la caja quedó cerrada de otro día, pasa a hoy
  if (!S.caja.abierta && S.caja.fecha !== fechaISO()) {
    S.caja.fecha = fechaISO();
    save();
  }

  setTab('caja');

  const forzado = new URLSearchParams(location.search).get('onb') === '1';
  let visto = false;
  try { visto = !!localStorage.getItem(ONB_KEY); } catch (e) { visto = true; }
  if (forzado || !visto) {
    if (!forzado) { try { localStorage.setItem(ONB_KEY, '1'); } catch (e) { /* nada */ } }
    abrirAyuda();
  }
}

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((r) => r.update()).catch((e) => console.warn('SW', e));
  });
}

document.addEventListener('DOMContentLoaded', init);
