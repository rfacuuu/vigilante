'use strict';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const KEY = 'negocio-caja-v1';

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
  toast._t = setTimeout(() => { t.hidden = true; }, 2200);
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
    v: 1,
    caja: { fecha: fechaISO(), abierta: false, apertura: 0, movs: [], cierres: [] },
    calc: { items: [], hist: [] },
    productos: [],
    vuelto: { total: '', pago: '' },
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
    return Object.assign(base, d, {
      caja: Object.assign(base.caja, d.caja || {}),
      calc: Object.assign(base.calc, d.calc || {}),
      vuelto: Object.assign(base.vuelto, d.vuelto || {})
    });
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
  if (TAB === 'vuelto') renderVuelto();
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
function cajaEsperado() { return (Number(S.caja.apertura) || 0) + ventasEfectivo() - egresosEfectivo(); }

function renderCaja() {
  const abierta = S.caja.abierta;
  $('#cajaAbierta').hidden = !abierta;
  $('#cajaCerrada').hidden = abierta;

  if (!abierta) {
    $('#aperturaInput').value = S.caja.apertura ? String(S.caja.apertura) : '';
    renderCierres();
    return;
  }

  const ventas = movsDe('venta');
  const egresos = movsDe('egreso');
  $('#kApertura').textContent = fmt(S.caja.apertura);
  $('#kVentas').textContent = fmt(suma(ventas));
  $('#kVentasDet').textContent = ventas.length + (ventas.length === 1 ? ' operación' : ' operaciones');
  $('#kEgresos').textContent = fmt(suma(egresos));
  $('#kEsperado').textContent = fmt(cajaEsperado());

  const cont = $('#movs');
  const movs = S.caja.movs.slice().reverse();
  if (!movs.length) {
    cont.innerHTML = '<div class="empty">Todavía no hay movimientos. Cargá la primera venta con “+ Venta”.</div>';
  } else {
    cont.innerHTML = movs.map((m) => `
      <div class="item ${m.tipo === 'venta' ? 'sale' : 'out'}">
        <div class="grow">
          <div class="t1">${m.tipo === 'venta' ? 'Venta' : 'Egreso'}${m.nota ? ' · ' + esc(m.nota) : ''}</div>
          <div class="t2">${m.hora} · ${m.medio === 'efectivo' ? 'Efectivo' : 'Transferencia'}</div>
        </div>
        <div class="amt">${m.tipo === 'venta' ? '' : '−'}${fmt(m.monto)}</div>
        <button class="x" data-del-mov="${m.id}" aria-label="Borrar movimiento">✕</button>
      </div>`).join('');
  }

  const hoy = S.caja.cierres.filter((c) => c.fecha === S.caja.fecha);
  $('#cierresHoy').innerHTML = hoy.length
    ? '<h3 class="h3">Cierre de hoy</h3>' + hoy.map(cierreHTML).join('')
    : '';
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function cierreHTML(c) {
  const dif = c.contado - c.esperado;
  const clase = Math.abs(dif) < 0.01 ? 'ok' : 'bad';
  const txt = Math.abs(dif) < 0.01 ? 'Cuadra justo' : (dif > 0 ? 'Sobra ' + fmt(dif) : 'Falta ' + fmt(-dif));
  return `<div class="card">
    <div class="t2 muted">${fechaCorta(c.fecha)} · cerrada ${c.hora}</div>
    <div class="arq-total"><span>Contado</span><span>${fmt(c.contado)}</span></div>
    <div class="t2 muted">Esperado ${fmt(c.esperado)} · apertura ${fmt(c.apertura)} · ventas efectivo ${fmt(c.ventasEfectivo)} · egresos ${fmt(c.egresosEfectivo)}</div>
    <div class="dif ${clase}"><span>Diferencia</span><span>${txt}</span></div>
  </div>`;
}

function renderCierres() {
  const cont = $('#cierresPrevios');
  const prev = S.caja.cierres.slice().reverse().slice(0, 8);
  if (!prev.length) { cont.innerHTML = ''; return; }
  cont.innerHTML = '<h3 class="h3">Cierres guardados</h3>' + prev.map(cierreHTML).join('');
}

function abrirCaja() {
  const monto = parseMoney($('#aperturaInput').value);
  S.caja = { fecha: fechaISO(), abierta: true, apertura: monto, movs: [], cierres: S.caja.cierres || [] };
  save();
  render();
  toast('Caja abierta');
}

function sheetMovimiento(tipo) {
  abrirSheet(`
    <h3>${tipo === 'venta' ? 'Nueva venta' : 'Nuevo egreso'}</h3>
    <label class="lbl" for="mvMonto">Monto</label>
    <input class="input big" id="mvMonto" inputmode="decimal" placeholder="0" autocomplete="off">
    <label class="lbl" for="mvNota">${tipo === 'venta' ? 'Qué se vendió (opcional)' : 'En qué se fue (opcional)'}</label>
    <input class="input" id="mvNota" autocomplete="off" placeholder="${tipo === 'venta' ? 'Ej: dos cervezas' : 'Ej: hielo'}">
    <label class="lbl">Cómo</label>
    <div class="chips" id="mvMedio">
      <button class="chip on" data-medio="efectivo">Efectivo</button>
      <button class="chip" data-medio="transferencia">Transferencia</button>
    </div>
    <div class="row2">
      <button class="btn ghost" data-close="1">Cancelar</button>
      <button class="btn ${tipo === 'venta' ? 'green' : 'red'}" id="mvOk">${tipo === 'venta' ? 'Cargar venta' : 'Cargar egreso'}</button>
    </div>
  `);
  let medio = 'efectivo';
  $$('#mvMedio .chip').forEach((c) => c.addEventListener('click', () => {
    medio = c.dataset.medio;
    $$('#mvMedio .chip').forEach((x) => x.classList.toggle('on', x === c));
    $$('#mvMedio .chip').forEach((x) => { x.style.background = x.classList.contains('on') ? 'var(--primary)' : '#fff'; x.style.color = x.classList.contains('on') ? '#fff' : 'var(--ink)'; });
  }));
  $('#mvMonto').focus();
  $('#mvOk').addEventListener('click', () => {
    const monto = parseMoney($('#mvMonto').value);
    if (!monto) { toast('Poné un monto'); return; }
    S.caja.movs.push({ id: uid(), tipo, monto, medio, nota: $('#mvNota').value.trim(), hora: horaCorta() });
    save(); cerrarSheet(); render();
    toast(tipo === 'venta' ? 'Venta cargada' : 'Egreso cargado');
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
  return t;
}

function renderCierreSheet() {
  const esperado = cajaEsperado();
  const contado = arqueoTotal();
  const dif = contado - esperado;
  const clase = Math.abs(dif) < 0.01 ? 'ok' : 'bad';
  const txt = Math.abs(dif) < 0.01 ? 'Cuadra justo' : (dif > 0 ? 'Sobra ' + fmt(dif) : 'Falta ' + fmt(-dif));

  abrirSheet(`
    <h3>Cerrar caja y contar</h3>
    <div class="muted small">Efectivo esperado según los movimientos: <b>${fmt(esperado)}</b></div>
    <div style="margin-top:12px">
      ${BILLETES.map((d) => `
        <div class="arq-row">
          <span class="arq-den">${fmt(d)}</span>
          <div class="stepper">
            <button data-dec="${d}" aria-label="Restar">−</button>
            <input class="arq-in" data-cnt="${d}" inputmode="numeric" value="${arqueo[d] || ''}" placeholder="0">
            <button data-inc="${d}" aria-label="Sumar">+</button>
          </div>
          <span class="arq-sub" id="sub-${d}">${fmt(d * (arqueo[d] || 0))}</span>
        </div>`).join('')}
      <div class="arq-row">
        <span class="arq-den">Monedas</span>
        <input class="arq-in" id="arqMonedas" inputmode="decimal" value="${arqueo.monedas || ''}" placeholder="0" style="width:120px;flex:0 0 120px;text-align:left">
        <span class="arq-sub" style="flex:1">total en $</span>
      </div>
    </div>
    <div class="arq-total"><span>Contado</span><span id="arqTotal">${fmt(contado)}</span></div>
    <div class="dif ${clase}" id="arqDif"><span>Diferencia</span><span>${txt}</span></div>
    <div class="row2">
      <button class="btn ghost" data-close="1">Cancelar</button>
      <button class="btn primary" id="arqOk">Guardar cierre</button>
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
    diferencia: Math.round((contado - esperado) * 100) / 100,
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
  toast('Cierre guardado');
}

/* ---------- calculadora de compra ---------- */
function calcTotal() { return S.calc.items.reduce((a, i) => a + (Number(i.precio) || 0), 0); }

function renderCalc() {
  const total = calcTotal();
  $('#calcTotal').textContent = fmt(total);
  const n = S.calc.items.length;
  $('#calcCount').textContent = n === 1 ? '1 producto' : n + ' productos';

  const cont = $('#calcItems');
  if (!n) {
    cont.innerHTML = '<div class="empty">Escribí un precio y tocá “Sumar”. El total se va armando solo.</div>';
  } else {
    cont.innerHTML = S.calc.items.map((i) => `
      <div class="item">
        <div class="grow">
          <div class="t1">${fmt(i.precio)}</div>
          ${i.nota ? '<div class="t2">' + esc(i.nota) + '</div>' : ''}
        </div>
        <button class="x" data-del-item="${i.id}" aria-label="Sacar">✕</button>
      </div>`).join('');
  }

  const hist = $('#calcHist');
  if (!S.calc.hist.length) {
    hist.innerHTML = '<div class="empty">Cuando cobres una compra queda acá el total.</div>';
  } else {
    hist.innerHTML = S.calc.hist.slice().reverse().slice(0, 15).map((h) => `
      <div class="item">
        <div class="grow">
          <div class="t1">${fmt(h.total)}</div>
          <div class="t2">${fechaCorta(h.fecha)} · ${h.hora} · ${h.cantidad} ${h.cantidad === 1 ? 'producto' : 'productos'}</div>
        </div>
        <button class="x" data-hist="${h.id}" aria-label="Volver a usar" title="Volver a usar">↺</button>
      </div>`).join('');
  }
}

function calcAgregar(nota) {
  const v = parseMoney($('#calcInput').value);
  if (!v) { toast('Poné un precio'); return; }
  S.calc.items.push({ id: uid(), precio: v, nota: nota || '' });
  $('#calcInput').value = '';
  save(); renderCalc();
  $('#calcInput').focus();
}

function calcCobrar() {
  const total = calcTotal();
  if (!total) { toast('No hay nada sumado'); return; }
  S.calc.hist.push({ id: uid(), total, cantidad: S.calc.items.length, fecha: fechaISO(), hora: horaCorta() });
  if (S.calc.hist.length > 60) S.calc.hist = S.calc.hist.slice(-60);
  S.vuelto.total = numTxt(total);
  S.calc.items = [];
  save();
  setTab('vuelto');
  toast('Total ' + fmt(total) + ' · cargado en Vuelto');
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

async function renderProductos() {
  const list = productosFiltrados();
  const cont = $('#prodList');
  $('#prodVacio').hidden = S.productos.length > 0;

  if (!list.length) {
    cont.innerHTML = S.productos.length
      ? '<div class="empty">No hay nada con ese nombre.</div>'
      : '';
    return;
  }

  cont.innerHTML = list.map((p) => `
    <div class="item" data-prod="${p.id}">
      <span class="thumb ph" data-thumb="${p.id}">${esc((p.nombre || "?").trim().charAt(0).toUpperCase())}</span>
      <div class="grow">
        <div class="t1">${esc(p.nombre)}</div>
        <div class="t2">${fmt(p.precio)}</div>
      </div>
      <button class="x" data-edit-prod="${p.id}" aria-label="Editar">✎</button>
    </div>`).join('');

  for (const p of list) {
    if (!p.tieneFoto) continue;
    const slot = cont.querySelector('[data-thumb="' + p.id + '"]');
    if (!slot) continue;
    let url = fotoURL.get(p.id);
    if (!url) {
      const blob = await fotoGet(p.id);
      if (!blob) continue;
      url = URL.createObjectURL(blob);
      fotoURL.set(p.id, url);
    }
    const img = document.createElement('img');
    img.className = 'thumb';
    img.src = url;
    img.alt = p.nombre;
    slot.replaceWith(img);
  }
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
    <input class="input big" id="pPrecio" inputmode="decimal" autocomplete="off" value="${p ? p.precio : ''}" placeholder="0">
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
      img.className = 'thumb'; img.src = url; img.alt = p.nombre;
      prev.replaceWith(img);
      img.id = 'pFotoPrev';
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
      const nuevo = { id: uid(), nombre, precio, tieneFoto: false };
      if (fotoPendiente && fotoPendiente !== 'quitar') { await fotoPut(nuevo.id, fotoPendiente); nuevo.tieneFoto = true; }
      S.productos.push(nuevo);
    }
    fotoPendiente = null;
    save(); cerrarSheet(); renderProductos();
    toast('Guardado');
  });

  if ($('#pDel')) $('#pDel').addEventListener('click', async () => {
    S.productos = S.productos.filter((x) => x.id !== p.id);
    await fotoDel(p.id);
    save(); cerrarSheet(); renderProductos();
    toast('Producto eliminado');
  });
}

/* ---------- vuelto ---------- */
function vueltoCalc() {
  const total = parseMoney(S.vuelto.total);
  const pago = parseMoney(S.vuelto.pago);
  return { total, pago, vuelto: Math.round((pago - total) * 100) / 100 };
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

function pintarVuelto() {
  const { total, pago, vuelto } = vueltoCalc();
  const el = $('#vVuelto');
  const det = $('#vDetalle');
  const bills = $('#vBilletes');

  if (!pago) {
    el.classList.remove('neg');
    el.textContent = fmt(0);
    det.textContent = total ? 'Poné con cuánto te pagan.' : 'Poné el total y con cuánto te pagan.';
    bills.innerHTML = '';
    return;
  }
  if (vuelto < 0) {
    el.textContent = fmt(-vuelto);
    el.classList.add('neg');
    det.textContent = 'Falta plata: no alcanza con lo que te dieron.';
    bills.innerHTML = '';
    return;
  }
  el.classList.remove('neg');
  el.textContent = fmt(vuelto);
  det.textContent = total ? 'De ' + fmt(pago) + ' por ' + fmt(total) : '';
  bills.innerHTML = vuelto > 0
    ? billetesSugeridos(vuelto).map((b) => '<span class="bill">' + (b.d === 'monedas' ? fmt(b.n) + ' en monedas' : fmt(b.d) + ' x ' + b.n) + '</span>').join('')
    : '<span class="bill">Justo, sin vuelto</span>';
}

function renderVuelto() {
  $('#vTotal').value = S.vuelto.total || '';
  $('#vPago').value = S.vuelto.pago || '';
  const { total } = vueltoCalc();

  const chips = [];
  chips.push({ label: 'Justo', val: total });
  [500, 1000, 2000, 5000, 10000, 20000].forEach((r) => {
    const v = Math.ceil(total / r) * r;
    if (v > total && !chips.some((c) => c.val === v)) chips.push({ label: fmt(v), val: v });
  });
  $('#vChips').innerHTML = chips.filter((c) => c.val > 0).slice(0, 6)
    .map((c) => '<button class="chip" data-pago="' + c.val + '">' + c.label + '</button>').join('');

  pintarVuelto();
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

/* ---------- datos y respaldo ---------- */
function sheetDatos() {
  abrirSheet(`
    <h3>Datos de la app</h3>
    <p class="muted small">Todo queda guardado en este teléfono, sin internet. Si cambiás de teléfono, copiá el respaldo y pegalo en el nuevo.</p>
    <button class="btn ghost wide" id="dCopiar">Copiar respaldo</button>
    <label class="lbl" for="dTexto">Restaurar desde un respaldo</label>
    <textarea class="textarea" id="dTexto" style="min-height:120px" placeholder="Pegá acá el respaldo y tocá Restaurar"></textarea>
    <button class="btn primary wide" id="dRestaurar">Restaurar</button>
    <button class="btn ghost wide" id="dTutorial">Ver el tutorial de nuevo</button>
    <button class="btn red wide" id="dBorrar">Borrar todo</button>
    <button class="btn ghost wide" data-close="1">Cerrar</button>
  `);
  $('#dCopiar').addEventListener('click', () => copiar(JSON.stringify(S), 'Respaldo copiado'));
  $('#dTutorial').addEventListener('click', () => { cerrarSheet(); abrirTutorial(false); });
  $('#dRestaurar').addEventListener('click', () => {
    const txt = $('#dTexto').value.trim();
    if (!txt) { toast('Pegá el respaldo'); return; }
    try {
      const d = JSON.parse(txt);
      if (!d || typeof d !== 'object' || !d.caja) throw new Error('formato');
      S = Object.assign(defaultState(), d);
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

/* ---------- tutorial de bienvenida ---------- */
const ONB_KEY = 'negocio-onb-v1';

const ONB_ICONOS = {
  tienda: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.2V20h15.6v-9.8"/><path d="M2.8 10.2 4.7 4.3h14.6l1.9 5.9a2.9 2.9 0 0 1-5.8 0 2.9 2.9 0 0 1-5.8 0 2.9 2.9 0 0 1-5.8 0Z"/><path d="M9.6 20v-5.2h4.8V20"/></svg>',
  caja: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z"/><path d="M9.2 8.5h5.6M9.2 12.2h5.6"/></svg>',
  compra: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h2.2l2.2 10.3a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 1.95-1.55L21 8.2H6"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17.5" cy="20" r="1.3"/></svg>',
  prod: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12.4V4.2h8.2l9.3 9.3-8 8-9.5-9.1z"/><circle cx="7.6" cy="8.6" r="1.5"/></svg>',
  turno: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9.2 4.5V3.2h5.6v1.3"/><path d="M8.8 10.4h6.4M8.8 14h4.6"/></svg>'
};

const ONB_PANTALLAS = [
  {
    ico: 'tienda',
    t: 'Esta app es tu caja y tu turno',
    d: 'Acá llevás la plata del día y todo lo que pasa en el local. Anda sin internet y lo que cargás queda guardado en el teléfono.'
  },
  {
    ico: 'caja',
    t: 'La Caja',
    d: 'Abrís la caja con el efectivo del arranque y cargás cada venta o egreso. Al cerrar contás los billetes y la app te dice si falta o sobra.'
  },
  {
    ico: 'compra',
    t: 'Compra y vuelto',
    d: 'En Compra sumás los precios y ves el total. En Vuelto ponés cuánto te pagan y te dice cuánto devolver, con qué billetes.'
  },
  {
    ico: 'prod',
    t: 'Los productos',
    d: 'Cargás cada cosa con su precio y una foto. Después la tocás y se suma sola al total de la compra.'
  },
  {
    ico: 'turno',
    t: 'El turno',
    d: 'Anotá lo que falta reponer, tildá el checklist y dejá notas para el que entra después.'
  }
];

let onbIdx = 0;
let onbForzado = false;

function tutorialCorresponde() {
  const q = new URLSearchParams(location.search).get('onb');
  if (q === '1') return true;
  try { return !localStorage.getItem(ONB_KEY); } catch (e) { return false; }
}

function abrirTutorial(forzado) {
  onbIdx = 0;
  onbForzado = !!forzado;
  pintarTutorial();
  $('#onb').hidden = false;
  document.body.style.overflow = 'hidden';
}

function pintarTutorial() {
  const p = ONB_PANTALLAS[onbIdx];
  $('#onbStep').textContent = (onbIdx + 1) + ' de ' + ONB_PANTALLAS.length;
  $('#onbIco').innerHTML = ONB_ICONOS[p.ico] || '';
  $('#onbTitle').textContent = p.t;
  $('#onbText').textContent = p.d;
  $('#onbDots').innerHTML = ONB_PANTALLAS
    .map((_, i) => '<span class="onb-dot' + (i === onbIdx ? ' on' : '') + '"></span>').join('');
  $('#onbNext').textContent = onbIdx === ONB_PANTALLAS.length - 1 ? 'Listo' : 'Siguiente';
}

function cerrarTutorial(marcarVisto) {
  $('#onb').hidden = true;
  document.body.style.overflow = '';
  if (marcarVisto && !onbForzado) {
    try { localStorage.setItem(ONB_KEY, '1'); } catch (e) { /* sigue sin guardar */ }
  }
  onbIdx = 0;
}

function tutorialSiguiente() {
  if (onbIdx < ONB_PANTALLAS.length - 1) {
    onbIdx++;
    pintarTutorial();
    return;
  }
  cerrarTutorial(true);
}

/* ---------- eventos ---------- */
function init() {
  $$('.nav-b').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

  $('#btnAbrir').addEventListener('click', abrirCaja);
  $('#btnVenta').addEventListener('click', () => sheetMovimiento('venta'));
  $('#btnEgreso').addEventListener('click', () => sheetMovimiento('egreso'));
  $('#btnCerrar').addEventListener('click', abrirCierre);
  $('#btnDatos').addEventListener('click', sheetDatos);

  $('#movs').addEventListener('click', (e) => {
    const id = e.target.dataset.delMov;
    if (!id) return;
    S.caja.movs = S.caja.movs.filter((m) => m.id !== id);
    save(); render();
  });

  $('#btnCalcAdd').addEventListener('click', () => calcAgregar(''));
  $('#calcInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') calcAgregar(''); });
  $('#btnCalcCobrar').addEventListener('click', calcCobrar);
  $('#btnCalcVaciar').addEventListener('click', () => {
    if (!S.calc.items.length) return;
    if (!confirm('¿Vaciar la lista?')) return;
    S.calc.items = []; save(); renderCalc();
  });
  $('#calcItems').addEventListener('click', (e) => {
    const id = e.target.dataset.delItem;
    if (!id) return;
    S.calc.items = S.calc.items.filter((i) => i.id !== id);
    save(); renderCalc();
  });
  $('#calcHist').addEventListener('click', (e) => {
    const id = e.target.dataset.hist;
    if (!id) return;
    const h = S.calc.hist.find((x) => x.id === id);
    if (!h) return;
    $('#calcInput').value = h.total;
    toast('Total cargado');
  });

  $('#btnProdNuevo').addEventListener('click', () => sheetProducto(null));
  $('#prodBuscar').addEventListener('input', () => renderProductos());
  $('#prodList').addEventListener('click', (e) => {
    const ed = e.target.dataset.editProd;
    if (ed) { sheetProducto(ed); return; }
    const row = e.target.closest('[data-prod]');
    if (!row) return;
    const p = S.productos.find((x) => x.id === row.dataset.prod);
    if (!p) return;
    S.calc.items.push({ id: uid(), precio: p.precio, nota: p.nombre });
    save();
    toast(p.nombre + ' sumado al total');
  });

  ['vTotal', 'vPago'].forEach((id) => {
    $('#' + id).addEventListener('input', (e) => {
      S.vuelto[id === 'vTotal' ? 'total' : 'pago'] = e.target.value;
      save();
      pintarVuelto();
    });
  });
  $('#vChips').addEventListener('click', (e) => {
    const v = e.target.dataset.pago;
    if (!v) return;
    S.vuelto.pago = String(v);
    save(); renderVuelto();
  });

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
    if (e.key !== 'Escape') return;
    if (!$('#onb').hidden) { cerrarTutorial(true); return; }
    cerrarSheet();
  });

  $('#onbNext').addEventListener('click', tutorialSiguiente);
  $('#onbSkip').addEventListener('click', () => cerrarTutorial(true));

  // día nuevo: si la caja quedó cerrada de otro día, pasa a hoy
  if (!S.caja.abierta && S.caja.fecha !== fechaISO()) {
    S.caja.fecha = fechaISO();
    save();
  }

  setTab('caja');

  if (tutorialCorresponde()) {
    abrirTutorial(new URLSearchParams(location.search).get('onb') === '1');
  }
}

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
  });
}

document.addEventListener('DOMContentLoaded', init);
