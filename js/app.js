import { db, uid, modoDemo } from './db.js';
import { VAPID_PUBLIC_KEY, ADMIN_EMAIL } from './config.js';
import * as L from './logic.js';
import { CATEGORIAS_INICIALES, sugerirClave, normalizar } from './categorias.js';
import { PDF, aJpeg } from './pdf.js';

// ===================== Estado =====================
const S = {
  sesion: null,
  tarjetas: [], personas: [], compras: [], cuotas: [], estados: [], categorias: [], fijos: [], ajustes: {},
  validaciones: [], ingresos: [], cobros: [], prestamos: [], creditos: [], pagosCredito: [], creditoSel: null,
  cargos: [],                 // cuotas reales + cargos de gastos fijos (calculado)
  tab: 'resumen',
  mes: null,
  vistaGastos: 'compras',     // compras | fijos
  vistaQuien: 'persona',      // persona | tarjeta
  donut: 'tuyo',              // tuyo | todo
  abiertos: new Set(),        // personas/tarjetas expandidas en el resumen
  seleccionFijos: new Set(),
  filtro: { q: '', persona: '', tarjeta: '', categoria: '', mesPago: '', mesCompra: '', banco: '' },
};

// ===================== Utilidades =====================
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });
const soles = (n) => 'S/ ' + fmt.format(Number(n) || 0);
const dinero = (n, mon = 'PEN') => (mon === 'USD' ? 'US$ ' : 'S/ ') + fmt.format(Number(n) || 0);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const suma = (arr, f = (x) => x.monto) => r2(arr.reduce((a, x) => a + Number(f(x) || 0), 0));
const iniciales = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nombrePila = (n) => capital((n || '').split(/\s+/)[0].toLowerCase());
const nombreCorto = (n) => { const p = (n || '').split(/\s+/); return p[0] + (p[1] ? ' ' + p[1][0] + '.' : ''); };
const pct = (a, b) => (b ? Math.round((a - b) / b * 100) : null);
const pref = { get: (k) => { try { return localStorage.getItem('md-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('md-' + k, v); } catch {} } };

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); }
  catch { const ta = document.createElement('textarea'); ta.value = texto; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast('Mensaje copiado ✓');
}

const I = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  home: I('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  list: I('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>', 2.6),
  chart: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  more: I('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
  menu: I('<path d="M4 7h16M4 12h16M4 17h16"/>', 2.2),
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  people: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/>'),
  hand: I('<path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V11M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4.3 14a1.5 1.5 0 0 1 2.4-1.8L7 13"/>'),
  wallet: I('<path d="M3 7a2 2 0 0 1 2-2h12v4M3 7v10a2 2 0 0 0 2 2h14v-4M3 7h16a1 1 0 0 1 1 1v3h-4a2 2 0 0 0 0 4h4"/>'),
  coins: I('<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7M3 12v5c0 1.7 2.7 3 6 3 1.4 0 2.7-.2 3.7-.6"/><circle cx="17" cy="15" r="4"/>'),
  users: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M17 11l2 2 3.5-4"/>'),
  card: I('<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6.5 15h4"/>'),
  tag: I('<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>'),
  bank: I('<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>'),
  clip: I('<path d="M21 11.5l-8.5 8.5a5 5 0 0 1-7-7l9-9a3.3 3.3 0 0 1 4.7 4.7l-9 9a1.7 1.7 0 0 1-2.4-2.4l8.3-8.3"/>'),
  pdf: I('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M12 12v6M9 15l3 3 3-3"/>'),
  back: I('<path d="M15 5l-7 7 7 7"/>', 2.4),
  left: I('<path d="M15 5l-7 7 7 7"/>', 2.4),
  right: I('<path d="M9 5l7 7-7 7"/>', 2.4),
  x: I('<path d="M6 6l12 12M18 6L6 18"/>', 2.4),
  search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 2.2),
  chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" style="color:var(--ink-3);flex:none"><path d="M9 5l7 7-7 7"/></svg>',
  copy: I('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3.9 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2.1.7 2.8.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>',
  bell: I('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
  repeat: I('<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>'),
};
const COLORES = ['#1f9d6b', '#e8590c', '#7c5cd6', '#1c7ed6', '#d6336c', '#f59f00', '#495057', '#0ca678', '#15aabf', '#a0522d'];
const COL_TUYO = 'var(--c-tuyo)', COL_OTROS = 'var(--c-otros)';

// ===================== Datos por defecto =====================
const TARJETAS_INICIALES = [
  { nombre: 'SAGA FALABELLA (JHONATAN)', banco: 'SAGA FALABELLA', dia_cierre: 15, dia_pago: 8, meses_pago: 1, color: '#1f9d6b', orden: 1 },
  { nombre: 'SAGA FALABELLA (JOHANNA)', banco: 'SAGA FALABELLA', dia_cierre: 15, dia_pago: 8, meses_pago: 1, color: '#7c5cd6', orden: 2 },
  { nombre: 'BCP (JOHANNA)', banco: 'BCP', dia_cierre: 10, dia_pago: 5, meses_pago: 1, color: '#e8590c', orden: 3 },
];
const PERSONAS_INICIALES = ['JHONATAN MORZAN', 'ANGIE MORZAN', 'LUIS MORZAN', 'SILVIA PASCO', 'ELSA BARRIOS', 'CECILIA PASCO', 'JOHANNA IBAÑEZ'];
const DIAS_AVISO_DEF = [14, 7, 1];

// ===================== Arranque =====================
async function iniciar() {
  registrarSW();
  try { S.sesion = await db.sesion(); }
  catch (e) { return pantallaError('No se pudo conectar. Revisa tu internet y vuelve a abrir la app.<br><span class="tiny">' + esc(e.message) + '</span>'); }
  if (!S.sesion) return pantallaLogin();
  await cargarTodo(true);
}

async function cargarTodo(primeraVez = false) {
  try {
    const nombres = ['tarjetas', 'personas', 'compras', 'cuotas', 'estados_cuenta', 'categorias', 'fijos', 'ajustes', 'validaciones', 'ingresos', 'cobros', 'prestamos', 'creditos', 'pagos_credito'];
    const [t, p, c, q, e, cat, f, aj, val, ing, cob, pre, cre, pcr] = await Promise.all(nombres.map(x => db.todo(x)));
    S.creditos = cre; S.pagosCredito = pcr;
    Object.assign(S, { tarjetas: t, personas: p, compras: c, cuotas: q, estados: e, categorias: cat, fijos: f, ajustes: aj[0]?.datos || {}, validaciones: val, ingresos: ing, cobros: cob, prestamos: pre });
    S.ultimaCarga = Date.now();
    if (primeraVez && !t.length && !p.length) await sembrar();
    if (!S.categorias.length) await sembrarCategorias();
    if (!S.ajustes.mapeo_sueldo && S.cobros.length) await migrarCobros();
    if (!S.mes) S.mes = mesPorDefecto();
    render();
  } catch (err) {
    const m = String(err.message || err);
    if (/validaciones|ingresos|cobros|tope|linea|prestamos|moneda|creditos|pagos_credito/i.test(m))
      pantallaError('Falta actualizar la base de datos.<br>Ejecuta el archivo <b>PASO_1</b> de la carpeta de Supabase en el SQL Editor y vuelve a intentar.<br><span class="tiny">' + esc(m) + '</span>');
    else if (/categorias|fijos|ajustes|schema cache|does not exist/i.test(m))
      pantallaError('Falta actualizar la base de datos.<br>Ejecuta el archivo de actualización en el SQL Editor de Supabase y vuelve a intentar.<br><span class="tiny">' + esc(m) + '</span>');
    else pantallaError('Error cargando datos: ' + esc(m));
  }
}

/** Una sola vez: los cobros guardados por mes de pago pasan al mes de sueldo correspondiente. */
async function migrarCobros() {
  const d0 = String(diasDePago()[0]).padStart(2, '0');
  for (const c of S.cobros) {
    const nuevo = mesSueldo(`${c.periodo}-${d0}`);
    if (nuevo !== c.periodo) { await db.actualizar('cobros', c.id, { periodo: nuevo }); c.periodo = nuevo; }
  }
  await guardarAjustes({ mapeo_sueldo: 1 }, true);
}

async function sembrar() {
  const email = (S.sesion?.user?.email || '').toLowerCase();
  if (modoDemo || email === ADMIN_EMAIL.toLowerCase()) {
    const t = TARJETAS_INICIALES.map(x => ({ id: uid(), activa: true, ...x }));
    const p = PERSONAS_INICIALES.map((n, i) => ({ id: uid(), nombre: n, activa: true, orden: i }));
    await db.insertar('tarjetas', t); await db.insertar('personas', p);
    S.tarjetas = t; S.personas = p; return;
  }
  // Cuenta nueva: solo la persona dueña de la cuenta; las tarjetas las agrega ella misma
  const nombre = (S.sesion?.user?.user_metadata?.nombre || email.split('@')[0] || 'YO').toUpperCase();
  const p = [{ id: uid(), nombre, activa: true, orden: 0 }];
  await db.insertar('personas', p); S.personas = p;
  await guardarAjustes({ principal_id: p[0].id }, true);
}

async function sembrarCategorias() {
  const cats = CATEGORIAS_INICIALES.map((c, i) => ({ id: uid(), ...c, orden: i }));
  await db.insertar('categorias', cats);
  S.categorias = cats;
  await autoCategorizar(true);
}

/** Asigna categoría a los gastos que no tienen, según la descripción. */
async function autoCategorizar(silencioso = false) {
  const porClave = Object.fromEntries(S.categorias.filter(c => c.clave).map(c => [c.clave, c.id]));
  const grupos = {};
  for (const c of S.compras) {
    if (c.categoria_id) continue;
    const id = porClave[sugerirClave(c.descripcion)];
    if (id) (grupos[id] ??= []).push(c.id);
  }
  let n = 0;
  for (const [catId, ids] of Object.entries(grupos)) {
    await db.actualizarVarios('compras', ids, { categoria_id: catId });
    S.compras.forEach(c => { if (ids.includes(c.id)) c.categoria_id = catId; });
    n += ids.length;
  }
  const faltan = S.compras.filter(c => !c.categoria_id).length;
  if (!silencioso) toast(`${n} gastos categorizados · ${faltan} sin categoría`);
  return { n, faltan };
}

function mesPorDefecto() {
  const hoy = L.hoyISO();
  const futuras = calcularCargos().map(c => c.fecha_pago).filter(f => f >= hoy).sort();
  return futuras.length ? mesSueldo(futuras[0]) : mesSueldo(hoy);
}

function registrarSW() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ===================== Pantallas sin sesión =====================
function pantallaError(html) {
  $('#app').innerHTML = `<div class="login"><div class="logo-mark">S/</div><p>${html}</p><button class="btn" onclick="location.reload()">Reintentar</button></div>`;
}

function pantallaLogin() {
  $('#app').innerHTML = `
  <form class="login" id="f-login" autocomplete="on">
    <div class="logo-mark">S/</div>
    <div><h1>Control de Deudas</h1><p>Ingresa una sola vez; la sesión queda guardada en este equipo.</p></div>
    ${modoDemo ? '<p class="demo-banner" style="border-radius:12px">Modo demo: aún no configuraste Supabase. Entra con cualquier correo para probar.</p>' : ''}
    <div class="field"><label for="em">Correo</label><input class="input" id="em" type="email" autocomplete="username" required inputmode="email" value="${esc(pref.get('email') || '')}"></div>
    <div class="field"><label for="pw">Contraseña</label><input class="input" id="pw" type="password" autocomplete="current-password" ${modoDemo ? '' : 'required'}></div>
    <div class="err" id="lerr"></div>
    <button class="btn" type="submit" id="lbtn">Entrar</button>
  </form>`;
  $('#f-login').onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = $('#lbtn'); btn.disabled = true; btn.textContent = 'Entrando…'; $('#lerr').textContent = '';
    try {
      const email = $('#em').value.trim();
      S.sesion = await db.entrar(email, $('#pw').value);
      pref.set('email', email);
      $('#app').innerHTML = '<div class="splash"><div class="logo-mark">S/</div><p>Cargando tus datos…</p></div>';
      await cargarTodo(true);
    } catch (e) { $('#lerr').textContent = e.message; btn.disabled = false; btn.textContent = 'Entrar'; }
  };
}

// ===================== Datos derivados =====================
const SIN_CAT = { id: '', nombre: 'Sin categoría', emoji: '❔', color: '#adb5bd' };
const tarjetaDe = (id) => S.tarjetas.find(t => t.id === id) || { nombre: '¿?', banco: '¿?', color: '#999' };
const personaDe = (id) => S.personas.find(p => p.id === id) || { nombre: '¿?' };
const categoriaDe = (id) => S.categorias.find(c => c.id === id) || SIN_CAT;
const compraDe = (id) => S.compras.find(c => c.id === id);
/** Texto "👥 con Luis y Angie" para compras divididas */
function compartidaTxt(compra) {
  if (!compra?.grupo) return '';
  const otros = S.compras.filter(x => x.grupo === compra.grupo && x.id !== compra.id).map(x => nombrePila(personaDe(x.persona_id).nombre));
  return otros.length ? ` · 👥 con ${otros.join(', ').replace(/, ([^,]*)$/, ' y $1')}` : '';
}
const ordenar = (arr) => [...arr].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre));
const estadoDe = (banco, per) => S.estados.find(e => e.banco === banco && e.periodo === per);
const diasAviso = () => (Array.isArray(S.ajustes.dias_aviso) && S.ajustes.dias_aviso.length ? S.ajustes.dias_aviso : DIAS_AVISO_DEF).map(Number).sort((a, b) => b - a);
const principalId = () => S.ajustes.principal_id && S.personas.some(p => p.id === S.ajustes.principal_id)
  ? S.ajustes.principal_id : (S.personas.find(p => /JHONATAN/i.test(p.nombre)) || ordenar(S.personas)[0])?.id;
const ingreso = () => Number(S.ajustes.ingreso) || 0;
const tipoCambio = () => Number(S.ajustes.tipo_cambio) || 3.75;
const aSoles = (n, mon) => r2(mon === 'USD' ? Number(n) * tipoCambio() : Number(n));
/** Total de una lista de cargos mostrando dólares aparte si hay. */
const totalTxt = (items) => { const usd = suma(items.filter(c => c.moneda === 'USD'), c => c.montoOrig); const pen = suma(items.filter(c => c.moneda !== 'USD'), c => c.montoOrig);
  return usd ? `${soles(pen)} + ${dinero(usd, 'USD')}` : soles(pen); };
/** Día del mes en que te depositan el sueldo (por defecto 25). */
const diaSueldo = () => Math.min(31, Math.max(1, Number(S.ajustes.dia_sueldo) || 25));
/** Mes de sueldo con el que se paga algo que vence en `fecha`:
 *  todo lo que vence desde el día de sueldo de un mes hasta el día anterior del mes siguiente
 *  se paga con el sueldo de ese mes. Ej. sueldo el 25: un pago del 05/12 → sueldo de noviembre. */
function mesSueldo(fecha) {
  const { y, m, d } = L.partes(fecha);
  return d >= Math.min(diaSueldo(), L.diasDelMes(y, m)) ? L.periodo(fecha) : L.sumarPeriodo(L.periodo(fecha), -1);
}
/** Rango de fechas que cubre un mes de sueldo, ej. "25/11 al 24/12". */
function rangoSueldo(per) {
  const [y, m] = per.split('-').map(Number);
  const ini = L.armar(y, m, diaSueldo()); const fin = L.sumarDias(L.armar(y, m + 1, diaSueldo()), -1);
  return { ini, fin, txt: `${L.fechaCorta(ini).slice(0, 5)} al ${L.fechaCorta(fin).slice(0, 5)}` };
}
/** Días de pago de las tarjetas activas (ej. [5, 8]). */
const diasDePago = () => { const d = [...new Set(S.tarjetas.filter(t => t.activa !== false).map(t => Number(t.dia_pago)))].sort((a, b) => a - b); return d.length ? d : [1]; };
/** Mes de sueldo al que se suma un ingreso extra: el del primer pago que vence el mismo día o después de recibirlo. */
function mesQueCubre(fecha) {
  const { y, m } = L.partes(fecha);
  const candidatas = [0, 1, 2].flatMap(k => diasDePago().map(d => L.armar(y, m + k, d))).filter(f => f >= fecha).sort();
  return mesSueldo(candidatas[0] || fecha);
}
/** Fechas de pago de un mes, ej. "05/12 y 08/12". */
const fechasPagoTexto = (per) => { const r = rangoSueldo(per); const fs = [0, 1].flatMap(k => diasDePago().map(d => L.armar(+per.slice(0, 4), +per.slice(5, 7) + k, d))).filter(f => f >= r.ini && f <= r.fin).sort();
  return fs.map(f => L.fechaCorta(f).slice(0, 5)).join(', ').replace(/, ([^,]*)$/, ' y $1') || r.txt; };
const extrasMes = (per) => S.ingresos.filter(i => mesQueCubre(i.fecha) === per);
const ingresoMes = (per) => r2(ingreso() + suma(extrasMes(per)));
const TIPOS_INGRESO = [['extra', '🛠️', 'Trabajo extra'], ['grati', '🎄', 'Gratificación'], ['cts', '🏦', 'CTS'], ['bono', '🎯', 'Bono'], ['otro', '💵', 'Otro']];
const tipoIngreso = (k) => TIPOS_INGRESO.find(t => t[0] === k) || TIPOS_INGRESO[4];
const validado = (clave) => S.validaciones.some(v => v.clave === clave);
/** Personas que NO se cuentan en el estado de cuenta de un mes (se guarda en este equipo). */
const excluidos = (per = S.mes) => { try { return new Set(JSON.parse(pref.get('excl-' + per) || '[]')); } catch { return new Set(); } };
function alternarIncluido(pid) {
  const ex = excluidos(); ex.has(pid) ? ex.delete(pid) : ex.add(pid);
  pref.set('excl-' + S.mes, JSON.stringify([...ex])); const y = window.scrollY; render(); window.scrollTo(0, y);
}
const cobroDe = (personaId, per) => S.cobros.find(c => c.persona_id === personaId && c.periodo === per);

/** Cuánto debe cada persona (que no eres tú) en un mes y cuánto ya pagó. */
function deudasPersonas(per, items = cargosDelMes(per)) {
  const pid = principalId(); const out = {};
  for (const c of items) { if (c.persona.id === pid) continue; (out[c.persona.id] ??= { p: c.persona, debe: 0 }).debe += c.monto; }
  return Object.values(out).map(x => { const cb = cobroDe(x.p.id, per); const pagado = Number(cb?.monto || 0); return { ...x, debe: r2(x.debe), pagado, falta: r2(Math.max(0, x.debe - pagado)), cobro: cb }; });
}

/** Estado del mes: validado, pagado al banco y cobrado a las personas. */
function estadoMes(per) {
  const items = cargosDelMes(per);
  const bancos = [...new Set(items.map(c => c.tarjeta.banco))];
  const nVal = items.filter(c => validado(c.id)).length;
  const bPag = bancos.filter(b => estadoDe(b, L.periodo(items.find(c => c.tarjeta.banco === b).fecha_pago))?.pagado).length;
  const deudas = deudasPersonas(per, items);
  const cobrados = deudas.filter(d => d.falta < 0.01).length;
  const cerrado = items.length > 0 && nVal === items.length && bPag === bancos.length && cobrados === deudas.length;
  return { items, nVal, nItems: items.length, bPag, nBancos: bancos.length, cobrados, nDeudas: deudas.length, faltaCobrar: suma(deudas, d => d.falta), cerrado };
}

/** Línea usada de una tarjeta: cargos ya hechos que aún no se pagan al banco. */
function lineaUsada(t) {
  const hoy = L.hoyISO();
  return suma(S.cargos.filter(c => c.tarjeta.id === t.id && c.fecha_cargo <= hoy && c.fecha_pago >= hoy && !estadoDe(t.banco, L.periodo(c.fecha_pago))?.pagado));
}

/** Estadística de intereses: compras en cuotas donde las cuotas suman más que el precio. */
function statsIntereses() {
  const porT = {}; const qPor = {};
  for (const q of S.cuotas) (qPor[q.compra_id] ??= []).push(q);
  for (const c of S.compras) {
    if (!(c.num_cuotas > 1) || c.importado) continue;
    const qs = qPor[c.id] || []; if (qs.length !== c.num_cuotas) continue;
    const base = Number(c.monto_total); if (!(base > 0)) continue;
    const pagado = suma(qs); const pct = (pagado - base) / base * 100;
    (porT[c.tarjeta_id] ??= { t: tarjetaDe(c.tarjeta_id), compras: [] }).compras.push({ c, n: c.num_cuotas, base, pagado, pct });
  }
  return Object.values(porT).map(x => {
    const prom = x.compras.reduce((a, k) => a + k.pct, 0) / x.compras.length;
    const promCuota = x.compras.reduce((a, k) => a + k.pct / k.n, 0) / x.compras.length;
    const porN = {}; for (const k of x.compras) (porN[k.n] ??= []).push(k.pct);
    return { ...x, prom, promCuota, porN: Object.entries(porN).map(([n, arr]) => ({ n: +n, pct: arr.reduce((a, b) => a + b, 0) / arr.length, veces: arr.length })).sort((a, b) => a.n - b.n), recargo: suma(x.compras, k => k.pagado - k.base) };
  }).sort((a, b) => b.compras.length - a.compras.length);
}
/** Recargo estimado (%) de una tarjeta para N cuotas según el historial. */
function estimarRecargo(tarjetaId, n) {
  const st = statsIntereses().find(x => x.t.id === tarjetaId); if (!st) return null;
  const mismo = st.porN.find(x => x.n === n);
  return mismo ? { pct: mismo.pct, n: mismo.veces } : { pct: st.promCuota * n, n: st.compras.length };
}

/** Gasto propio por categoría en un mes, comparado con su tope. */
function topesMes(per) {
  const pid = principalId(); const items = cargosDelMes(per).filter(c => c.persona.id === pid);
  return ordenar(S.categorias).filter(c => Number(c.tope) > 0).map(c => {
    const usado = suma(items.filter(x => x.categoria.id === c.id)); const tope = Number(c.tope);
    return { c, usado, tope, pct: Math.round(usado / tope * 100) };
  }).sort((a, b) => b.pct - a.pct);
}

/** Une cuotas reales y cargos generados por gastos fijos en una sola lista. */
function calcularCargos() {
  const out = [];
  for (const q of S.cuotas) {
    const c = compraDe(q.compra_id); if (!c) continue;
    const mon = c.moneda || 'PEN';
    out.push({ id: q.id, tipo: 'cuota', ref: c.id, moneda: mon, montoOrig: Number(q.monto), monto: aSoles(q.monto, mon), fecha_pago: q.fecha_pago, fecha_cargo: c.fecha_compra,
      numero: q.numero, total: q.total, descripcion: c.descripcion, tarjeta: tarjetaDe(c.tarjeta_id), persona: personaDe(c.persona_id), categoria: categoriaDe(c.categoria_id) });
  }
  const limite = L.sumarPeriodo(L.periodo(L.hoyISO()), 18);
  for (const f of S.fijos) {
    const t = S.tarjetas.find(x => x.id === f.tarjeta_id);
    for (const g of L.cargosFijo(f, t, limite)) {
      const mon = f.moneda || 'PEN';
      out.push({ id: 'f-' + f.id + '-' + g.fecha_cargo, tipo: 'fijo', ref: f.id, moneda: mon, montoOrig: Number(f.monto), monto: aSoles(f.monto, mon), fecha_pago: g.fecha_pago, fecha_cargo: g.fecha_cargo,
        numero: 1, total: 1, descripcion: f.descripcion, tarjeta: tarjetaDe(f.tarjeta_id), persona: personaDe(f.persona_id), categoria: categoriaDe(f.categoria_id) });
    }
  }
  return out;
}
const cargosDelMes = (per) => S.cargos.filter(c => mesSueldo(c.fecha_pago) === per);

/** Próximos pagos por banco (desde hoy), con días que faltan. */
function proximosPagos(maxDias = 45) {
  const hoy = L.hoyISO(); const grupos = {};
  for (const c of S.cargos) {
    if (c.fecha_pago < hoy) continue;
    const dias = L.diasEntre(hoy, c.fecha_pago); if (dias > maxDias) continue;
    const k = c.tarjeta.banco + '|' + c.fecha_pago;
    grupos[k] ??= { banco: c.tarjeta.banco, fecha: c.fecha_pago, dias, monto: 0, color: c.tarjeta.color, items: [] };
    grupos[k].monto += c.monto; grupos[k].items.push(c);
  }
  return Object.values(grupos).filter(g => !estadoDe(g.banco, L.periodo(g.fecha))?.pagado).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

function deudaPendiente() {
  const mesHoy = L.periodo(L.hoyISO());
  return suma(S.cargos.filter(c => { const per = L.periodo(c.fecha_pago); return per >= mesHoy && !estadoDe(c.tarjeta.banco, per)?.pagado; }));
}

/** Resumen de un mes de pago: totales, tuyo vs otros, por categoría. */
function resumenMes(per) {
  const items = cargosDelMes(per); const pid = principalId();
  const tuyo = suma(items.filter(c => c.persona.id === pid));
  const fijos = suma(items.filter(c => c.tipo === 'fijo'));
  const porCat = {};
  for (const c of items) { const k = c.categoria.id || ''; porCat[k] = (porCat[k] || 0) + c.monto; }
  return { per, items, total: suma(items), tuyo, otros: r2(suma(items) - tuyo), fijos, porCat };
}

// ===================== Render principal =====================
const SECCIONES = [
  ['resumen', 'Resumen', 'home'], ['gastos', 'Gastos', 'list'], ['prestamos', 'Préstamos', 'hand'], ['creditos', 'Créditos', 'bank'], ['analisis', 'Análisis', 'chart'],
  null,
  ['sueldo', 'Mi sueldo y avisos', 'wallet'], ['ingresos', 'Ingresos extras', 'coins'], ['cuentas', 'Cuentas', 'users'],
  ['tarjetas', 'Tarjetas', 'card'], ['personas', 'Personas', 'people'], ['categorias', 'Categorías', 'tag'], ['ajustes', 'Ajustes', 'gear'],
];
const seccionesVisibles = () => SECCIONES.filter(x => !x || x[0] !== 'cuentas' || esAdmin());

function render() {
  S.cargos = calcularCargos();
  const tituloDe = (k) => (SECCIONES.find(x => x && x[0] === k) || [, 'Resumen'])[1];
  const item = (x, cls = 'navbtn') => `<button class="${cls} ${S.tab === x[0] ? 'on' : ''}" data-act="tab" data-v="${x[0]}">${ICON[x[2]]}<span>${x[1]}</span></button>`;
  const lado = seccionesVisibles().map(x => x ? item(x, 'sidebtn') : '<div class="side-sep">Configuración</div>').join('');
  const abajo = ['resumen', 'gastos', null, 'prestamos', 'analisis'].map(k => k ? item(SECCIONES.find(x => x && x[0] === k)) : `<button class="fab" data-act="nueva" aria-label="Nuevo gasto">${ICON.plus}</button>`).join('');
  $('#app').innerHTML = `
  ${modoDemo ? '<div class="demo-banner">Modo demo · los datos solo se guardan en este navegador</div>' : ''}
  <div class="shell">
    <aside class="sidebar">
      <div class="brand-side"><div class="logo-mark">S/</div>Control de Deudas</div>
      <button class="fab side" data-act="nueva">${ICON.plus}<span>Nuevo gasto</span></button>
      ${lado}
    </aside>
    <nav class="bottomnav">${abajo}</nav>
    <div>
      <header class="topbar"><h1>${tituloDe(S.tab)}</h1><button class="iconbtn menubtn" data-act="menu" aria-label="Menú">${ICON.menu}</button></header>
      <main class="main" id="main">${vista()}</main>
    </div>
  </div>`;
  postRender();
}

/** Menú completo en el celular (panel lateral). */
function abrirMenu() {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-bg"></div><nav class="drawer">
    <div class="brand-side" style="display:flex"><div class="logo-mark">S/</div>Control de Deudas</div>
    ${seccionesVisibles().map(x => x ? `<button class="sidebtn ${S.tab === x[0] ? 'on' : ''}" data-act="tab" data-v="${x[0]}">${ICON[x[2]]}<span>${x[1]}</span></button>` : '<div class="side-sep">Configuración</div>').join('')}
  </nav>`;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { root.querySelector('.sheet-bg').classList.add('show'); root.querySelector('.drawer').classList.add('show'); });
  root.querySelector('.sheet-bg').onclick = cerrarMenu;
}
function cerrarMenu() {
  const root = $('#sheet-root'); if (!root.querySelector('.drawer')) return;
  root.querySelector('.drawer').classList.remove('show'); root.querySelector('.sheet-bg')?.classList.remove('show');
  document.body.style.overflow = ''; setTimeout(() => { if (root.querySelector('.drawer')) root.innerHTML = ''; }, 250);
}

function vista() {
  switch (S.tab) {
    case 'gastos': return vistaGastos();
    case 'prestamos': return vistaPrestamos();
    case 'creditos': return vistaCreditos();
    case 'analisis': return vistaAnalisis();
    case 'sueldo': return vistaSueldo();
    case 'ingresos': return tarjetaIngresos();
    case 'cuentas': return esAdmin() ? tarjetaCuentas() : vistaResumen();
    case 'tarjetas': return vistaTarjetasLista();
    case 'personas': return vistaPersonasLista();
    case 'categorias': return vistaCategoriasLista();
    case 'ajustes': return vistaAjustes();
    default: return vistaResumen();
  }
}

function postRender() {
  const q = $('#q');
  if (q) q.oninput = () => { S.filtro.q = q.value; $('#lista-mov').innerHTML = listaCompras(); };
  for (const [id, k] of [['fp', 'persona'], ['ft', 'tarjeta'], ['fc', 'categoria'], ['fmp', 'mesPago'], ['fmc', 'mesCompra'], ['fb', 'banco']]) {
    const el = $('#' + id); if (el) el.onchange = () => { S.filtro[k] = el.value; const y = window.scrollY; render(); window.scrollTo(0, y); };
  }
  document.querySelectorAll('[data-banco-input]').forEach(inp => {
    inp.onchange = () => guardarEstado(inp.dataset.bancoInput, { monto_banco: inp.value === '' ? null : r2(inp.value) }, inp.dataset.per);
  });
  const ing = $('#aj-ingreso'); if (ing) ing.onchange = () => guardarAjustes({ ingreso: r2(ing.value) || 0 });
  const pp = $('#aj-principal'); if (pp) pp.onchange = () => guardarAjustes({ principal_id: pp.value });
  const dsu = $('#aj-dia'); if (dsu) dsu.onchange = () => { const v = parseInt(dsu.value); if (v >= 1 && v <= 31) { guardarAjustes({ dia_sueldo: v }); S.mes = mesPorDefecto(); } };
  const tc = $('#aj-tc'); if (tc) tc.onchange = () => { const v = Number(tc.value); if (v > 0) guardarAjustes({ tipo_cambio: v }); };
  montarTooltips();
}

const navMes = (sub = '') => `
  <div class="monthnav">
    <button data-act="mes" data-v="-1" aria-label="Mes anterior">${ICON.left}</button>
    <div class="m" style="text-transform:none">Sueldo de ${L.nombreMes(S.mes)}<span class="tiny">${sub ? sub + ' · ' : ''}pagos del ${rangoSueldo(S.mes).txt}</span></div>
    <button data-act="mes" data-v="1" aria-label="Mes siguiente">${ICON.right}</button>
  </div>`;

// ===================== Vista: Resumen =====================
function vistaAvisos() {
  const proximos = proximosPagos(Math.max(...diasAviso(), 7));
  const hoy = L.hoyISO(); const maxD = Math.max(...diasAviso(), 3);
  const prest = S.prestamos.filter(x => faltaPrestamo(x) > 0 && x.vence && L.diasEntre(hoy, x.vence) <= maxD).sort((a, b) => a.vence.localeCompare(b.vence));
  const prestHtml = prest.map(x => { const d = L.diasEntre(hoy, x.vence); const p = personaDe(x.persona_id); const yo = x.tipo === 'me_prestaron';
    return `<button class="aviso ${d <= 0 ? 'bad' : d <= 3 ? 'warn' : 'info'}" data-act="irprestamos"><span>🤝</span>
      <span class="grow"><b>${yo ? 'Devuelves a ' : ''}${esc(nombrePila(p.nombre))}</b>${yo ? '' : ' te devuelve'}<br><span class="tiny">${d < 0 ? `Venció hace ${-d} días` : d === 0 ? 'Vence hoy' : `En ${d} días · ${L.fechaCorta(x.vence).slice(0, 5)}`}</span></span>
      <b class="num">${dinero(faltaPrestamo(x), x.moneda)}</b></button>`; }).join('');
  const cuotasCred = S.creditos.map(cr => ({ cr, E: estadoCredito(cr) })).filter(x => x.E.vencidas.length || (x.E.proxima && L.diasEntre(hoy, x.E.proxima.fecha) <= maxD));
  const credHtml = cuotasCred.map(({ cr, E }) => { const d = L.diasEntre(hoy, E.proxima.fecha);
    return `<button class="aviso ${d < 0 || E.vencidas.length ? 'bad' : d <= 3 ? 'warn' : 'info'}" data-act="vercredito" data-v="${cr.id}"><span>${tipoCredito(cr.tipo)[1]}</span>
      <span class="grow"><b>${esc(cr.nombre)}</b> · cuota ${E.vencidas[0] || E.proxima.n}<br><span class="tiny">${E.vencidas.length ? `${E.vencidas.length} cuota${E.vencidas.length > 1 ? 's' : ''} vencida${E.vencidas.length > 1 ? 's' : ''} sin registrar` : d === 0 ? 'Vence hoy' : `En ${d} días · ${L.fechaCorta(E.proxima.fecha).slice(0, 5)}`}</span></span>
      <b class="num">${dinero(cr.cuota, cr.moneda)}</b></button>`; }).join('');
  if (!proximos.length && !prest.length && !credHtml) return '';
  if (!proximos.length) return `<div class="card avisos"><h3>${ICON.bell}<span style="flex:1">Próximos pagos</span></h3>${credHtml}${prestHtml}</div>`;
  return `<div class="card avisos">
    <h3>${ICON.bell}<span style="flex:1">Próximos pagos</span></h3>
    ${proximos.map(g => {
      const nivel = g.dias <= 3 ? 'bad' : g.dias <= 7 ? 'warn' : 'info';
      const cuando = g.dias === 0 ? 'Hoy' : g.dias === 1 ? 'Mañana' : `En ${g.dias} días`;
      return `<button class="aviso ${nivel}" data-act="irmes" data-v="${mesSueldo(g.fecha)}">
        <span class="dot" style="background:${g.color}"></span>
        <span class="grow"><b>${esc(g.banco)}</b> · ${L.diaSemana(g.fecha)} ${L.fechaCorta(g.fecha).slice(0, 5)}<br><span class="tiny">${cuando}</span></span>
        <b class="num">${soles(g.monto)}</b></button>`;
    }).join('')}
    ${credHtml}${prestHtml}
  </div>`;
}

function avisoHistorial() {
  if (pref.get('rep-hist') || !S.compras.some(c => c.importado && c.cuota_ref)) return '';
  const r = analizarHistorial(); const n = r.faltan.length + r.renombrar.length; if (!n) return '';
  return `<button class="card nota" data-act="reparar">🔧 Encontré <b>${r.faltan.length}</b> cuota${r.faltan.length === 1 ? '' : 's'} del Excel antiguo sin anotar${r.renombrar.length ? ` y <b>${r.renombrar.length}</b> con otro nombre` : ''}. Toca para revisarlas.</button>`;
}
function vistaResumen() {
  const per = S.mes; const R = resumenMes(per); const items = R.items;
  if (!items.length) {
    return avisoHistorial() + vistaAvisos() + navMes() + `<div class="card empty"><div class="ico">🎉</div><b>Nada que pagar con tu sueldo de ${L.nombreMes(per).split(' ')[0]}</b><p class="tiny">Deuda total pendiente: ${soles(deudaPendiente())}</p></div>`;
  }
  const hoy = L.hoyISO();
  const bancos = {};
  for (const c of items) {
    const b = c.tarjeta.banco;
    bancos[b] ??= { banco: b, monto: 0, fecha: c.fecha_pago, color: c.tarjeta.color };
    bancos[b].monto += c.monto; if (c.fecha_pago < bancos[b].fecha) bancos[b].fecha = c.fecha_pago;
  }
  const listaBancos = Object.values(bancos).sort((a, b) => b.monto - a.monto);

  const hero = `
  <div class="card hero">
    <div class="label">A pagar con tu sueldo de ${L.nombreMes(per).split(' ')[0]} · vence del ${rangoSueldo(per).txt}</div>
    <div class="big num"><small>S/</small>${fmt.format(R.total)}</div>
    ${items.some(c => c.moneda === 'USD') ? `<div class="label" style="margin:-8px 0 10px">Incluye ${dinero(suma(items.filter(c => c.moneda === 'USD'), c => c.montoOrig), 'USD')} convertidos a S/ ${tipoCambio()}</div>` : ''}
    <div class="chips">
      ${listaBancos.map(b => `<span class="chip">${esc(b.banco)} <b class="num">${totalTxt(items.filter(c => c.tarjeta.banco === b.banco))}</b> · ${L.fechaCorta(b.fecha).slice(0, 5)}</span>`).join('')}
    </div>
    <div class="hero-split">
      <div><span class="tiny-l">Tu parte</span><b class="num">${soles(R.tuyo)}</b></div>
      <div><span class="tiny-l">Falta cobrar</span><b class="num">${soles(suma(deudasPersonas(per, items), d => d.falta))}</b></div>
      <div><span class="tiny-l">Gastos fijos</span><b class="num">${soles(R.fijos)}</b></div>
    </div>
    <div class="label" style="margin-top:10px;position:relative;z-index:1">Deuda pendiente desde este mes: <b class="num">${soles(deudaPendiente())}</b></div>
  </div>`;

  const estado = `
  <div class="card">
    <h3 style="flex-direction:column;align-items:flex-start;gap:2px">Estado de cuenta <span class="tiny">Compara con lo que cobra el banco</span></h3>
    ${listaBancos.map(b => {
      const perB = L.periodo(b.fecha); const e = estadoDe(b.banco, perB) || {};
      const ex = excluidos(); const delBancoTodo = items.filter(c => c.tarjeta.banco === b.banco);
      const delBanco = delBancoTodo.filter(c => !ex.has(c.persona.id));
      const fuera = delBancoTodo.filter(c => ex.has(c.persona.id));
      const nuestro = suma(delBanco.filter(c => c.moneda !== 'USD'), c => c.montoOrig);
      const nUsd = suma(delBanco.filter(c => c.moneda === 'USD'), c => c.montoOrig);
      const dif = e.monto_banco != null ? r2(Number(e.monto_banco) - nuestro) : null;
      const vencido = b.fecha < hoy && !e.pagado;
      const badge = e.pagado ? '<span class="badge ok">✓ Pagado</span>' : vencido ? '<span class="badge bad">! Vencido</span>' : `<span class="badge warn">Vence ${L.fechaCorta(b.fecha).slice(0, 5)}</span>`;
      return `<div class="banco">
        <div class="head"><div><b><span class="dot" style="display:inline-block;background:${b.color};margin-right:6px"></span>${esc(b.banco)}</b><div style="margin-top:4px">${badge}</div></div>
          <button class="btn sm ghost" data-act="pagado" data-v="${esc(b.banco)}" data-per="${perB}">${e.pagado ? 'Desmarcar' : 'Marcar pagado'}</button></div>
        ${(() => { const its = items.filter(c => c.tarjeta.banco === b.banco); const ok = its.filter(c => validado(c.id)).length;
          return `<div class="tiny" style="margin:-4px 0 8px">${ok === its.length ? '✓ Todos los cargos validados' : `Validados ${ok} de ${its.length} cargos`}</div>`; })()}
        ${fuera.length ? `<div class="tiny" style="margin:-4px 0 8px">Sin contar a ${[...new Set(fuera.map(c => nombrePila(c.persona.nombre)))].join(', ')} (${totalTxt(fuera)})</div>` : ''}
        ${nUsd ? `<div class="tiny" style="margin:-4px 0 8px">En dólares: <b class="num">${dinero(nUsd, 'USD')}</b> (se paga aparte en el estado de cuenta)</div>` : ''}
        <div class="kv">
          <div><div class="k">Nuestro</div><div class="v num">${fmt.format(nuestro)}</div></div>
          <div><div class="k">Banco cobra</div><input class="num" type="number" inputmode="decimal" step="0.01" placeholder="Escribir" data-banco-input="${esc(b.banco)}" data-per="${perB}" value="${e.monto_banco ?? ''}"></div>
          <div><div class="k">Diferencia</div><div class="v num" style="color:${dif == null ? 'var(--ink-3)' : Math.abs(dif) < 0.01 ? 'var(--ok)' : 'var(--danger)'}">${dif == null ? '—' : fmt.format(dif)}</div></div>
        </div></div>`;
    }).join('')}
  </div>`;

  const detalle = vistaDetalle(items);
  const EM = estadoMes(per);
  const paso = (ok, txt, cnt, sub = '') => `<div class="paso ${ok ? 'ok' : ''}"><span>${ok ? '✓' : '○'}</span><div class="grow">${txt}${sub ? `<div class="tiny">${sub}</div>` : ''}</div><b class="num">${cnt}</b></div>`;
  const cierre = `<div class="card cierre ${EM.cerrado ? 'cerrado' : ''}">
    <h3>${EM.cerrado ? '✅ Mes cerrado' : '📋 Para cerrar el mes'}</h3>
    ${paso(EM.nVal === EM.nItems, 'Validar cargos con el estado de cuenta', `${EM.nVal}/${EM.nItems}`)}
    ${paso(EM.bPag === EM.nBancos, 'Pagar al banco', `${EM.bPag}/${EM.nBancos}`)}
    ${EM.nDeudas ? paso(EM.cobrados === EM.nDeudas, 'Cobrar a las personas', `${EM.cobrados}/${EM.nDeudas}`, EM.faltaCobrar > 0 ? `Falta cobrar ${soles(EM.faltaCobrar)}` : '') : ''}
  </div>`;

  const topes = topesMes(per);
  const cTopes = topes.length ? `<div class="card"><h3>🎯 Topes por categoría <span class="tiny">solo tu parte</span></h3>
    ${topes.map(x => `<div class="cbar"><div class="cl"><span>${x.c.emoji}</span><span class="grow">${esc(x.c.nombre)}</span><b class="num">${soles(x.usado)}</b><span class="tiny">/ ${soles(x.tope)}</span></div>
      <div class="ctrack"><i class="${x.pct >= 100 ? 'bad' : x.pct >= 80 ? 'warn' : ''}" style="width:${Math.min(100, x.pct)}%"></i></div>
      ${x.pct >= 100 ? `<div class="tiny txt-bad">! Te pasaste por ${soles(x.usado - x.tope)}</div>` : x.pct >= 80 ? `<div class="tiny txt-warn">Vas en ${x.pct}%, cuidado</div>` : ''}</div>`).join('')}</div>` : '';

  const conLinea = ordenar(S.tarjetas).filter(t => Number(t.linea) > 0 && t.activa);
  const cLinea = conLinea.length ? `<div class="card"><h3>💳 Línea disponible <span class="tiny">hoy</span></h3>
    ${conLinea.map(t => { const usada = lineaUsada(t); const disp = r2(Number(t.linea) - usada); const pctU = Math.min(100, Math.round(usada / Number(t.linea) * 100));
      return `<div class="cbar"><div class="cl"><span class="dot" style="background:${t.color}"></span><span class="grow">${esc(t.nombre)}</span><b class="num ${disp < 0 ? 'txt-bad' : ''}">${soles(disp)}</b></div>
        <div class="ctrack"><i class="${pctU >= 90 ? 'bad' : pctU >= 70 ? 'warn' : ''}" style="width:${pctU}%"></i></div>
        <div class="tiny">Usado ${soles(usada)} de ${soles(t.linea)} (${pctU}%)</div></div>`; }).join('')}</div>` : '';

  return avisoHistorial() + vistaAvisos() + navMes(EM.cerrado ? '✅ Mes cerrado' : '') + cierre + hero + `<div class="grid-2">${vistaQuien(items)}${estado}</div>` +
    (cTopes || cLinea ? `<div class="grid-2">${cTopes}${cLinea}</div>` : '') + detalle;
}

/** ¿Quién debe cuánto? — por persona (con desglose por tarjeta) o por tarjeta. */
function vistaQuien(items) {
  const pid = principalId();
  const seg = `<div class="seg" style="margin-bottom:10px">
    <button data-act="quien" data-v="persona" class="${S.vistaQuien === 'persona' ? 'on' : ''}">Por persona</button>
    <button data-act="quien" data-v="tarjeta" class="${S.vistaQuien === 'tarjeta' ? 'on' : ''}">Por tarjeta</button></div>`;

  if (S.vistaQuien === 'tarjeta') {
    const porT = {};
    for (const c of items) { (porT[c.tarjeta.id] ??= { t: c.tarjeta, items: [] }).items.push(c); }
    const lista = Object.values(porT).sort((a, b) => suma(b.items) - suma(a.items));
    return `<div class="card"><h3>¿Quién debe cuánto?</h3>${seg}
      ${lista.map(({ t, items: its }) => {
        const pers = {}; for (const c of its) pers[c.persona.nombre] = (pers[c.persona.nombre] || 0) + c.monto;
        const tot = suma(its);
        return `<div class="tblock"><div class="trow"><span class="dot" style="background:${t.color}"></span><b class="grow">${esc(t.nombre)}</b><b class="num">${soles(tot)}</b></div>
          ${Object.entries(pers).sort((a, b) => b[1] - a[1]).map(([n, m]) => `<div class="subrow"><span class="grow">${esc(n)}</span><span class="pctxt">${Math.round(m / tot * 100)}%</span><span class="num">${soles(m)}</span></div>`).join('')}</div>`;
      }).join('')}</div>`;
  }

  const porP = {};
  for (const c of items) { (porP[c.persona.id] ??= { p: c.persona, items: [] }).items.push(c); }
  const lista = Object.values(porP).sort((a, b) => (a.p.id === pid ? -1 : b.p.id === pid ? 1 : suma(b.items) - suma(a.items)));
  return `<div class="card"><h3>¿Quién debe cuánto? ${lista.some(x => x.p.id !== pid) ? '<button class="btn sm ghost" data-act="envios">📨 Avisar a todos</button>' : ''}</h3>${seg}
    ${lista.map(({ p, items: its }) => {
      const tot = suma(its); const abierto = S.abiertos.has(p.id);
      const porT = {}; for (const c of its) { (porT[c.tarjeta.id] ??= { t: c.tarjeta, m: 0, f: c.fecha_pago }).m += c.monto; }
      const ts = Object.values(porT).sort((a, b) => b.m - a.m);
      const esYo = p.id === pid;
      const incl = !excluidos().has(p.id);
      return `<div class="pblock ${abierto ? 'open' : ''} ${incl ? '' : 'fuera'}">
        <div class="prowwrap"><button class="vcheck ${incl ? 'on' : ''}" data-act="incluir" data-v="${p.id}" aria-label="${incl ? 'No contar en el estado de cuenta' : 'Contar en el estado de cuenta'}" title="Contar en el estado de cuenta"></button>
        <button class="prow" data-act="abrir" data-v="${p.id}">
          <span class="avatar">${esc(iniciales(p.nombre))}</span>
          <span class="grow"><b>${esc(p.nombre)}</b>${esYo ? ' <span class="badge">Tú</span>' : (() => { const cb = cobroDe(p.id, S.mes); const pg = Number(cb?.monto || 0);
              return pg >= tot - 0.009 ? ' <span class="badge ok">✓ Pagó</span>' : pg > 0 ? ` <span class="badge warn">Pagó ${soles(pg)}</span>` : ' <span class="badge">Pendiente</span>'; })()}
            <span class="stack">${ts.map(x => `<i style="flex:${x.m};background:${x.t.color}"></i>`).join('')}</span></span>
          <b class="num">${totalTxt(its)}</b>${ICON.chev}
        </button></div>
        <div class="pchips">${ts.map(x => `<span class="pchip"><span class="dot" style="background:${x.t.color}"></span>${esc(x.t.nombre)} <b class="num">${soles(x.m)}</b></span>`).join('')}</div>
        ${abierto ? `<div class="pdet">
          ${its.sort((a, b) => a.fecha_cargo.localeCompare(b.fecha_cargo)).map(c => `<div class="subrow"><span>${c.categoria.emoji}</span><span class="grow">${esc(c.descripcion || 'Sin descripción')}${c.total > 1 ? ` · ${c.numero}/${c.total}` : ''}${c.tipo === 'fijo' ? ' · fijo' : ''}</span><span class="num">${dinero(c.montoOrig, c.moneda)}</span></div>`).join('')}
          ${esYo ? '' : `<button class="btn sm ${cobroDe(p.id, S.mes) ? 'ghost' : ''}" style="width:100%;margin-top:10px" data-act="cobro" data-v="${p.id}" data-total="${tot}">${cobroDe(p.id, S.mes) ? '💰 Editar lo que me pagó' : '💰 Ya me pagó'}</button>
          <div class="btnrow" style="margin-top:8px">
            <button class="btn sm ghost grow" data-act="copiarmsg" data-v="${p.id}">${ICON.copy} Copiar mensaje</button>
            <a class="btn sm wa grow" href="${linkWhatsApp(p, mensajePersona(p, its))}" target="_blank" rel="noopener">${ICON.wa} WhatsApp</a></div>`}
        </div>` : ''}
      </div>`;
    }).join('')}
    <p class="tiny" style="margin:10px 0 0">✓ El check decide quién se suma en el <b>Estado de cuenta</b> (quítalo si esa persona paga su propia tarjeta). Toca el nombre para ver el detalle y mandarle su mensaje.</p>
  </div>`;
}

function vistaDetalle(items) {
  const porTarj = {};
  for (const c of items) (porTarj[c.tarjeta.id] ??= []).push(c);
  const tarjs = ordenar(S.tarjetas).filter(t => porTarj[t.id]);
  const nVal = items.filter(c => validado(c.id)).length;
  return `<div class="group-h" style="margin-top:6px"><span>Detalle del mes</span><span>${nVal}/${items.length} validados</span></div>
  <p class="tiny" style="margin:-2px 4px 8px">Marca el ✓ de cada cargo cuando lo encuentres en tu estado de cuenta.</p>` + tarjs.map(t => {
    const lista = porTarj[t.id].sort((a, b) => a.fecha_cargo.localeCompare(b.fecha_cargo));
    const ok = lista.filter(c => validado(c.id)).length; const todo = ok === lista.length;
    return `<div class="group-h"><span>${esc(t.nombre)}</span><span class="num">${totalTxt(lista)}</span></div>
    <div class="card" style="padding-top:6px;padding-bottom:6px">
      <div class="valbar"><div class="vprog"><i style="width:${(ok / lista.length * 100).toFixed(0)}%"></i></div>
        <span class="tiny ${todo ? 'txt-ok' : ''}">${todo ? '✓ Todo validado' : `${ok} de ${lista.length} validados`}</span>
        ${todo ? '' : `<button class="btn sm ghost" data-act="validartodos" data-v="${t.id}">Validar todos</button>`}</div>
      ${lista.map(c => { const v = validado(c.id); return `
      <div class="row ${v ? 'val' : ''}">
        <button class="vcheck ${v ? 'on' : ''}" data-act="validar" data-v="${c.id}" aria-label="${v ? 'Quitar validación' : 'Marcar como validado'}"></button>
        <span class="emo" title="${esc(c.categoria.nombre)}">${c.categoria.emoji}</span>
        <div class="grow tap" data-act="${c.tipo === 'fijo' ? 'fijo' : 'editar'}" data-v="${c.ref}"><div class="t1">${esc(c.descripcion || 'Sin descripción')}</div>
          <div class="t2">${esc(nombreCorto(c.persona.nombre))} · ${L.fechaCorta(c.fecha_cargo).slice(0, 5)}${c.total > 1 ? ` · cuota ${c.numero}/${c.total}` : ''}${c.tipo === 'fijo' ? ' · 🔁 fijo' : ''}${c.tipo === 'cuota' ? compartidaTxt(compraDe(c.ref)) : ''}</div></div>
        <div class="amt num tap" data-act="${c.tipo === 'fijo' ? 'fijo' : 'editar'}" data-v="${c.ref}">${dinero(c.montoOrig, c.moneda)}</div>
      </div>`; }).join('')}
    </div>`;
  }).join('');
}

const todoValidado = () => { const it = cargosDelMes(S.mes); return it.length > 0 && it.every(c => validado(c.id)); };
async function alternarValidado(clave) {
  const v = S.validaciones.find(x => x.clave === clave); const antes = todoValidado();
  try {
    if (v) { await db.borrar('validaciones', v.id); S.validaciones = S.validaciones.filter(x => x !== v); }
    else { const n = { id: uid(), clave }; await db.insertar('validaciones', n); S.validaciones.push(n); }
    const y = window.scrollY; render(); window.scrollTo(0, y);
    if (!antes && todoValidado()) abrirEnvios(true);
  } catch (e) { toast('Error: ' + e.message); }
}
async function validarTodos(tarjetaId) {
  const nuevos = cargosDelMes(S.mes).filter(c => c.tarjeta.id === tarjetaId && !validado(c.id)).map(c => ({ id: uid(), clave: c.id }));
  if (!nuevos.length) return; const antes = todoValidado();
  try {
    await db.insertar('validaciones', nuevos); S.validaciones.push(...nuevos); const y = window.scrollY; render(); window.scrollTo(0, y); toast(`${nuevos.length} cargo${nuevos.length > 1 ? 's validados' : ' validado'} ✓`);
    if (!antes && todoValidado()) abrirEnvios(true);
  } catch (e) { toast('Error: ' + e.message); }
}

// ----- Envío semiautomático de mensajes por WhatsApp -----
const claveEnvio = (pid) => `env-${S.mes}-${pid}`;
function abrirEnvios(porValidacion = false) {
  const pid = principalId(); const items = cargosDelMes(S.mes);
  const porP = {}; for (const c of items) { if (c.persona.id === pid) continue; (porP[c.persona.id] ??= { p: c.persona, items: [] }).items.push(c); }
  const lista = Object.values(porP).sort((a, b) => suma(b.items) - suma(a.items));
  if (!lista.length) { if (!porValidacion) toast('Este mes no hay otras personas a quien avisar'); return; }
  const filas = () => lista.map(({ p, items: its }) => {
    const env = pref.get(claveEnvio(p.id)); const pago = cobroDe(p.id, S.mes);
    return `<div class="envrow ${env ? 'ok' : ''}">
      <span class="avatar">${esc(iniciales(p.nombre))}</span>
      <span class="grow"><b>${esc(nombrePila(p.nombre))}</b> <span class="num">${totalTxt(its)}</span><br>
        <span class="tiny">${pago ? '✓ Ya te pagó' : env ? '✓ Mensaje enviado' : p.telefono ? '📱 ' + esc(p.telefono) : 'Sin número: eliges el chat en WhatsApp'}</span></span>
      <a class="btn sm wa" data-envio="${p.id}" href="${linkWhatsApp(p, mensajePersona(p, its))}" target="_blank" rel="noopener">${ICON.wa} ${env ? 'Otra vez' : 'Enviar'}</a>
    </div>`;
  }).join('');
  abrirHoja(porValidacion ? '✅ ¡Todo validado!' : '📨 Avisar a todos', `
    <p class="tiny" style="margin:-4px 0 12px">${porValidacion ? 'Ya cuadraste todo con el estado de cuenta. ' : ''}Toca <b>Enviar</b> en cada persona: se abre WhatsApp con su mensaje listo, solo presionas enviar y vuelves aquí para la siguiente.</p>
    <div id="env-lista">${filas()}</div>
    <button class="btn ghost" data-act="cerrar" style="margin-top:12px">Listo</button>`, (sh) => {
    sh.addEventListener('click', (e) => {
      const a = e.target.closest('[data-envio]'); if (!a) return;
      pref.set(claveEnvio(a.dataset.envio), new Date().toISOString());
      setTimeout(() => { $('#env-lista', sh).innerHTML = filas(); }, 400);
    });
  });
}

// ----- Mensajes para WhatsApp -----
function mensajePersona(p, items) {
  const porT = {};
  for (const c of items) (porT[c.tarjeta.id] ??= { t: c.tarjeta, items: [], f: c.fecha_pago }).items.push(c);
  const bloques = Object.values(porT);
  const fechaLim = items.map(c => c.fecha_pago).sort()[0];
  let txt = `Hola ${nombrePila(p.nombre)} 👋\nTe paso el detalle de lo que usaste en mis tarjetas (pagos del ${rangoSueldo(S.mes).txt}):\n`;
  for (const b of bloques) {
    b.items.sort((x, y) => x.fecha_cargo.localeCompare(y.fecha_cargo));
    const fp = b.items[0].fecha_pago;
    txt += `\n💳 ${b.t.nombre} (vence ${L.diaSemana(fp)} ${L.fechaCorta(fp).slice(0, 5)})\n`;
    for (const c of b.items) txt += `• ${L.fechaCorta(c.fecha_cargo).slice(0, 5)} ${c.descripcion || 'Consumo'}${c.total > 1 ? ` (cuota ${c.numero}/${c.total})` : ''} — ${dinero(c.montoOrig, c.moneda)}\n`;
    if (bloques.length > 1) txt += `Subtotal: ${totalTxt(b.items)}\n`;
  }
  txt += `\n💰 *Total a pagar: ${totalTxt(items)}*\n📅 Fecha límite: ${L.diaSemana(fechaLim)} ${L.fechaCorta(fechaLim)}\n¡Gracias! 🙌`;
  return txt;
}
function linkWhatsApp(p, texto) {
  let num = String(p.telefono || '').replace(/\D/g, '');
  if (num.length === 9) num = '51' + num;
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
}

// ===================== Vista: Gastos =====================
function vistaGastos() {
  const seg = `<div class="seg" style="margin-bottom:12px">
    <button data-act="vgastos" data-v="compras" class="${S.vistaGastos === 'compras' ? 'on' : ''}">Compras</button>
    <button data-act="vgastos" data-v="fijos" class="${S.vistaGastos === 'fijos' ? 'on' : ''}">🔁 Gastos fijos (${S.fijos.filter(f => !f.hasta || f.hasta > L.hoyISO()).length})</button></div>`;
  if (S.vistaGastos === 'fijos') return seg + vistaFijos();
  const F = S.filtro;
  const pers = ordenar(S.personas), tarjs = ordenar(S.tarjetas), cats = ordenar(S.categorias);
  const sinCat = S.compras.filter(c => !c.categoria_id).length;
  const mesesPago = [...new Set(S.cuotas.map(q => L.periodo(q.fecha_pago)))].sort().reverse();
  const mesesCompra = [...new Set(S.compras.map(c => L.periodo(c.fecha_compra)))].sort().reverse();
  const bancos = [...new Set(S.tarjetas.map(t => t.banco))].sort();
  const opt = (v, txt, sel) => `<option value="${esc(v)}" ${sel === v ? 'selected' : ''}>${txt}</option>`;
  const activos = ['mesPago', 'mesCompra', 'banco', 'tarjeta', 'persona', 'categoria'].filter(k => F[k]).length + (F.q ? 1 : 0);
  return seg + `
  ${sinCat ? `<button class="card nota" data-act="filtrosincat">❔ Tienes <b>${sinCat}</b> gastos sin categoría. Toca para verlos.</button>` : ''}
  <div class="search">${ICON.search}<input class="input" id="q" type="search" placeholder="Buscar gasto…" value="${esc(F.q)}"></div>
  <div class="fgrid">
    <label class="fsel ${F.mesPago ? 'on' : ''}"><span>📅 Mes de pago</span><select id="fmp">${opt('', 'Todos', F.mesPago)}${mesesPago.map(m => opt(m, capital(L.nombreMes(m)), F.mesPago)).join('')}</select></label>
    <label class="fsel ${F.mesCompra ? 'on' : ''}"><span>🛍️ Mes de compra</span><select id="fmc">${opt('', 'Todos', F.mesCompra)}${mesesCompra.map(m => opt(m, capital(L.nombreMes(m)), F.mesCompra)).join('')}</select></label>
    <label class="fsel ${F.banco ? 'on' : ''}"><span>🏦 Banco</span><select id="fb">${opt('', 'Todos', F.banco)}${bancos.map(b => opt(b, esc(b), F.banco)).join('')}</select></label>
    <label class="fsel ${F.tarjeta ? 'on' : ''}"><span>💳 Tarjeta</span><select id="ft">${opt('', 'Todas', F.tarjeta)}${tarjs.map(t => opt(t.id, esc(t.nombre), F.tarjeta)).join('')}</select></label>
    <label class="fsel ${F.persona ? 'on' : ''}"><span>👤 Persona</span><select id="fp">${opt('', 'Todas', F.persona)}${pers.map(p => opt(p.id, esc(p.nombre), F.persona)).join('')}</select></label>
    <label class="fsel ${F.categoria ? 'on' : ''}"><span>🏷️ Categoría</span><select id="fc">${opt('', 'Todas', F.categoria)}${opt('__sin', '❔ Sin categoría', F.categoria)}${cats.map(c => opt(c.id, `${c.emoji} ${esc(c.nombre)}`, F.categoria)).join('')}</select></label>
  </div>
  ${activos ? `<button class="btn sm ghost limpiar" data-act="limpiarfiltros">✕ Quitar filtros (${activos})</button>` : ''}
  <div id="lista-mov">${listaCompras()}</div>`;
}

function listaCompras() {
  const F = S.filtro; const q = normalizar(F.q); const fc = F.categoria;
  // cuotas por compra en el mes de pago elegido
  const cuotasMes = {};
  if (F.mesPago) for (const qq of S.cuotas) if (L.periodo(qq.fecha_pago) === F.mesPago) (cuotasMes[qq.compra_id] ??= []).push(qq);
  const lista = S.compras.filter(c => {
    const t = tarjetaDe(c.tarjeta_id);
    return (!F.persona || c.persona_id === F.persona) &&
      (!F.tarjeta || c.tarjeta_id === F.tarjeta) &&
      (!F.banco || t.banco === F.banco) &&
      (!F.mesCompra || L.periodo(c.fecha_compra) === F.mesCompra) &&
      (!F.mesPago || cuotasMes[c.id]) &&
      (!fc || (fc === '__sin' ? !c.categoria_id : c.categoria_id === fc)) &&
      (!q || normalizar(c.descripcion).includes(q) || normalizar(personaDe(c.persona_id).nombre).includes(q));
  }).sort((a, b) => b.fecha_compra.localeCompare(a.fecha_compra) || (b.created_at || '').localeCompare(a.created_at || ''));
  if (!lista.length) return `<div class="card empty"><div class="ico">🧾</div><b>Sin gastos con estos filtros</b><p class="tiny">Prueba quitando algún filtro.</p></div>`;

  const montoDe = (c) => F.mesPago ? suma(cuotasMes[c.id]) : Number(c.monto_total);
  const fila = (c) => {
    const t = tarjetaDe(c.tarjeta_id); const cat = categoriaDe(c.categoria_id);
    let info;
    if (F.mesPago) { const qs = cuotasMes[c.id]; const q0 = qs[0]; info = `${q0.total > 1 ? `cuota ${q0.numero}/${q0.total}` : c.cuota_ref ? `cuota ${c.cuota_ref}` : 'pago único'} · paga ${L.fechaCorta(q0.fecha_pago).slice(0, 5)}${c.num_cuotas > 1 ? ` · total compra ${dinero(c.monto_total, c.moneda)}` : ''}`; }
    else info = c.num_cuotas > 1 ? `${c.num_cuotas} cuotas · 1ª ${L.fechaCorta(c.primera_fecha_pago).slice(0, 5)}` : c.cuota_ref ? `cuota ${c.cuota_ref} · paga ${L.fechaCorta(c.primera_fecha_pago).slice(0, 5)}` : `paga ${L.fechaCorta(c.primera_fecha_pago)}`;
    return `<div class="row tap" data-act="editar" data-v="${c.id}">
      <span class="emo" style="--c:${t.color}" title="${esc(cat.nombre)}">${cat.emoji}</span>
      <div class="grow"><div class="t1">${esc(c.descripcion || 'Sin descripción')}</div>
        <div class="t2">${L.fechaCorta(c.fecha_compra).slice(0, 5)} · ${esc(nombreCorto(personaDe(c.persona_id).nombre))} · ${esc(t.nombre)}</div>
        <div class="t2">${info}${compartidaTxt(c)}</div></div>
      <div class="amt num">${dinero(montoDe(c), c.moneda)}</div></div>`;
  };

  // Agrupar: por banco + fecha de pago (si se filtra por mes de pago) o por mes de compra
  const grupos = {};
  for (const c of lista) {
    const k = F.mesPago ? tarjetaDe(c.tarjeta_id).banco + '|' + cuotasMes[c.id][0].fecha_pago : L.periodo(c.fecha_compra);
    (grupos[k] ??= []).push(c);
  }
  const claves = Object.keys(grupos).sort((a, b) => F.mesPago ? a.localeCompare(b) : b.localeCompare(a));
  const enS = (c) => aSoles(montoDe(c), c.moneda || 'PEN');
  const total = suma(lista, enS);
  const cab = `<div class="resfil"><span>${lista.length} gasto${lista.length > 1 ? 's' : ''}${F.mesPago ? ` que se pagan en ${L.nombreMes(F.mesPago)}` : ''}</span><b class="num">${soles(total)}</b></div>`;
  return cab + claves.map(k => {
    const arr = grupos[k];
    const titulo = F.mesPago ? (() => { const [b, f] = k.split('|'); return `${esc(b)} · paga ${L.diaSemana(f)} ${L.fechaCorta(f).slice(0, 5)}`; })() : `Compras de ${L.nombreMes(k)}`;
    return `<div class="group-h"><span>${titulo}</span><span class="num">${soles(suma(arr, enS))}</span></div>
      <div class="card" style="padding-top:6px;padding-bottom:6px">${arr.map(fila).join('')}</div>`;
  }).join('');
}

// ===================== Créditos (hipotecario, vehicular, personas…) =====================
const TIPOS_CREDITO = [['hipotecario', '🏠', 'Hipotecario'], ['vehicular', '🚗', 'Vehicular'], ['persona', '🤝', 'De una persona'], ['bancario', '🏦', 'Préstamo bancario'], ['estudios', '🎓', 'Estudios'], ['otro', '📄', 'Otro']];
const MEDIOS_PAGO = ['Transferencia', 'Yape', 'Plin', 'Depósito', 'Efectivo', 'Débito automático', 'Otro'];
const tipoCredito = (k) => TIPOS_CREDITO.find(t => t[0] === k) || TIPOS_CREDITO[5];
const fechaCuotaCredito = (cr, n) => L.sumarMeses(cr.primera_fecha, n - 1, L.partes(cr.primera_fecha).d);
const pagosDe = (crId) => S.pagosCredito.filter(p => p.credito_id === crId).sort((a, b) => a.numero - b.numero || a.fecha.localeCompare(b.fecha));

/** Estado de un crédito: pagado, saldo, cuotas, próxima cuota y vencidas. */
function estadoCredito(cr) {
  const pagos = pagosDe(cr.id); const hoy = L.hoyISO();
  const previas = Number(cr.cuotas_previas || 0);
  const pagado = r2(Number(cr.monto_previo || 0) + suma(pagos));
  const saldo = r2(Math.max(0, Number(cr.monto_total) - pagado));
  const nums = new Set(pagos.map(p => p.numero).filter(n => n > previas));
  const cuotasPagadas = Math.min(cr.num_cuotas, previas + nums.size);
  let proxima = null; const vencidas = [];
  for (let n = previas + 1; n <= cr.num_cuotas; n++) {
    if (nums.has(n)) continue;
    const f = fechaCuotaCredito(cr, n);
    if (f < hoy) { vencidas.push(n); continue; }
    proxima = { n, fecha: f }; break;
  }
  if (!proxima && vencidas.length) proxima = { n: vencidas[0], fecha: fechaCuotaCredito(cr, vencidas[0]) };
  const terminado = cr.cerrado || saldo <= 0.009 || cuotasPagadas >= cr.num_cuotas;
  return { pagos, pagado, saldo, cuotasPagadas, faltan: Math.max(0, cr.num_cuotas - cuotasPagadas), proxima: terminado ? null : proxima, vencidas: terminado ? [] : vencidas, pct: Math.min(100, pagado / Number(cr.monto_total) * 100), terminado };
}
const creditosActivos = () => S.creditos.filter(cr => !estadoCredito(cr).terminado);

function vistaCreditos() {
  if (S.creditoSel && S.creditos.some(c => c.id === S.creditoSel)) return vistaCreditoDetalle(S.creditos.find(c => c.id === S.creditoSel));
  const activos = S.creditos.map(cr => ({ cr, E: estadoCredito(cr) })).sort((a, b) => a.E.terminado - b.E.terminado || (a.E.proxima?.fecha || '9').localeCompare(b.E.proxima?.fecha || '9'));
  const deuda = suma(activos.filter(x => !x.E.terminado), x => aSoles(x.E.saldo, x.cr.moneda));
  const alMes = suma(activos.filter(x => !x.E.terminado), x => aSoles(x.cr.cuota, x.cr.moneda));
  const hoy = L.hoyISO();
  return `
  <div class="card hero" style="padding:16px">
    <div class="label">Lo que aún debes en créditos</div>
    <div class="big num" style="font-size:32px;margin-bottom:6px"><small>S/</small>${fmt.format(deuda)}</div>
    <div class="label">Pagas <b class="num">${soles(alMes)}</b> al mes en ${activos.filter(x => !x.E.terminado).length} crédito${activos.filter(x => !x.E.terminado).length === 1 ? '' : 's'}</div>
  </div>
  <button class="btn sm" data-act="credito" data-v="" style="width:100%;margin-bottom:14px">+ Nuevo crédito</button>
  ${activos.length ? activos.map(({ cr, E }) => {
    const t = tipoCredito(cr.tipo); const pr = E.proxima;
    const dias = pr ? L.diasEntre(hoy, pr.fecha) : null;
    const badge = E.terminado ? '<span class="badge ok">✓ Pagado por completo</span>'
      : E.vencidas.length ? `<span class="badge bad">! ${E.vencidas.length} cuota${E.vencidas.length > 1 ? 's' : ''} vencida${E.vencidas.length > 1 ? 's' : ''}</span>`
      : dias <= 3 ? `<span class="badge warn">Cuota ${pr.n} vence ${dias === 0 ? 'hoy' : `en ${dias} d`}</span>` : `<span class="badge">Próxima: cuota ${pr.n} · ${L.fechaCorta(pr.fecha).slice(0, 5)}</span>`;
    return `<button class="card credito ${E.terminado ? 'fin' : ''}" data-act="vercredito" data-v="${cr.id}">
      <div class="crh"><span class="emo" style="font-size:22px">${t[1]}</span>
        <span class="grow"><b>${esc(cr.nombre)}</b><br><span class="tiny">${esc(t[2])}${cr.acreedor ? ' · ' + esc(cr.acreedor) : ''}</span></span>${ICON.chev}</div>
      <div class="ctrack" style="margin:12px 0 6px"><i style="width:${E.pct.toFixed(1)}%;background:var(--ok)"></i></div>
      <div class="crn"><span>Cuota <b>${E.cuotasPagadas}</b> de ${cr.num_cuotas} · faltan ${E.faltan}</span><span class="num">${Math.round(E.pct)}%</span></div>
      <div class="crk"><div><span class="tiny">Pagado</span><b class="num">${dinero(E.pagado, cr.moneda)}</b></div><div><span class="tiny">Debes</span><b class="num">${dinero(E.saldo, cr.moneda)}</b></div><div><span class="tiny">Cuota</span><b class="num">${dinero(cr.cuota, cr.moneda)}</b></div></div>
      <div style="margin-top:10px">${badge}</div>
    </button>`;
  }).join('') : '<div class="card empty"><div class="ico">🏦</div><b>No tienes créditos registrados</b><p class="tiny">Hipotecario, vehicular, un préstamo de un familiar… Registra cada pago con su captura y descarga el reporte cuando lo necesites.</p></div>'}`;
}

function vistaCreditoDetalle(cr) {
  const E = estadoCredito(cr); const t = tipoCredito(cr.tipo); const hoy = L.hoyISO();
  const previas = Number(cr.cuotas_previas || 0);
  // Próximas cuotas (vencidas + las 3 siguientes)
  const prox = []; const pagadasNum = new Set(E.pagos.map(p => p.numero));
  for (let n = previas + 1; n <= cr.num_cuotas && prox.length < 3 + E.vencidas.length; n++) if (!pagadasNum.has(n)) prox.push(n);
  // Pagos agrupados por mes en que se pagaron
  const grupos = {}; for (const p of [...E.pagos].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero - a.numero)) (grupos[L.periodo(p.fecha)] ??= []).push(p);
  const conCaptura = E.pagos.filter(p => p.comprobante).length;
  return `
  <button class="btn sm ghost" data-act="vercredito" data-v="" style="margin-bottom:12px">${ICON.back} Todos los créditos</button>
  <div class="card hero" style="padding:16px">
    <div class="label">${t[1]} ${esc(t[2])}${cr.acreedor ? ' · ' + esc(cr.acreedor) : ''}</div>
    <div style="font-size:20px;font-weight:800;margin:4px 0 10px;position:relative;z-index:1">${esc(cr.nombre)}</div>
    <div class="label">Debes</div>
    <div class="big num" style="font-size:30px;margin-bottom:8px">${dinero(E.saldo, cr.moneda)}</div>
    <div class="hbar"><i style="width:${E.pct.toFixed(1)}%"></i></div>
    <div class="hero-split">
      <div><span class="tiny-l">Pagado</span><b class="num">${dinero(E.pagado, cr.moneda)}</b></div>
      <div><span class="tiny-l">Total</span><b class="num">${dinero(cr.monto_total, cr.moneda)}</b></div>
      <div><span class="tiny-l">Cuotas</span><b class="num">${E.cuotasPagadas}/${cr.num_cuotas}</b></div>
    </div>
  </div>
  <div class="btnrow" style="margin-bottom:14px">
    ${E.terminado ? '' : `<button class="btn grow" data-act="pagocredito" data-v="${cr.id}">+ Registrar pago</button>`}
    <button class="btn ghost grow" data-act="reportecredito" data-v="${cr.id}">${ICON.pdf} Reporte PDF</button>
  </div>
  ${E.terminado ? '<div class="nota-a ok" style="margin-bottom:14px"><span class="ic">🎉</span><span><b>¡Crédito pagado por completo!</b></span></div>' : `
  <div class="card"><h3>Próximas cuotas <span class="tiny">faltan ${E.faltan} de ${cr.num_cuotas}</span></h3>
    ${prox.map(n => { const f = fechaCuotaCredito(cr, n); const d = L.diasEntre(hoy, f);
      return `<div class="row tap" data-act="pagocredito" data-v="${cr.id}" data-n="${n}">
        <span class="cnum ${d < 0 ? 'bad' : d <= 3 ? 'warn' : ''}">${n}</span>
        <div class="grow"><div class="t1">Cuota ${n} de ${cr.num_cuotas}</div><div class="t2">${d < 0 ? `Venció el ${L.fechaCorta(f)} (hace ${-d} días)` : d === 0 ? 'Vence hoy' : `Vence el ${L.diaSemana(f)} ${L.fechaCorta(f)} · en ${d} días`}</div></div>
        <div class="amt num">${dinero(cr.cuota, cr.moneda)}<div class="tiny" style="color:var(--brand-2)">Pagar ›</div></div></div>`; }).join('')}
  </div>`}
  <div class="card"><h3>Pagos registrados <span class="tiny">${E.pagos.length} pagos · ${conCaptura} con captura</span></h3>
    ${previas ? `<div class="row"><span class="cnum ok">✓</span><div class="grow"><div class="t1">Cuotas 1 a ${previas}</div><div class="t2">Pagadas antes de usar la app</div></div><div class="amt num">${dinero(cr.monto_previo, cr.moneda)}</div></div>` : ''}
    ${Object.keys(grupos).length ? Object.entries(grupos).map(([per, arr]) => `<div class="group-h" style="margin:12px 0 2px"><span>${capital(L.nombreMes(per))}</span><span class="num">${dinero(suma(arr), cr.moneda)}</span></div>
      ${arr.map(p => `<div class="row tap" data-act="verpago" data-v="${p.id}">
        <span class="cnum ok">${p.numero}</span>
        <div class="grow"><div class="t1">Cuota ${p.numero} · ${esc(p.medio)}</div><div class="t2">Pagado el ${L.fechaCorta(p.fecha)}${p.operacion ? ' · Op. ' + esc(p.operacion) : ''}</div></div>
        <div class="amt num">${dinero(p.monto, cr.moneda)}<div class="tiny">${p.comprobante ? '📎 Captura' : '<span class="txt-warn">Sin captura</span>'}</div></div></div>`).join('')}`).join('')
      : (previas ? '' : '<p class="tiny">Aún no registras pagos.</p>')}
  </div>
  <div class="card"><h3>Datos del crédito</h3>
    <div class="subrow"><span class="grow">Cuota mensual</span><b class="num">${dinero(cr.cuota, cr.moneda)}</b></div>
    <div class="subrow"><span class="grow">Primera cuota</span><b>${L.fechaCorta(cr.primera_fecha)}</b></div>
    <div class="subrow"><span class="grow">Última cuota</span><b>${L.fechaCorta(fechaCuotaCredito(cr, cr.num_cuotas))}</b></div>
    ${cr.notas ? `<div class="subrow"><span class="grow">Notas</span><span>${esc(cr.notas)}</span></div>` : ''}
    <button class="btn ghost" data-act="credito" data-v="${cr.id}" style="margin-top:10px">Editar crédito</button>
  </div>`;
}

function formCredito(id) {
  const cr = id ? S.creditos.find(c => c.id === id) : null;
  const F = cr ? { ...cr } : { nombre: '', tipo: 'hipotecario', acreedor: '', moneda: 'PEN', monto_total: '', num_cuotas: 12, cuota: '', primera_fecha: L.hoyISO(), cuotas_previas: 0, monto_previo: '', notas: '' };
  let cuotaManual = !!cr, previoManual = !!cr;
  abrirHoja(cr ? 'Editar crédito' : 'Nuevo crédito', `
    <div class="field"><span class="lbl">Tipo de crédito</span><div class="chips-sel" id="cr-tipo">${TIPOS_CREDITO.map(t => `<button type="button" class="chip-sel cat ${t[0] === F.tipo ? 'on' : ''}" data-id="${t[0]}"><span>${t[1]}</span>${t[2]}</button>`).join('')}</div></div>
    <div class="field"><label>Nombre</label><input class="input" id="cr-nom" value="${esc(F.nombre)}" placeholder="Ej. Departamento Los Olivos, Auto Kia, Préstamo tío Carlos"></div>
    <div class="field"><label>¿A quién le pagas?</label><input class="input" id="cr-acr" value="${esc(F.acreedor)}" placeholder="Ej. BCP, Interbank, Carlos Morzán"></div>
    <div class="field"><div class="lblrow"><label>Monto total a pagar</label><div class="seg mini" id="cr-mon"><button type="button" data-m="PEN" class="${F.moneda !== 'USD' ? 'on' : ''}">S/</button><button type="button" data-m="USD" class="${F.moneda === 'USD' ? 'on' : ''}">US$</button></div></div>
      <div class="money"><span class="cr-ms">${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num ${F.moneda === 'USD' ? 'usd' : ''}" id="cr-total" type="number" inputmode="decimal" step="0.01" value="${F.monto_total}"></div>
      <span class="tiny">Lo que pagarás en total sumando todas las cuotas (con intereses).</span></div>
    <div class="two">
      <div class="field"><label>Número de cuotas</label><input class="input num" id="cr-n" type="number" inputmode="numeric" min="1" max="600" value="${F.num_cuotas}"></div>
      <div class="field"><label>Cuota mensual</label><div class="money sm"><span class="cr-ms">${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num" id="cr-cuota" type="number" inputmode="decimal" step="0.01" value="${F.cuota}"></div></div>
    </div>
    <div class="field"><label>Vencimiento de la cuota 1</label><input class="input" id="cr-fecha" type="date" value="${F.primera_fecha}"><span class="tiny">Las demás cuotas vencen el mismo día de cada mes.</span></div>
    <div class="card" style="padding:12px 14px;margin-bottom:14px">
      <b style="font-size:14px">¿Ya venías pagando este crédito?</b>
      <p class="tiny" style="margin:2px 0 10px">Pon cuántas cuotas pagaste antes de usar la app, así no tienes que registrarlas una por una.</p>
      <div class="two">
        <div class="field" style="margin:0"><label>Cuotas ya pagadas</label><input class="input num" id="cr-prev" type="number" inputmode="numeric" min="0" value="${F.cuotas_previas || 0}"></div>
        <div class="field" style="margin:0"><label>Monto ya pagado</label><div class="money sm"><span class="cr-ms">${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num" id="cr-mprev" type="number" inputmode="decimal" step="0.01" value="${F.monto_previo || ''}"></div></div>
      </div>
    </div>
    <div class="field"><label>Notas (opcional)</label><input class="input" id="cr-notas" value="${esc(F.notas || '')}" placeholder="Ej. TEA 9.5%, código de préstamo 00123"></div>
    <div class="preview"><div class="why" id="cr-prev-txt"></div></div>
    <div class="err" id="cr-err"></div>
    <button class="btn" id="cr-save">Guardar crédito</button>
    ${cr ? '<button class="btn danger" id="cr-del" style="margin-top:10px">Eliminar crédito (y sus pagos y capturas)</button>' : ''}`, (sh) => {
    const leer = () => {
      F.nombre = $('#cr-nom', sh).value.trim(); F.acreedor = $('#cr-acr', sh).value.trim(); F.monto_total = r2($('#cr-total', sh).value);
      F.num_cuotas = Math.max(1, Math.min(600, parseInt($('#cr-n', sh).value) || 1)); F.primera_fecha = $('#cr-fecha', sh).value;
      F.cuotas_previas = Math.max(0, Math.min(F.num_cuotas, parseInt($('#cr-prev', sh).value) || 0)); F.notas = $('#cr-notas', sh).value.trim();
      if (!cuotaManual && F.monto_total) $('#cr-cuota', sh).value = r2(F.monto_total / F.num_cuotas).toFixed(2);
      F.cuota = r2($('#cr-cuota', sh).value);
      if (!previoManual) $('#cr-mprev', sh).value = F.cuotas_previas ? r2(F.cuotas_previas * F.cuota).toFixed(2) : '';
      F.monto_previo = r2($('#cr-mprev', sh).value);
      const ult = F.primera_fecha ? fechaCuotaCredito(F, F.num_cuotas) : '';
      $('#cr-prev-txt', sh).innerHTML = F.monto_total && F.primera_fecha ? `${F.num_cuotas} cuotas de <b>${dinero(F.cuota, F.moneda)}</b>, del ${L.fechaCorta(F.primera_fecha)} al ${L.fechaCorta(ult)}.` +
        (F.cuotas_previas ? `<br>Ya pagaste ${F.cuotas_previas} cuotas (${dinero(F.monto_previo, F.moneda)}); te faltarían <b>${F.num_cuotas - F.cuotas_previas}</b> y debes <b>${dinero(Math.max(0, F.monto_total - F.monto_previo), F.moneda)}</b>.` : '') : 'Completa el monto y la fecha.';
    };
    sh.querySelectorAll('input').forEach(i => i.addEventListener('input', leer));
    $('#cr-cuota', sh).addEventListener('input', () => { cuotaManual = true; });
    $('#cr-mprev', sh).addEventListener('input', () => { previoManual = true; });
    grupoChips(sh, '#cr-tipo', (v) => { F.tipo = v; });
    $('#cr-mon', sh).onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; F.moneda = b.dataset.m; sh.querySelectorAll('#cr-mon button').forEach(k => k.classList.toggle('on', k === b)); sh.querySelectorAll('.cr-ms').forEach(k => { k.textContent = F.moneda === 'USD' ? 'US$' : 'S/'; }); leer(); };
    $('#cr-save', sh).onclick = async () => {
      leer(); const err = $('#cr-err', sh);
      if (!F.nombre) { err.textContent = 'Ponle un nombre al crédito'; return; }
      if (!(F.monto_total > 0)) { err.textContent = 'Ingresa el monto total'; return; }
      if (!(F.cuota > 0)) { err.textContent = 'Ingresa la cuota mensual'; return; }
      if (!F.primera_fecha) { err.textContent = 'Elige la fecha de la cuota 1'; return; }
      const datos = { nombre: F.nombre, tipo: F.tipo, acreedor: F.acreedor, moneda: F.moneda, monto_total: F.monto_total, num_cuotas: F.num_cuotas, cuota: F.cuota, primera_fecha: F.primera_fecha, cuotas_previas: F.cuotas_previas, monto_previo: F.monto_previo || 0, notas: F.notas };
      try {
        if (cr) { await db.actualizar('creditos', cr.id, datos); Object.assign(cr, datos); }
        else { const n = { id: uid(), ...datos, cerrado: false }; await db.insertar('creditos', n); S.creditos.push(n); S.creditoSel = n.id; }
        cerrarHoja(); toast('Crédito guardado 🏦'); S.tab = 'creditos'; render();
      } catch (e) { err.textContent = e.message; }
    };
    if (cr) $('#cr-del', sh).onclick = async () => {
      if (!confirm(`¿Eliminar "${cr.nombre}" con todos sus pagos y capturas? No se puede deshacer.`)) return;
      try {
        for (const p of pagosDe(cr.id)) if (p.comprobante) await db.borrarArchivo(p.comprobante).catch(() => {});
        await db.borrar('creditos', cr.id); if (modoDemo) await db.borrarDonde('pagos_credito', 'credito_id', cr.id);
        S.creditos = S.creditos.filter(c => c.id !== cr.id); S.pagosCredito = S.pagosCredito.filter(p => p.credito_id !== cr.id); S.creditoSel = null;
        cerrarHoja(); toast('Crédito eliminado'); render();
      } catch (e) { toast(e.message); }
    };
    leer();
  });
}

function formPagoCredito(crId, pagoId = null, nSug = null) {
  const cr = S.creditos.find(c => c.id === crId); if (!cr) return;
  const pg = pagoId ? S.pagosCredito.find(p => p.id === pagoId) : null;
  const E = estadoCredito(cr);
  const n0 = pg ? pg.numero : (nSug || E.vencidas[0] || E.proxima?.n || E.cuotasPagadas + 1);
  const F = pg ? { ...pg } : { numero: n0, fecha: L.hoyISO(), monto: cr.cuota, medio: pref.get('medio') || 'Transferencia', operacion: '', nota: '' };
  let archivo = null, quitar = false;
  abrirHoja(pg ? 'Editar pago' : 'Registrar pago', `
    <div class="preview"><div class="why" id="pc-info"></div></div>
    <div class="two">
      <div class="field"><label>Cuota número</label><input class="input num" id="pc-n" type="number" inputmode="numeric" min="1" max="${cr.num_cuotas}" value="${F.numero}"></div>
      <div class="field"><label>Fecha de pago</label><input class="input" id="pc-fecha" type="date" value="${F.fecha}"></div>
    </div>
    <div class="field"><label>Monto pagado</label><div class="money"><span>${cr.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num ${cr.moneda === 'USD' ? 'usd' : ''}" id="pc-monto" type="number" inputmode="decimal" step="0.01" value="${F.monto}"></div></div>
    <div class="field"><span class="lbl">¿Cómo pagaste?</span><div class="chips-sel" id="pc-medio">${MEDIOS_PAGO.map(m => `<button type="button" class="chip-sel ${m === F.medio ? 'on' : ''}" data-id="${m}">${m}</button>`).join('')}</div></div>
    <div class="field"><label>N° de operación (opcional)</label><input class="input" id="pc-op" value="${esc(F.operacion || '')}" placeholder="Código que sale en la constancia"></div>
    <div class="field"><label>Nota (opcional)</label><input class="input" id="pc-nota" value="${esc(F.nota || '')}"></div>
    <div class="field"><span class="lbl">Captura del comprobante</span>
      <label class="captura" id="pc-cap"><input type="file" accept="image/*" id="pc-file" class="hidden">
        <span id="pc-cap-txt">${pg?.comprobante ? '📎 Ya tiene captura · toca para cambiarla' : '📷 Adjuntar captura (foto o pantallazo)'}</span></label>
      <img id="pc-img" class="capprev hidden" alt="Vista previa del comprobante">
      ${pg?.comprobante ? '<button type="button" class="btn sm ghost" id="pc-quitar" style="margin-top:8px">Quitar captura</button>' : ''}
      <span class="tiny">Se guarda comprimida (≈200 KB) para no gastar espacio.</span></div>
    <div class="err" id="pc-err"></div>
    <button class="btn" id="pc-save">${pg ? 'Guardar cambios' : 'Guardar pago'}</button>`, (sh) => {
    const info = () => { const n = parseInt($('#pc-n', sh).value) || 1; const f = fechaCuotaCredito(cr, n);
      const ya = S.pagosCredito.some(p => p.credito_id === cr.id && p.numero === n && p.id !== pg?.id);
      $('#pc-info', sh).innerHTML = `<b>${esc(cr.nombre)}</b><br>Cuota <b>${n} de ${cr.num_cuotas}</b> · vence el ${L.fechaCorta(f)}${ya ? '<br><span class="txt-warn">Esta cuota ya tiene un pago; este se sumará como pago adicional.</span>' : ''}`; };
    $('#pc-n', sh).addEventListener('input', info); info();
    grupoChips(sh, '#pc-medio', (v) => { F.medio = v; });
    $('#pc-file', sh).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      $('#pc-cap-txt', sh).textContent = 'Procesando imagen…';
      try { archivo = await aJpeg(f, 1400, 0.72); quitar = false;
        const img = $('#pc-img', sh); img.src = URL.createObjectURL(archivo.blob); img.classList.remove('hidden');
        $('#pc-cap-txt', sh).textContent = `✓ Captura lista (${Math.round(archivo.bytes.length / 1024)} KB) · toca para cambiarla`;
      } catch { $('#pc-cap-txt', sh).textContent = 'No se pudo leer la imagen, prueba con otra'; }
    };
    const qb = $('#pc-quitar', sh); if (qb) qb.onclick = () => { quitar = true; archivo = null; $('#pc-cap-txt', sh).textContent = 'Se quitará la captura al guardar'; $('#pc-img', sh).classList.add('hidden'); };
    $('#pc-save', sh).onclick = async () => {
      const err = $('#pc-err', sh); const monto = r2($('#pc-monto', sh).value); const n = parseInt($('#pc-n', sh).value);
      if (!(n >= 1 && n <= cr.num_cuotas)) { err.textContent = `La cuota debe estar entre 1 y ${cr.num_cuotas}`; return; }
      if (!(monto > 0)) { err.textContent = 'Ingresa el monto'; return; }
      const b = $('#pc-save', sh); b.disabled = true; b.textContent = archivo ? 'Subiendo captura…' : 'Guardando…';
      try {
        const id = pg?.id || uid();
        let comprobante = pg?.comprobante || null;
        if (archivo) { const ruta = `${modoDemo ? 'demo' : S.sesion.user.id}/${cr.id}/${id}.jpg`; await db.subirArchivo(ruta, archivo.blob); comprobante = ruta; }
        else if (quitar && comprobante) { await db.borrarArchivo(comprobante).catch(() => {}); comprobante = null; }
        const datos = { credito_id: cr.id, numero: n, fecha: $('#pc-fecha', sh).value || L.hoyISO(), monto, medio: F.medio, operacion: $('#pc-op', sh).value.trim(), nota: $('#pc-nota', sh).value.trim(), comprobante };
        if (pg) { await db.actualizar('pagos_credito', pg.id, datos); Object.assign(pg, datos); }
        else { const nuevo = { id, ...datos }; await db.insertar('pagos_credito', nuevo); S.pagosCredito.push(nuevo); }
        pref.set('medio', F.medio);
        cerrarHoja(); toast(`Cuota ${n} registrada ✓`); S.tab = 'creditos'; S.creditoSel = cr.id; render();
        if (estadoCredito(cr).terminado) setTimeout(() => toast('🎉 ¡Terminaste de pagar este crédito!'), 2700);
      } catch (e) { err.textContent = 'No se pudo guardar: ' + e.message; b.disabled = false; b.textContent = 'Reintentar'; }
    };
  });
}

const _urls = {}; // caché de enlaces firmados (ahorra consultas a Supabase)
async function urlComprobante(ruta) {
  const c = _urls[ruta]; if (c && c.hasta > Date.now()) return c.url;
  const url = await db.urlArchivo(ruta); _urls[ruta] = { url, hasta: Date.now() + 50 * 60 * 1000 }; return url;
}

function verPago(pagoId) {
  const p = S.pagosCredito.find(x => x.id === pagoId); if (!p) return;
  const cr = S.creditos.find(c => c.id === p.credito_id);
  abrirHoja(`Cuota ${p.numero} de ${cr.num_cuotas}`, `
    <div class="preview">
      <div class="cq"><span>Crédito</span><b>${esc(cr.nombre)}</b></div>
      <div class="cq"><span>Monto</span><b class="num">${dinero(p.monto, cr.moneda)}</b></div>
      <div class="cq"><span>Pagado el</span><b>${L.diaSemana(p.fecha)} ${L.fechaCorta(p.fecha)}</b></div>
      <div class="cq"><span>Vencía el</span><b>${L.fechaCorta(fechaCuotaCredito(cr, p.numero))}</b></div>
      <div class="cq"><span>Medio</span><b>${esc(p.medio)}</b></div>
      ${p.operacion ? `<div class="cq"><span>N° de operación</span><b>${esc(p.operacion)}</b></div>` : ''}
      ${p.nota ? `<div class="cq"><span>Nota</span><b>${esc(p.nota)}</b></div>` : ''}
    </div>
    <div id="vp-img">${p.comprobante ? '<p class="tiny">Cargando captura…</p>' : '<div class="nota-a warn"><span class="ic">📎</span><span>Este pago no tiene captura. Edítalo para adjuntarla.</span></div>'}</div>
    <div class="btnrow" style="margin-top:12px">
      <button class="btn ghost grow" data-act="editpago" data-v="${p.id}">Editar</button>
      <button class="btn danger grow" id="vp-del">Eliminar</button>
    </div>`, async (sh) => {
    $('#vp-del', sh).onclick = async () => {
      if (!confirm(`¿Eliminar el pago de la cuota ${p.numero}${p.comprobante ? ' y su captura' : ''}?`)) return;
      try { if (p.comprobante) await db.borrarArchivo(p.comprobante).catch(() => {}); await db.borrar('pagos_credito', p.id);
        S.pagosCredito = S.pagosCredito.filter(x => x.id !== p.id); cerrarHoja(); toast('Pago eliminado'); render(); } catch (e) { toast(e.message); }
    };
    if (p.comprobante) {
      try { const url = await urlComprobante(p.comprobante);
        $('#vp-img', sh).innerHTML = `<img src="${url}" class="capfull" alt="Comprobante de la cuota ${p.numero}"><a class="btn sm ghost" href="${url}" target="_blank" rel="noopener" style="margin-top:8px;width:100%">Abrir imagen en grande</a>`;
      } catch (e) { $('#vp-img', sh).innerHTML = `<p class="tiny txt-bad">No se pudo cargar la captura: ${esc(e.message)}</p>`; }
    }
  });
}

/** Reporte PDF consolidado del crédito, con las capturas incrustadas como imágenes. */
async function reporteCredito(crId) {
  const cr = S.creditos.find(c => c.id === crId); if (!cr) return;
  const E = estadoCredito(cr); const t = tipoCredito(cr.tipo);
  const pagos = [...E.pagos].sort((a, b) => a.numero - b.numero || a.fecha.localeCompare(b.fecha));
  const conImg = pagos.filter(p => p.comprobante);
  abrirHoja('Reporte PDF', `<div class="preview"><div class="why" id="rp-est">Preparando el reporte de <b>${esc(cr.nombre)}</b>…</div></div><div id="rp-acc"></div>`, async (sh) => {
    const est = (h) => { $('#rp-est', sh).innerHTML = h; };
    try {
      // 1) Descargar y preparar capturas
      const imgs = {};
      for (let i = 0; i < conImg.length; i++) {
        est(`Agregando capturas al reporte… ${i + 1} de ${conImg.length}`);
        try { const url = await urlComprobante(conImg[i].comprobante); imgs[conImg[i].id] = await aJpeg(url, 1300, 0.78); } catch { imgs[conImg[i].id] = null; }
      }
      est('Armando el PDF…');
      const doc = new PDF(); const M = 40, AN = doc.W - M * 2; const verde = [0.06, 0.24, 0.18], gris = [0.42, 0.47, 0.44];
      const ahora = new Date(); const genTxt = `${L.fechaCorta(L.hoyISO())} ${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
      // Encabezado
      doc.rect(0, 0, doc.W, 92, { fill: verde });
      doc.texto(M, 34, 'REPORTE DE PAGOS DE CRÉDITO', { size: 10, bold: true, color: [0.85, 0.95, 0.42] });
      doc.texto(M, 60, cr.nombre, { size: 20, bold: true, color: [1, 1, 1], maxW: AN });
      doc.texto(M, 78, `${t[2]}${cr.acreedor ? ' · Acreedor: ' + cr.acreedor : ''}`, { size: 10, color: [0.85, 0.9, 0.87], maxW: AN });
      // Resumen
      let y = 118;
      const datos = [['Monto total', dinero(cr.monto_total, cr.moneda)], ['Cuota mensual', dinero(cr.cuota, cr.moneda)], ['Cuotas pagadas', `${E.cuotasPagadas} de ${cr.num_cuotas}`],
        ['Total pagado', dinero(E.pagado, cr.moneda)], ['Saldo pendiente', dinero(E.saldo, cr.moneda)], ['Avance', `${E.pct.toFixed(1)}%`],
        ['Primera cuota', L.fechaCorta(cr.primera_fecha)], ['Última cuota', L.fechaCorta(fechaCuotaCredito(cr, cr.num_cuotas))], ['Pagos con captura', `${conImg.length} de ${pagos.length}`]];
      const cw = AN / 3;
      datos.forEach((d, i) => { const x = M + (i % 3) * cw, yy = y + Math.floor(i / 3) * 42;
        doc.rect(x + 2, yy, cw - 4, 36, { fill: [0.96, 0.95, 0.93] });
        doc.texto(x + 10, yy + 14, d[0], { size: 8, color: gris }); doc.texto(x + 10, yy + 29, d[1], { size: 11.5, bold: true }); });
      y += 3 * 42 + 6;
      doc.rect(M, y, AN, 8, { fill: [0.9, 0.9, 0.87] }); doc.rect(M, y, AN * Math.min(1, E.pct / 100), 8, { fill: [0.12, 0.54, 0.36] });
      y += 22;
      if (cr.notas) { y += doc.parrafo(M, y, 'Notas: ' + cr.notas, AN, { size: 9, color: gris }) + 4; }
      // Tabla de pagos
      const cols = [['Cuota', 40], ['Vencía', 58], ['Pagado el', 58], ['Monto', 78, 'right'], ['Medio', 82], ['N° operación', 112], ['Captura', 87]];
      const fila = (vals, yy, { head = false, shade = false } = {}) => {
        if (head) doc.rect(M, yy - 12, AN, 18, { fill: verde }); else if (shade) doc.rect(M, yy - 12, AN, 18, { fill: [0.97, 0.97, 0.95] });
        let x = M + 6; cols.forEach((c, i) => { const w = c[1]; const right = c[2] === 'right';
          doc.texto(right ? x + w - 10 : x, yy, vals[i], { size: 8.5, bold: head, color: head ? [1, 1, 1] : [0.1, 0.13, 0.11], align: right ? 'right' : 'left', maxW: w - 8 }); x += w; });
      };
      doc.texto(M, y, 'Detalle de pagos', { size: 13, bold: true }); y += 20;
      fila(cols.map(c => c[0]), y, { head: true }); y += 18;
      let anexo = 0; const anexos = {};
      for (const p of conImg) if (imgs[p.id]) anexos[p.id] = ++anexo;
      const filas = [];
      if (cr.cuotas_previas) filas.push([`1-${cr.cuotas_previas}`, '', '', dinero(cr.monto_previo, cr.moneda), 'Antes del registro', '', '']);
      for (const p of pagos) filas.push([String(p.numero), L.fechaCorta(fechaCuotaCredito(cr, p.numero)), L.fechaCorta(p.fecha), dinero(p.monto, cr.moneda), p.medio, p.operacion || '-', anexos[p.id] ? `Sí · Anexo ${anexos[p.id]}` : p.comprobante ? 'No disponible' : 'Sin captura']);
      filas.forEach((v, i) => {
        if (y > doc.H - 70) { doc.nueva(); y = 50; fila(cols.map(c => c[0]), y, { head: true }); y += 18; }
        fila(v, y, { shade: i % 2 === 1 }); y += 18;
      });
      doc.linea(M, y - 8, M + AN, y - 8);
      doc.texto(M + 6, y + 6, 'TOTAL PAGADO', { size: 9, bold: true }); doc.texto(M + 6 + 40 + 58 + 58 + 78 - 10, y + 6, dinero(E.pagado, cr.moneda), { size: 9, bold: true, align: 'right' });
      if (!pagos.length && !cr.cuotas_previas) { y += 24; doc.texto(M, y, 'Aún no hay pagos registrados.', { size: 10, color: gris }); }
      // Anexos: una captura por página, con sus datos
      for (const p of conImg) {
        const im = imgs[p.id]; if (!im) continue;
        doc.nueva(); let yy = 46;
        doc.texto(M, yy, `ANEXO ${anexos[p.id]} · COMPROBANTE DE LA CUOTA ${p.numero} DE ${cr.num_cuotas}`, { size: 10, bold: true, color: [0.12, 0.42, 0.31] }); yy += 20;
        doc.texto(M, yy, `${dinero(p.monto, cr.moneda)} · pagado el ${L.diaSemana(p.fecha)} ${L.fechaCorta(p.fecha)} · ${p.medio}${p.operacion ? ' · Op. ' + p.operacion : ''}`, { size: 11, bold: true, maxW: AN }); yy += 16;
        if (p.nota) { yy += doc.parrafo(M, yy, p.nota, AN, { size: 9, color: gris }); }
        yy += 8;
        const maxW = AN, maxH = doc.H - yy - 50; const k = Math.min(maxW / im.w, maxH / im.h);
        const w = im.w * k, h = im.h * k; const x = M + (AN - w) / 2;
        doc.rect(x - 1, yy - 1, w + 2, h + 2, { stroke: [0.8, 0.8, 0.77] });
        doc.imagen(im.bytes, im.w, im.h, x, yy, w, h);
      }
      // Pie de página en todas las hojas
      const total = doc.paginas.length;
      doc.paginas.forEach((ops, i) => { doc.ops = ops; doc.linea(M, doc.H - 34, M + AN, doc.H - 34);
        doc.texto(M, doc.H - 20, `Control de Deudas · ${cr.nombre} · generado el ${genTxt}`, { size: 8, color: gris, maxW: AN - 80 });
        doc.texto(M + AN, doc.H - 20, `Página ${i + 1} de ${total}`, { size: 8, color: gris, align: 'right' }); });
      const blob = doc.blob();
      const nombre = `Reporte_${cr.nombre.replace(/[^\wÁÉÍÓÚáéíóúÑñ]+/g, '_')}_${L.hoyISO()}.pdf`;
      const file = new File([blob], nombre, { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      est(`✓ Reporte listo: ${pagos.length} pago${pagos.length === 1 ? '' : 's'}${conImg.length ? `, ${Object.keys(anexos).length} captura${Object.keys(anexos).length === 1 ? '' : 's'} incluida${Object.keys(anexos).length === 1 ? '' : 's'} como imagen` : ''} · ${total} página${total > 1 ? 's' : ''} · ${Math.max(1, Math.round(blob.size / 1024))} KB`);
      const puedeCompartir = navigator.canShare && navigator.canShare({ files: [file] });
      $('#rp-acc', sh).innerHTML = `<a class="btn" href="${url}" download="${esc(nombre)}" style="margin-top:4px">${ICON.pdf} Descargar PDF</a>
        ${puedeCompartir ? `<button class="btn ghost" id="rp-share" style="margin-top:10px">Compartir (WhatsApp, correo…)</button>` : ''}
        <a class="btn ghost" href="${url}" target="_blank" rel="noopener" style="margin-top:10px">Ver el PDF</a>`;
      const sb = $('#rp-share', sh); if (sb) sb.onclick = () => navigator.share({ files: [file], title: nombre }).catch(() => {});
      window.__ultimoPDF = blob;
    } catch (e) { est(`<span class="txt-bad">No se pudo generar el reporte: ${esc(e.message)}</span>`); }
  });
}

// ===================== Reparar cuotas del Excel antiguo =====================
/** En el Excel cada cuota era una fila suelta: a veces faltaron las últimas cuotas o se anotaron con otro nombre. */
function analizarHistorial() {
  const series = {};
  for (const c of S.compras) {
    if (!c.importado || !c.cuota_ref) continue;
    const [n, t] = c.cuota_ref.split('/').map(Number); if (!(t > 1)) continue;
    (series[`${c.tarjeta_id}|${c.fecha_compra}|${t}`] ??= []).push({ c, n, t });
  }
  const palabras = (d) => new Set(normalizar(d).split(/[^a-z0-9]+/).filter(w => w.length > 3 && !/^\d+$/.test(w)));
  const faltan = [], renombrar = [];
  for (const filas of Object.values(series)) {
    // Agrupa por monto; une grupos sin cuotas repetidas que comparten alguna palabra (ej. "aceite")
    let grupos = Object.values(filas.reduce((a, f) => { (a[r2(f.c.monto_total)] ??= []).push(f); return a; }, {}));
    let unido = true;
    while (unido) { unido = false;
      for (let i = 0; i < grupos.length && !unido; i++) for (let j = i + 1; j < grupos.length && !unido; j++) {
        const ni = new Set(grupos[i].map(f => f.n)); const choque = grupos[j].some(f => ni.has(f.n));
        const pi = new Set(grupos[i].flatMap(f => [...palabras(f.c.descripcion)])); const comun = grupos[j].some(f => [...palabras(f.c.descripcion)].some(w => pi.has(w)));
        if (!choque && comun) { grupos[i] = grupos[i].concat(grupos[j]); grupos.splice(j, 1); unido = true; }
      } }
    for (const g of grupos) {
      g.sort((a, b) => a.n - b.n); const primero = g[0], ultimo = g[g.length - 1]; const t = primero.t; const nums = new Set(g.map(f => f.n));
      for (let k = primero.n + 1; k <= t; k++) if (!nums.has(k)) {
        const tj = tarjetaDe(ultimo.c.tarjeta_id);
        faltan.push({ base: ultimo.c, n: k, t, monto: r2(ultimo.c.monto_total), fecha_pago: L.sumarMeses(ultimo.c.primera_fecha_pago, k - ultimo.n, tj.dia_pago || L.partes(ultimo.c.primera_fecha_pago).d), descripcion: primero.c.descripcion });
      }
      for (const f of g.slice(1)) if (normalizar(f.c.descripcion) !== normalizar(primero.c.descripcion)) renombrar.push({ c: f.c, n: f.n, t, nuevo: primero.c.descripcion });
    }
  }
  return { faltan, renombrar };
}
function abrirReparacion() {
  const { faltan, renombrar } = analizarHistorial();
  if (!faltan.length && !renombrar.length) { toast('Tu historial de cuotas está completo ✓'); return; }
  abrirHoja('🔧 Revisar cuotas del historial', `
    <p class="tiny" style="margin:-4px 0 12px">En el Excel antiguo cada cuota era una fila aparte. Encontré esto (no cambio nada hasta que confirmes):</p>
    ${faltan.length ? `<div class="group-h" style="margin-top:0"><span>Cuotas que faltaron anotar</span><span>${faltan.length}</span></div>
      <div class="card" style="padding-top:6px;padding-bottom:6px">${faltan.map(x => `<div class="row"><span class="cnum warn">${x.n}</span><div class="grow"><div class="t1">${esc(x.descripcion)}</div><div class="t2">Cuota ${x.n}/${x.t} · ${esc(tarjetaDe(x.base.tarjeta_id).nombre)} · paga ${L.fechaCorta(x.fecha_pago)}</div></div><div class="amt num">${soles(x.monto)}</div></div>`).join('')}</div>` : ''}
    ${renombrar.length ? `<div class="group-h"><span>Misma compra con otro nombre</span><span>${renombrar.length}</span></div>
      <div class="card" style="padding-top:6px;padding-bottom:6px">${renombrar.map(x => `<div class="row"><span class="cnum">${x.n}</span><div class="grow"><div class="t2">Cuota ${x.n}/${x.t}: <s>${esc(x.c.descripcion)}</s></div><div class="t1">→ ${esc(x.nuevo)}</div></div></div>`).join('')}</div>` : ''}
    <button class="btn" id="rh-ok">Corregir todo</button>
    <button class="btn ghost" id="rh-no" style="margin-top:10px">Ahora no</button>`, (sh) => {
    $('#rh-no', sh).onclick = () => { pref.set('rep-hist', 'omitido'); cerrarHoja(); render(); };
    $('#rh-ok', sh).onclick = async () => {
      const b = $('#rh-ok', sh); b.disabled = true; b.textContent = 'Corrigiendo…';
      try {
        const compras = [], cuotas = [];
        for (const x of faltan) {
          const id = uid(); const c = x.base;
          compras.push({ id, persona_id: c.persona_id, tarjeta_id: c.tarjeta_id, categoria_id: c.categoria_id || null, descripcion: x.descripcion, monto_total: x.monto, moneda: c.moneda || 'PEN', num_cuotas: 1,
            fecha_compra: c.fecha_compra, primera_fecha_pago: x.fecha_pago, pago_manual: true, importado: true, cuota_ref: `${x.n}/${x.t}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
          cuotas.push({ id: uid(), compra_id: id, numero: x.n, total: x.t, monto: x.monto, fecha_pago: x.fecha_pago });
        }
        if (compras.length) { await db.insertar('compras', compras); S.compras.push(...compras); await db.insertar('cuotas', cuotas); S.cuotas.push(...cuotas); }
        for (const x of renombrar) { await db.actualizar('compras', x.c.id, { descripcion: x.nuevo }); x.c.descripcion = x.nuevo; }
        pref.set('rep-hist', 'hecho'); cerrarHoja(); toast(`Listo: ${faltan.length} cuota${faltan.length === 1 ? '' : 's'} agregada${faltan.length === 1 ? '' : 's'} y ${renombrar.length} nombre${renombrar.length === 1 ? '' : 's'} corregido${renombrar.length === 1 ? '' : 's'}`); render();
      } catch (e) { b.disabled = false; b.textContent = 'Reintentar'; toast('Error: ' + e.message); }
    };
  });
}

// ===================== Préstamos =====================
const faltaPrestamo = (x) => r2(Number(x.monto) - Number(x.devuelto || 0));
function mensajePrestamo(x) {
  const p = personaDe(x.persona_id); const falta = faltaPrestamo(x);
  const vence = x.vence ? `${L.diaSemana(x.vence)} ${L.fechaCorta(x.vence)}` : '';
  const hoy = L.hoyISO();
  const cuando = !x.vence ? '' : x.vence < hoy ? ` Quedamos para el ${vence} 🙏.` : x.vence === hoy ? ' Quedamos para hoy 🙏.' : ` Quedamos para el ${vence}.`;
  return `Hola ${nombrePila(p.nombre)} 👋, ¿cómo estás? Te escribo para recordarte los *${dinero(falta, x.moneda)}* que te presté el ${L.fechaCorta(x.fecha).slice(0, 5)}${x.nota ? ` (${x.nota})` : ''}.${cuando}\nMe puedes yapear o plinear a este mismo número. ¡Gracias! 🙌`;
}
function vistaPrestamos() {
  const hoy = L.hoyISO();
  const pend = S.prestamos.filter(x => faltaPrestamo(x) > 0).sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999'));
  const hechos = S.prestamos.filter(x => faltaPrestamo(x) <= 0).sort((a, b) => (b.fecha_devuelto || b.fecha).localeCompare(a.fecha_devuelto || a.fecha)).slice(0, 15);
  const porCobrar = suma(pend.filter(x => x.tipo !== 'me_prestaron'), x => aSoles(faltaPrestamo(x), x.moneda));
  const porPagar = suma(pend.filter(x => x.tipo === 'me_prestaron'), x => aSoles(faltaPrestamo(x), x.moneda));
  const fila = (x) => {
    const p = personaDe(x.persona_id); const falta = faltaPrestamo(x); const yo = x.tipo === 'me_prestaron';
    const dias = x.vence ? L.diasEntre(hoy, x.vence) : null;
    const badge = falta <= 0 ? '<span class="badge ok">✓ Devuelto</span>' : dias == null ? '<span class="badge">Sin fecha</span>' : dias < 0 ? `<span class="badge bad">Venció hace ${-dias} d</span>` : dias === 0 ? '<span class="badge bad">Vence hoy</span>' : dias <= 3 ? `<span class="badge warn">Vence en ${dias} d</span>` : `<span class="badge">Vence ${L.fechaCorta(x.vence).slice(0, 5)}</span>`;
    return `<div class="prest">
      <div class="row tap" data-act="prestamo" data-v="${x.id}">
        <span class="avatar">${esc(iniciales(p.nombre))}</span>
        <div class="grow"><div class="t1">${yo ? 'Le debo a ' : ''}${esc(p.nombre)}</div>
          <div class="t2">${yo ? 'Me prestó' : 'Le presté'} el ${L.fechaCorta(x.fecha).slice(0, 5)}${x.nota ? ' · ' + esc(x.nota) : ''}</div><div style="margin-top:4px">${badge}</div></div>
        <div class="amt num">${dinero(falta > 0 ? falta : x.monto, x.moneda)}${Number(x.devuelto) > 0 && falta > 0 ? `<div class="tiny">de ${dinero(x.monto, x.moneda)}</div>` : ''}</div>
      </div>
      ${falta > 0 ? `<div class="btnrow" style="padding:0 0 10px 48px">
        ${yo ? '' : `<a class="btn sm wa grow" href="${linkWhatsApp(p, mensajePrestamo(x))}" target="_blank" rel="noopener">${ICON.wa} Recordarle</a>`}
        <button class="btn sm ghost grow" data-act="devolucion" data-v="${x.id}">${yo ? '💸 Ya le pagué' : '💰 Me devolvió'}</button></div>` : ''}
    </div>`;
  };
  return `
  <div class="card hero" style="padding:14px 16px">
    <div class="label">Te deben por préstamos</div>
    <div class="big num" style="font-size:30px;margin-bottom:4px"><small>S/</small>${fmt.format(porCobrar)}</div>
    ${porPagar > 0 ? `<div class="label">Tú debes: <b class="num">${soles(porPagar)}</b></div>` : '<div class="label">Anota lo que prestas y te aviso cuándo cobrar.</div>'}
  </div>
  <button class="btn sm" data-act="prestamo" data-v="" style="width:100%;margin-bottom:14px">+ Nuevo préstamo</button>
  ${pend.length ? `<div class="group-h"><span>Pendientes</span><span>${pend.length}</span></div><div class="card" style="padding-top:6px;padding-bottom:0">${pend.map(fila).join('')}</div>` : '<div class="card empty"><div class="ico">🤝</div><b>No tienes préstamos pendientes</b><p class="tiny">Ej. "Le presté S/ 20 a Luis hasta el viernes".</p></div>'}
  ${hechos.length ? `<div class="group-h"><span>Devueltos</span></div><div class="card" style="padding-top:6px;padding-bottom:0;opacity:.75">${hechos.map(fila).join('')}</div>` : ''}`;
}

function formPrestamo(id) {
  const x = id ? S.prestamos.find(k => k.id === id) : null;
  const pers = ordenar(S.personas).filter(p => p.activa || p.id === x?.persona_id);
  const pid = principalId();
  const F = x ? { ...x } : { tipo: 'preste', persona_id: pers.find(p => p.id !== pid)?.id || pers[0]?.id, monto: '', moneda: 'PEN', fecha: L.hoyISO(), vence: '', nota: '' };
  abrirHoja(x ? 'Editar préstamo' : 'Nuevo préstamo', `
    <div class="field"><div class="seg" id="pr-tipo"><button type="button" data-t="preste" class="${F.tipo !== 'me_prestaron' ? 'on' : ''}">🫴 Yo presté</button><button type="button" data-t="me_prestaron" class="${F.tipo === 'me_prestaron' ? 'on' : ''}">🙏 Me prestaron</button></div></div>
    <div class="field"><div class="lblrow"><label>Monto</label><div class="seg mini" id="pr-mon"><button type="button" data-m="PEN" class="${F.moneda !== 'USD' ? 'on' : ''}">S/</button><button type="button" data-m="USD" class="${F.moneda === 'USD' ? 'on' : ''}">US$</button></div></div>
      <div class="money"><span id="pr-mon-s">${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num" id="pr-monto" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="${F.monto}"></div></div>
    <div class="field"><span class="lbl" id="pr-quien-l">${F.tipo === 'me_prestaron' ? '¿Quién te prestó?' : '¿A quién le prestaste?'}</span><div class="chips-sel" id="pr-pers">${chipsPersonas(pers.filter(p => p.id !== pid), F.persona_id)}<button type="button" class="chip-sel add" id="pr-addp">+ Nueva</button></div></div>
    <div class="two">
      <div class="field"><label>Fecha del préstamo</label><input class="input" id="pr-fecha" type="date" value="${F.fecha}"></div>
      <div class="field"><label>Devuelve hasta</label><input class="input" id="pr-vence" type="date" value="${F.vence || ''}"></div>
    </div>
    <div class="field"><label>Nota (opcional)</label><input class="input" id="pr-nota" value="${esc(F.nota || '')}" placeholder="Ej. para su pasaje"></div>
    <p class="tiny" style="margin:-4px 0 12px">🔔 Te aviso por notificación antes de la fecha y el mismo día. Desde la lista puedes mandarle el recordatorio por WhatsApp.</p>
    <div class="err" id="pr-err"></div>
    <button class="btn" id="pr-save">Guardar préstamo</button>
    ${x ? '<button class="btn danger" id="pr-del" style="margin-top:10px">Eliminar</button>' : ''}`, (sh) => {
    $('#pr-tipo', sh).onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; F.tipo = b.dataset.t; sh.querySelectorAll('#pr-tipo button').forEach(k => k.classList.toggle('on', k === b)); $('#pr-quien-l', sh).textContent = F.tipo === 'me_prestaron' ? '¿Quién te prestó?' : '¿A quién le prestaste?'; };
    $('#pr-mon', sh).onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; F.moneda = b.dataset.m; sh.querySelectorAll('#pr-mon button').forEach(k => k.classList.toggle('on', k === b)); $('#pr-mon-s', sh).textContent = F.moneda === 'USD' ? 'US$' : 'S/'; $('#pr-monto', sh).classList.toggle('usd', F.moneda === 'USD'); };
    grupoChips(sh, '#pr-pers', (v) => { F.persona_id = v; });
    $('#pr-addp', sh).onclick = async () => {
      const n = prompt('Nombre de la persona'); if (!n?.trim()) return;
      const p = { id: uid(), nombre: n.trim().toUpperCase(), activa: true, orden: S.personas.length };
      try { await db.insertar('personas', p); S.personas.push(p); F.persona_id = p.id; $('#pr-addp', sh).insertAdjacentHTML('beforebegin', chipsPersonas([p], p.id)); marcarChip(sh, '#pr-pers', p.id); } catch (e) { toast(e.message); }
    };
    $('#pr-save', sh).onclick = async () => {
      const monto = r2($('#pr-monto', sh).value); const err = $('#pr-err', sh);
      if (!(monto > 0)) { err.textContent = 'Ingresa el monto'; return; }
      if (!F.persona_id) { err.textContent = 'Elige la persona'; return; }
      const datos = { tipo: F.tipo, persona_id: F.persona_id, monto, moneda: F.moneda, fecha: $('#pr-fecha', sh).value || L.hoyISO(), vence: $('#pr-vence', sh).value || null, nota: $('#pr-nota', sh).value.trim() };
      try {
        if (x) { await db.actualizar('prestamos', x.id, datos); Object.assign(x, datos); }
        else { const n = { id: uid(), ...datos, devuelto: 0, fecha_devuelto: null }; await db.insertar('prestamos', n); S.prestamos.push(n); }
        cerrarHoja(); toast('Préstamo guardado 🤝'); S.tab = 'prestamos'; render();
      } catch (e) { err.textContent = e.message; }
    };
    if (x) $('#pr-del', sh).onclick = async () => {
      if (!confirm('¿Eliminar este préstamo?')) return;
      try { await db.borrar('prestamos', x.id); S.prestamos = S.prestamos.filter(k => k.id !== x.id); cerrarHoja(); render(); } catch (e) { toast(e.message); }
    };
    if (!x) setTimeout(() => $('#pr-monto', sh)?.focus(), 300);
  });
}

function formDevolucion(id) {
  const x = S.prestamos.find(k => k.id === id); if (!x) return;
  const falta = faltaPrestamo(x); const p = personaDe(x.persona_id); const yo = x.tipo === 'me_prestaron';
  abrirHoja(yo ? `Pago a ${nombrePila(p.nombre)}` : `Devolución de ${nombrePila(p.nombre)}`, `
    <div class="preview"><div class="why">${yo ? 'Le debes' : 'Te debe'} <b>${dinero(falta, x.moneda)}</b>${Number(x.devuelto) > 0 ? ` (ya ${yo ? 'pagaste' : 'te devolvió'} ${dinero(x.devuelto, x.moneda)})` : ''}.</div></div>
    <div class="field"><label>¿Cuánto ${yo ? 'pagaste' : 'te devolvió'} ahora?</label><div class="money"><span>${x.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num" id="dv-monto" type="number" inputmode="decimal" step="0.01" value="${falta}"></div></div>
    <button class="btn" id="dv-save">Guardar</button>`, (sh) => {
    $('#dv-save', sh).onclick = async () => {
      const m = r2($('#dv-monto', sh).value); if (!(m > 0)) return;
      const devuelto = r2(Math.min(Number(x.monto), Number(x.devuelto || 0) + m));
      const cambios = { devuelto, fecha_devuelto: devuelto >= Number(x.monto) ? L.hoyISO() : null };
      try { await db.actualizar('prestamos', x.id, cambios); Object.assign(x, cambios); cerrarHoja(); toast(devuelto >= Number(x.monto) ? '¡Préstamo saldado! ✓' : 'Pago parcial guardado'); render(); } catch (e) { toast(e.message); }
    };
  });
}

function vistaFijos() {
  const hoy = L.hoyISO();
  const activos = S.fijos.filter(f => !f.hasta || f.hasta > hoy).sort((a, b) => a.dia_cargo - b.dia_cargo);
  const cancelados = S.fijos.filter(f => f.hasta && f.hasta <= hoy);
  const totalMes = suma(activos);
  const sel = S.seleccionFijos;
  const fila = (f, activo) => {
    const t = tarjetaDe(f.tarjeta_id), cat = categoriaDe(f.categoria_id), p = personaDe(f.persona_id);
    return `<div class="row">
      ${activo ? `<button class="check ${sel.has(f.id) ? 'on' : ''}" data-act="selfijo" data-v="${f.id}" aria-label="Seleccionar"></button>` : ''}
      <span class="emo">${cat.emoji}</span>
      <div class="grow tap" data-act="fijo" data-v="${f.id}"><div class="t1">${esc(f.descripcion)}</div>
        <div class="t2">Día ${f.dia_cargo} · ${esc(nombreCorto(p.nombre))} · ${esc(t.nombre)}</div>
        <div class="t2">${activo ? (f.hasta ? `Termina ${L.fechaCorta(f.hasta)}` : 'Activo, sin fecha de fin') : `Cancelado desde ${L.fechaCorta(f.hasta)}`}</div></div>
      <div class="amt num tap" data-act="fijo" data-v="${f.id}">${soles(f.monto)}</div></div>`;
  };
  return `
  <div class="card hero" style="padding:14px 16px">
    <div class="label">Gastos fijos activos al mes</div>
    <div class="big num" style="font-size:30px;margin-bottom:4px"><small>S/</small>${fmt.format(totalMes)}</div>
    <div class="label">Se repiten solos cada mes en su tarjeta hasta que los canceles.</div>
  </div>
  <div class="btnrow" style="margin-bottom:14px">
    <button class="btn sm" data-act="fijo" data-v="" style="flex:1">+ Nuevo gasto fijo</button>
    ${sel.size ? `<button class="btn sm danger" data-act="cancelarfijos" style="flex:1">Cancelar ${sel.size} seleccionado${sel.size > 1 ? 's' : ''}</button>` : ''}
  </div>
  ${activos.length ? `<div class="card" style="padding-top:6px;padding-bottom:6px">${activos.map(f => fila(f, true)).join('')}</div>` : '<div class="card empty"><div class="ico">🔁</div><b>No tienes gastos fijos</b><p class="tiny">Ej. Netflix, Apple Music, internet de la casa, cuota del dentista.</p></div>'}
  ${activos.length ? '<p class="tiny" style="margin:-4px 4px 14px">Marca varios con el círculo para cancelarlos juntos.</p>' : ''}
  ${cancelados.length ? `<div class="group-h"><span>Cancelados</span></div><div class="card" style="padding-top:6px;padding-bottom:6px;opacity:.75">${cancelados.map(f => fila(f, false)).join('')}</div>` : ''}`;
}

// ===================== Vista: Análisis =====================
function vistaAnalisis() {
  const per = S.mes; const pid = principalId(); const ing = ingresoMes(per); const extras = extrasMes(per); const totExtras = suma(extras);
  const meses = []; for (let k = -6; k <= 3; k++) meses.push(L.sumarPeriodo(per, k));
  const R = Object.fromEntries(meses.map(m => [m, resumenMes(m)]));
  const act = R[per], ant = R[L.sumarPeriodo(per, -1)], sig = R[L.sumarPeriodo(per, 1)];
  const hoyPer = L.periodo(L.hoyISO());

  // ---- Mensajes de análisis ----
  const notas = [];
  const d = pct(act.total, ant.total);
  if (ant.total > 0 && d != null) {
    if (d > 10) notas.push(['warn', '📈', `Este mes subiste <b>${d}%</b> respecto a ${L.nombreMes(ant.per).split(' ')[0]} (+${soles(act.total - ant.total)}). Ojo con el ritmo.`]);
    else if (d < -10) notas.push(['ok', '📉', `¡Bien! Bajaste <b>${Math.abs(d)}%</b> respecto a ${L.nombreMes(ant.per).split(' ')[0]} (−${soles(ant.total - act.total)}).`]);
    else notas.push(['info', '➖', `Te mantienes estable: ${d >= 0 ? '+' : ''}${d}% respecto a ${L.nombreMes(ant.per).split(' ')[0]}.`]);
  }
  const dTuyo = pct(act.tuyo, ant.tuyo);
  if (ant.tuyo > 0 && dTuyo != null && Math.abs(dTuyo) > 10)
    notas.push([dTuyo > 0 ? 'warn' : 'ok', dTuyo > 0 ? '🧍' : '👏', `Tu gasto personal ${dTuyo > 0 ? 'subió' : 'bajó'} <b>${Math.abs(dTuyo)}%</b> (${soles(ant.tuyo)} → ${soles(act.tuyo)}).`]);
  if (totExtras > 0) notas.push(['ok', '💵', `Para estos pagos cuentas con <b>${soles(totExtras)}</b> de ingresos extras (${extras.map(x => `${esc(x.descripcion || tipoIngreso(x.tipo)[2])}, recibido el ${L.fechaCorta(x.fecha).slice(0, 5)}`).join('; ')}). En total tienes <b>${soles(ing)}</b>.`]);
  if (ing > 0) {
    const p = Math.round(act.tuyo / ing * 100); const queda = r2(ing - act.tuyo);
    const nivel = p >= 90 ? 'bad' : p >= 60 ? 'warn' : 'ok';
    const base = totExtras > 0 ? 'tus ingresos del mes (sueldo + extras)' : 'tu sueldo';
    notas.push([nivel, nivel === 'ok' ? '💚' : nivel === 'warn' ? '⚠️' : '🚨', `Tu parte de la tarjeta este mes es <b>${p}%</b> de ${base}. Te quedarían <b>${soles(queda)}</b> para todo lo demás.`]);
    if (queda < 0 && act.otros > 0) notas.push(['info', '🤝', `Ojo: aún no cuentas los <b>${soles(act.otros)}</b> que te deben otras personas. Si te pagan, te quedarían <b>${soles(queda + act.otros)}</b>.`]);
    if (sig.total > 0) {
      const ingS = ingresoMes(sig.per) || ing; const ps = Math.round(sig.tuyo / ingS * 100);
      notas.push([ps >= 60 ? 'warn' : 'info', '🔮', `${capital(L.nombreMes(sig.per))} ya tiene <b>${soles(sig.total)}</b> comprometidos (${soles(sig.fijos)} en fijos + ${soles(sig.total - sig.fijos)} en cuotas). Tu parte: ${soles(sig.tuyo)}, el ${ps}% de tus ingresos de ese mes${ps >= 60 ? ' — no te pases este mes.' : '.'}`]);
    }
  } else {
    notas.push(['info', '💼', `Agrega tu <b>sueldo mensual</b> en <b>Mi sueldo y avisos</b> para decirte cuánto te queda cada mes.`]);
    if (sig.total > 0) notas.push(['info', '🔮', `${capital(L.nombreMes(sig.per))} ya tiene <b>${soles(sig.total)}</b> comprometidos (${soles(sig.fijos)} en fijos + ${soles(sig.total - sig.fijos)} en cuotas).`]);
  }
  const catAct = Object.entries(act.porCat).sort((a, b) => b[1] - a[1]);
  if (catAct.length) { const c = categoriaDe(catAct[0][0]); notas.push(['info', c.emoji, `Tu mayor gasto es <b>${esc(c.nombre)}</b>: ${soles(catAct[0][1])} (${Math.round(catAct[0][1] / act.total * 100)}% del mes).`]); }
  let mayorSube = null;
  for (const [k, v] of catAct) { const delta = v - (ant.porCat[k] || 0); if (delta > 40 && (!mayorSube || delta > mayorSube[1])) mayorSube = [k, delta]; }
  if (mayorSube) { const c = categoriaDe(mayorSube[0]); notas.push(['warn', '🔺', `<b>${esc(c.nombre)}</b> creció ${soles(mayorSube[1])} respecto al mes anterior.`]); }
  for (const x of topesMes(per)) {
    if (x.pct >= 100) notas.push(['bad', '🎯', `Te pasaste del tope de <b>${esc(x.c.nombre)}</b>: ${soles(x.usado)} de ${soles(x.tope)}.`]);
    else if (x.pct >= 80) notas.push(['warn', '🎯', `<b>${esc(x.c.nombre)}</b> va en ${x.pct}% de su tope (${soles(x.usado)} de ${soles(x.tope)}).`]);
  }
  const EMa = estadoMes(per);
  if (EMa.nDeudas && EMa.faltaCobrar > 0) notas.push(['warn', '💰', `Te falta cobrar <b>${soles(EMa.faltaCobrar)}</b> a ${EMa.nDeudas - EMa.cobrados} persona${EMa.nDeudas - EMa.cobrados > 1 ? 's' : ''}. Avísales desde el Resumen con 📨 Avisar a todos.`]);
  else if (EMa.nDeudas) notas.push(['ok', '💰', 'Ya te pagaron todos los que te debían este mes.']);
  if (EMa.cerrado) notas.push(['ok', '✅', 'Este mes está <b>cerrado</b>: todo validado, pagado y cobrado.']);
  const fijosAct = suma(S.fijos.filter(f => !f.hasta || f.hasta > L.hoyISO()));
  if (fijosAct > 0) notas.push(['info', '🔁', `Tus gastos fijos suman <b>${soles(fijosAct)}</b> al mes${ing ? ` (${fijosAct / ing < 0.01 ? 'menos del 1' : Math.round(fijosAct / ing * 100)}% de tus ingresos del mes)` : ''}.`]);

  // ---- KPIs ----
  const kpi = (label, valor, sub, cls = '') => `<div class="kpi"><span class="tiny">${label}</span><b class="num">${valor}</b><span class="tiny ${cls}">${sub}</span></div>`;
  const kpis = `<div class="kpis">
    ${kpi('Total del mes', soles(act.total), d == null ? '—' : `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}% vs mes ant.`, d > 10 ? 'txt-warn' : d < -10 ? 'txt-ok' : '')}
    ${kpi('Tu parte', soles(act.tuyo), ing ? `${Math.round(act.tuyo / ing * 100)}% de tus ingresos` : 'sin sueldo cargado')}
    ${kpi('Te deben', soles(act.otros), (() => { const em = estadoMes(per); return em.nDeudas ? (em.faltaCobrar > 0 ? `falta cobrar ${soles(em.faltaCobrar)}` : '✓ todo cobrado') : 'nadie'; })(), estadoMes(per).faltaCobrar > 0 ? 'txt-warn' : 'txt-ok')}
    ${kpi(ing ? 'Te queda' : 'Fijos del mes', ing ? soles(ing - act.tuyo) : soles(act.fijos), ing ? (totExtras ? `sueldo + ${soles(totExtras)} extra − tu parte` : 'sueldo − tu parte') : 'se repiten cada mes', ing && ing - act.tuyo < 0 ? 'txt-bad' : '')}
  </div>`;

  // ---- Gráfico mes a mes ----
  const chart1 = graficoMeses(meses.map(m => ({ ...R[m], ing: ingresoMes(m) })), per, hoyPer);

  // ---- Categorías ----
  const maxC = Math.max(1, ...catAct.map(x => x[1]), ...Object.values(ant.porCat));
  const chart2 = `<div class="card"><h3>Por categoría <span class="tiny">${L.nombreMes(per)} vs ${L.nombreMes(ant.per).split(' ')[0]}</span></h3>
    <div class="legend"><span><i style="background:var(--c-tuyo)"></i>${capital(L.nombreMes(per).split(' ')[0])}</span><span><i class="ghost"></i>Mes anterior</span></div>
    ${catAct.map(([k, v]) => {
      const c = categoriaDe(k); const a = ant.porCat[k] || 0; const dd = r2(v - a);
      return `<div class="cbar" data-tip="${esc(c.nombre)}|${soles(v)} este mes|${soles(a)} mes anterior">
        <div class="cl"><span>${c.emoji}</span><span class="grow">${esc(c.nombre)}</span><b class="num">${soles(v)}</b><span class="num delta ${dd > 0 ? 'up' : dd < 0 ? 'down' : ''}">${dd > 0 ? '▲' : dd < 0 ? '▼' : ''}${dd ? fmt0.format(Math.abs(dd)) : '='}</span></div>
        <div class="ctrack"><i style="width:${(v / maxC * 100).toFixed(1)}%"></i><u style="left:calc(${(a / maxC * 100).toFixed(1)}% - 1px)"></u></div>
      </div>`;
    }).join('') || '<p class="tiny">Sin gastos este mes.</p>'}
  </div>`;

  // ---- Tabla mes a mes ----
  const tabla = `<div class="card"><h3>Mes a mes</h3><div class="tablewrap"><table class="pivot num">
    <thead><tr><th>Mes</th><th>Total</th><th>Tu parte</th><th>Otros</th><th>Fijos</th><th>Ingresos</th><th>Te queda</th><th>Var.</th></tr></thead>
    <tbody>${meses.map((m, i) => { const r = R[m], p0 = i ? R[meses[i - 1]] : null; const v = p0 ? pct(r.total, p0.total) : null;
      return `<tr class="${m === per ? 'sel' : ''}"><td>${estadoMes(m).cerrado ? '✅ ' : ''}${capital(L.nombreMes(m))}${m > hoyPer ? ' <span class="tiny">proy.</span>' : ''}</td><td>${fmt.format(r.total)}</td><td>${fmt.format(r.tuyo)}</td><td>${fmt.format(r.otros)}</td><td>${fmt.format(r.fijos)}</td><td>${ingresoMes(m) ? fmt.format(ingresoMes(m)) : '—'}</td><td class="${ingresoMes(m) && ingresoMes(m) - r.tuyo < 0 ? 'txt-bad' : ''}">${ingresoMes(m) ? fmt.format(ingresoMes(m) - r.tuyo) : '—'}</td><td class="${v > 10 ? 'txt-warn' : v < -10 ? 'txt-ok' : ''}">${v == null ? '—' : (v > 0 ? '+' : '') + v + '%'}</td></tr>`; }).join('')}</tbody>
  </table></div></div>`;

  // Préstamos por cobrar
  const prestCobrar = suma(S.prestamos.filter(x => x.tipo !== 'me_prestaron' && faltaPrestamo(x) > 0), x => aSoles(faltaPrestamo(x), x.moneda));
  const credMes = suma(creditosActivos(), cr => aSoles(cr.cuota, cr.moneda));
  if (credMes > 0) notas.push([ing && ing - act.tuyo - credMes < 0 ? 'bad' : 'info', '🏦', `Tus créditos suman <b>${soles(credMes)}</b> al mes${ing ? `. Si también los restas, te quedarían <b>${soles(ing - act.tuyo - credMes)}</b>` : ''}.`]);
  if (prestCobrar > 0) notas.push(['info', '🤝', `Tienes <b>${soles(prestCobrar)}</b> prestados por cobrar. Revísalos en Préstamos.`]);
  const donut = graficoDonut(per, ing);
  const intereses = tarjetaIntereses();
  const sim = `<button class="card simcard" data-act="simular"><span class="ic">🧮</span><span class="grow"><b>¿Me alcanza para una compra?</b><br><span class="tiny">Simula una compra en cuotas y mira cómo quedan tus próximos meses</span></span>${ICON.chev}</button>`;
  return navMes(EMa.cerrado ? '✅ Mes cerrado' : '') + kpis + sim +
    `<div class="card"><h3>Lo que te digo de ${L.nombreMes(per).split(' ')[0]} <button class="btn sm ghost" data-act="ingreso" data-v="" data-per="${per}">+ Ingreso extra</button></h3>${notas.map(([n, ic, t]) => `<div class="nota-a ${n}"><span class="ic">${ic}</span><span>${t}</span></div>`).join('')}</div>` +
    `<div class="grid-2">${donut}${intereses}</div>` + chart1 + `<div class="grid-2">${chart2}${tabla}</div>`;
}

/** Gráfico circular de gastos del mes por categoría, con gastado vs ingresos al centro. */
function graficoDonut(per, ing) {
  const pid = principalId();
  const items = cargosDelMes(per).filter(c => S.donut === 'todo' || c.persona.id === pid);
  const total = suma(items);
  const porCat = {}; for (const c of items) { const k = c.categoria.id || ''; porCat[k] = (porCat[k] || 0) + c.monto; }
  const lista = Object.entries(porCat).map(([k, v]) => ({ c: categoriaDe(k), v: r2(v) })).sort((a, b) => b.v - a.v);
  const seg = `<div class="seg" style="margin-bottom:6px"><button data-act="donut" data-v="tuyo" class="${S.donut === 'tuyo' ? 'on' : ''}">Tu parte</button><button data-act="donut" data-v="todo" class="${S.donut === 'todo' ? 'on' : ''}">Todo el mes</button></div>`;
  if (!total) return `<div class="card"><h3>🍩 ¿En qué se fue la plata?</h3>${seg}<p class="tiny">Sin gastos en ${L.nombreMes(per)}.</p></div>`;
  const C = 160, R = 112, r = 74, GAP = 0.012;
  let ang = -Math.PI / 2; let arcs = '', iconos = '';
  const pt = (a, rad) => [C + rad * Math.cos(a), C + rad * Math.sin(a)];
  for (const x of lista) {
    const frac = x.v / total; const a0 = ang, a1 = ang + frac * Math.PI * 2; ang = a1;
    const g = lista.length > 1 ? Math.min(GAP, frac * Math.PI) : 0; const s0 = a0 + g / 2, s1 = a1 - g / 2;
    const big = s1 - s0 > Math.PI ? 1 : 0;
    const [x1, y1] = pt(s0, R), [x2, y2] = pt(s1, R), [x3, y3] = pt(s1, r), [x4, y4] = pt(s0, r);
    const d = frac >= 0.9999 ? `M${C - R},${C} a${R},${R} 0 1,0 ${2 * R},0 a${R},${R} 0 1,0 ${-2 * R},0 M${C - r},${C} a${r},${r} 0 1,1 ${2 * r},0 a${r},${r} 0 1,1 ${-2 * r},0`
      : `M${x1},${y1} A${R},${R} 0 ${big} 1 ${x2},${y2} L${x3},${y3} A${r},${r} 0 ${big} 0 ${x4},${y4} Z`;
    arcs += `<path d="${d}" fill="${x.c.color}" fill-rule="evenodd" class="dseg" data-tip="${esc(x.c.emoji + ' ' + x.c.nombre)}|${soles(x.v)}|${Math.round(frac * 100)}% del gasto"/>`;
    if (frac >= 0.05) { const [ix, iy] = pt((a0 + a1) / 2, (R + r) / 2); iconos += `<text x="${ix}" y="${iy + 6}" text-anchor="middle" font-size="17" class="demo">${x.c.emoji}</text>`; }
  }
  const usado = ing ? Math.round(total / ing * 100) : null;
  const centro = `<text x="${C}" y="${C - 22}" text-anchor="middle" class="dlbl">${S.donut === 'tuyo' ? 'Gastaste' : 'Gasto del mes'}</text>
    <text x="${C}" y="${C + 4}" text-anchor="middle" class="dval">${soles(total)}</text>
    ${ing ? `<text x="${C}" y="${C + 26}" text-anchor="middle" class="dlbl">de S/ ${fmt0.format(ing)} ingresos</text>
    <text x="${C}" y="${C + 46}" text-anchor="middle" class="dpct ${usado >= 100 ? 'bad' : usado >= 70 ? 'warn' : 'ok'}">${usado}% usado</text>` : `<text x="${C}" y="${C + 26}" text-anchor="middle" class="dlbl">agrega tu sueldo</text>`}`;
  return `<div class="card"><h3>🍩 ¿En qué se fue la plata? <span class="tiny">${L.nombreMes(per)}</span></h3>${seg}
    <svg viewBox="0 0 320 320" class="donut" role="img" aria-label="Gasto por categoría">${arcs}${iconos}${centro}</svg>
    <div class="dleg">${lista.map(x => `<div class="dli"><span class="dsw" style="background:${x.c.color}"></span><span>${x.c.emoji}</span><span class="grow">${esc(x.c.nombre)}</span><span class="pctxt">${Math.round(x.v / total * 100)}%</span><b class="num">${soles(x.v)}</b></div>`).join('')}</div>
  </div>`;
}

/** Tarjeta de análisis: cuánto interés cobra cada tarjeta al comprar en cuotas. */
function tarjetaIntereses() {
  const st = statsIntereses();
  if (!st.length) return `<div class="card"><h3>📊 Intereses por cuotas</h3><p class="tiny" style="line-height:1.5">Cuando registres una compra en cuotas y pongas la cuota real que te cobra el banco, aquí verás cuánto interés te cobra cada tarjeta y cuánto te costaría la próxima compra en cuotas.</p></div>`;
  return `<div class="card"><h3>📊 Intereses por cuotas</h3>
    ${st.map(x => `<div class="tblock"><div class="trow"><span class="dot" style="background:${x.t.color}"></span><b class="grow">${esc(x.t.nombre)}</b><span class="badge ${x.prom > 0.05 ? 'warn' : 'ok'}">${x.prom > 0.05 ? '+' + x.prom.toFixed(1) + '%' : 'Sin interés'}</span></div>
      <div class="tiny" style="margin:2px 0 6px">${x.compras.length} compra${x.compras.length > 1 ? 's' : ''} en cuotas · pagaste ${soles(x.recargo)} de más · ≈ ${x.promCuota.toFixed(2)}% por cada cuota</div>
      ${x.porN.map(k => `<div class="subrow"><span class="grow">En ${k.n} cuotas</span><span class="pctxt">${k.veces}×</span><b class="num">${k.pct > 0.05 ? '+' + k.pct.toFixed(1) + '%' : '0%'}</b></div>`).join('')}
      ${x.prom > 0.05 ? `<div class="nota-a warn" style="margin-top:8px"><span class="ic">💡</span><span>Si compras S/ 1,000 en ${x.porN[x.porN.length - 1].n} cuotas con esta tarjeta, pagarías unos <b>${soles(1000 * (1 + (estimarRecargo(x.t.id, x.porN[x.porN.length - 1].n)?.pct || 0) / 100))}</b>.</span></div>` : ''}
    </div>`).join('')}
  </div>`;
}

function graficoMeses(datos, sel, hoyPer) {
  const ing = Math.max(0, ...datos.map(d => d.ing || 0));
  const ancho = window.innerWidth >= 900 ? Math.min(window.innerWidth - 240, 1000) - 96 : Math.min(window.innerWidth, 760) - 64;
  const W = Math.max(300, Math.round(ancho)), H = W < 500 ? 220 : 260, pl = 40, pr = 6, pt = 14, pb = 34;
  const max = Math.max(1, ...datos.map(d => d.total), ...datos.map(d => d.ing || 0)) * 1.08;
  const paso = niceStep(max / 4); const top = Math.ceil(max / paso) * paso;
  const y = (v) => pt + (H - pt - pb) * (1 - v / top);
  const bw = (W - pl - pr) / datos.length; const barW = Math.min(36, bw * 0.62);
  let g = '';
  for (let v = 0; v <= top + 0.01; v += paso) g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pl - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v >= 1000 ? fmt0.format(v / 1000) + 'k' : fmt0.format(v)}</text>`;
  const barras = datos.map((d, i) => {
    const x = pl + i * bw + (bw - barW) / 2; const fut = d.per > hoyPer; const esSel = d.per === sel;
    const hT = y(0) - y(d.tuyo), hO = y(0) - y(d.otros); const gap = d.tuyo > 0 && d.otros > 0 ? 2 : 0;
    const op = fut ? 0.45 : 1;
    const r = (yy, hh) => hh <= 0 ? '' : '';
    return `<g class="bar ${esSel ? 'sel' : ''}" data-act="irmes2" data-v="${d.per}" data-tip="${capital(L.nombreMes(d.per))}${fut ? ' (proyectado)' : ''}|Total ${soles(d.total)}|Tu parte ${soles(d.tuyo)}|Otros ${soles(d.otros)}${d.ing ? `|Ingresos ${soles(d.ing)}|Te queda ${soles(d.ing - d.tuyo)}` : ''}">
      <rect x="${pl + i * bw}" y="${pt}" width="${bw}" height="${H - pt - pb}" class="hit"/>
      ${esSel ? `<rect x="${x - 5}" y="${pt}" width="${barW + 10}" height="${H - pt - pb}" rx="8" class="selbg"/>` : ''}
      ${hT > 0 ? `<path d="${barPath(x, y(d.tuyo), barW, hT, d.otros > 0 ? 0 : 4)}" fill="${COL_TUYO}" opacity="${op}"/>` : ''}
      ${hO > 0 ? `<path d="${barPath(x, y(d.total), barW, Math.max(0, hO - gap), 4)}" fill="${COL_OTROS}" opacity="${op}"/>` : ''}
      ${d.ing > 0 ? `<line x1="${pl + i * bw + 3}" x2="${pl + (i + 1) * bw - 3}" y1="${y(d.ing)}" y2="${y(d.ing)}" class="ingline"/>` : ''}
      <text x="${x + barW / 2}" y="${H - pb + 16}" class="ax ${esSel ? 'axsel' : ''}" text-anchor="middle">${L.mesCorto(d.per).slice(0, 3)}</text>
      ${i === 0 || d.per.endsWith('-01') ? `<text x="${x + barW / 2}" y="${H - pb + 29}" class="ax" text-anchor="middle" font-size="10">${d.per.slice(0, 4)}</text>` : ''}
    </g>`;
  }).join('');
  const linea = '';
  return `<div class="card"><h3>Mes a mes <span class="tiny">toca una barra para ver ese mes</span></h3>
    <div class="legend"><span><i style="background:var(--c-tuyo)"></i>Tu parte</span><span><i style="background:var(--c-otros)"></i>Otras personas</span>${ing ? '<span><i class="dash"></i>Ingresos del mes</span>' : ''}<span><i style="background:var(--ink-3);opacity:.45"></i>Meses que vienen</span></div>
    <svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Gasto por mes de sueldo">${g}${barras}${linea}</svg></div>`;
}
function barPath(x, yTop, w, h, r) {
  r = Math.min(r, h, w / 2); const yb = yTop + h;
  return `M${x},${yb} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yb} Z`;
}
function niceStep(v) { const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }

function montarTooltips() {
  let tip = $('#tip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; document.body.appendChild(tip); }
  document.querySelectorAll('[data-tip]').forEach(el => {
    const show = (e) => {
      const [t, ...rest] = el.dataset.tip.split('|');
      tip.innerHTML = `<b>${esc(t)}</b>${rest.map(r => `<div>${esc(r)}</div>`).join('')}`;
      tip.classList.add('show');
      const r = el.getBoundingClientRect();
      const x = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2));
      tip.style.left = x + 'px'; tip.style.top = Math.max(8, r.top + window.scrollY - tip.offsetHeight - 6) + 'px';
    };
    el.addEventListener('pointerenter', show);
    el.addEventListener('pointerleave', () => tip.classList.remove('show'));
  });
}

// ===================== Secciones de configuración =====================
function vistaSueldo() {
  const pers = ordenar(S.personas); const pid = principalId();
  const pushOk = 'serviceWorker' in navigator && 'PushManager' in window;
  const permiso = typeof Notification !== 'undefined' ? Notification.permission : 'no';
  return `<div class="grid-2"><div class="card">
    <h3>💼 Mi sueldo</h3>
    <div class="field"><label for="aj-ingreso">Sueldo neto mensual (lo que te depositan)</label>
      <div class="money sm"><span>S/</span><input class="input num" id="aj-ingreso" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="${ingreso() || ''}"></div></div>
    <div class="field"><label for="aj-dia">Día del mes en que te depositan</label>
      <input class="input num" id="aj-dia" type="number" inputmode="numeric" min="1" max="31" value="${diaSueldo()}">
      <span class="tiny">Todo lo que vence desde ese día hasta un día antes del mes siguiente se paga con ese sueldo. Ej. con el ${diaSueldo()}: un pago del ${L.fechaCorta(L.armar(2026, 12, Math.max(1, Math.min(diasDePago()[0], 28)))).slice(0, 5)} se paga con el sueldo de ${diasDePago()[0] >= diaSueldo() ? 'diciembre' : 'noviembre'}.</span></div>
    <div class="field"><label for="aj-principal">¿Quién eres tú? (persona principal)</label>
      <select class="input" id="aj-principal">${pers.map(p => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></div>
    <p class="tiny" style="margin:0">Los trabajos aparte, gratificación o CTS se registran en <b>Ingresos extras</b>.</p>
  </div>
  <div class="card">
    <h3>🔔 Avisos</h3>
    <div class="field"><span class="lbl">Avisarme antes de cada pago</span>
      <div class="chips-sel">${diasAviso().map(d => `<button class="chip-sel on" data-act="quitardia" data-v="${d}">${d === 0 ? 'El mismo día' : d === 1 ? '1 día antes' : d + ' días antes'} ✕</button>`).join('')}
      <button class="chip-sel add" data-act="agregardia">+ Agregar</button></div></div>
    <div class="settings-item" style="border-top:1px solid var(--line)"><span class="grow"><b>Notificaciones en este equipo</b><br>
      <span class="tiny">${!pushOk ? 'En iPhone primero instala la app en la pantalla de inicio (iOS 16.4 o más).' : permiso === 'granted' ? '✅ Activadas' : permiso === 'denied' ? '🚫 Bloqueadas: actívalas en Ajustes del celular' : 'Te avisan aunque no abras la app'}</span></span>
      ${pushOk && permiso !== 'denied' ? `<button class="btn sm ${permiso === 'granted' ? 'ghost' : ''}" data-act="${permiso === 'granted' ? 'probarnoti' : 'activarnoti'}">${permiso === 'granted' ? 'Probar' : 'Activar'}</button>` : ''}</div>
  </div></div>`;
}
function vistaTarjetasLista() {
  const tarjs = ordenar(S.tarjetas);
  return `<div class="card">
    <h3>💳 Tarjetas <button class="btn sm ghost" data-act="tarjeta" data-v="">+ Agregar</button></h3>
    ${tarjs.map(t => `
      <button class="settings-item" data-act="tarjeta" data-v="${t.id}">
        <span class="dot" style="background:${t.color};width:14px;height:14px"></span>
        <span class="grow"><b>${esc(t.nombre)}</b> ${t.activa ? '' : '<span class="badge">Inactiva</span>'}<br><span class="tiny">${esc(t.banco)} · ${textoCiclo(t)}${Number(t.linea) > 0 ? `<br>Línea ${soles(t.linea)} · disponible ${soles(Number(t.linea) - lineaUsada(t))}` : ''}</span></span>${ICON.chev}
      </button>`).join('') || '<p class="tiny">Aún no tienes tarjetas. Agrega la primera para empezar a registrar gastos.</p>'}
  </div>`;
}
function vistaPersonasLista() {
  const pers = ordenar(S.personas); const pid = principalId();
  return `<div class="card">
    <h3>👥 Personas <button class="btn sm ghost" data-act="persona" data-v="">+ Agregar</button></h3>
    ${pers.map(p => `
      <button class="settings-item" data-act="persona" data-v="${p.id}">
        <span class="avatar">${esc(iniciales(p.nombre))}</span>
        <span class="grow"><b>${esc(p.nombre)}</b> ${p.id === pid ? '<span class="badge">Tú</span>' : ''} ${p.activa ? '' : '<span class="badge">Inactiva</span>'}<br><span class="tiny">${p.telefono ? '📱 ' + esc(p.telefono) : 'Sin WhatsApp'}</span></span>${ICON.chev}
      </button>`).join('')}
  </div>`;
}
function vistaCategoriasLista() {
  const cats = ordenar(S.categorias); const sinCat = S.compras.filter(c => !c.categoria_id).length;
  const usoCat = {}; for (const c of S.compras) usoCat[c.categoria_id] = (usoCat[c.categoria_id] || 0) + 1;
  return `<div class="card">
    <h3>🏷️ Categorías <button class="btn sm ghost" data-act="categoria" data-v="">+ Agregar</button></h3>
    ${sinCat ? `<button class="btn ghost" data-act="autocat" style="margin-bottom:8px">✨ Categorizar automáticamente (${sinCat} sin categoría)</button>` : ''}
    ${cats.map(c => `<button class="settings-item" data-act="categoria" data-v="${c.id}"><span class="emo" style="font-size:20px">${c.emoji}</span><span class="grow"><b>${esc(c.nombre)}</b><br><span class="tiny">${usoCat[c.id] || 0} gastos${Number(c.tope) > 0 ? ` · tope ${soles(c.tope)}` : ''}</span></span>${ICON.chev}</button>`).join('')}
  </div>`;
}
function vistaAjustes() {
  const importados = S.compras.filter(c => c.importado).length;
  return `<div class="grid-2">${tarjetaAjustes()}
  <div class="card">
    <h3>📁 Mis datos</h3>
    <button class="settings-item" data-act="reparar"><span class="grow"><b>Revisar cuotas del historial</b><br><span class="tiny">Completa cuotas del Excel antiguo que no se anotaron</span></span>${ICON.chev}</button>
    <button class="settings-item" data-act="exportar"><span class="grow"><b>Exportar a Excel</b><br><span class="tiny">Todas las cuotas y fijos con su categoría</span></span>${ICON.chev}</button>
    <label class="settings-item" style="cursor:pointer"><span class="grow"><b>Importar historial</b><br><span class="tiny">${importados ? `Ya importaste ${importados} registros` : 'Sube el archivo historial_deudas.json'}</span></span>${ICON.chev}
      <input type="file" accept=".json,application/json" id="imp" class="hidden"></label>
  </div>
  <div class="card">
    <h3>👤 Mi cuenta</h3>
    <div class="settings-item"><span class="grow">${esc(S.sesion?.user?.email || '')}<br><span class="tiny">${modoDemo ? 'Modo demo (sin Supabase)' : 'Conectado a Supabase'} · ${S.compras.length} gastos · ${S.fijos.length} fijos</span></span></div>
    <button class="btn ghost" data-act="recargar" style="margin:6px 0 10px">Actualizar datos</button>
    <button class="btn danger" data-act="salir">Cerrar sesión</button>
  </div></div>`;
}

const esAdmin = () => !modoDemo && (S.sesion?.user?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
const temaActual = () => pref.get('tema') || 'auto';
function aplicarTema(t) {
  pref.set('tema', t);
  const real = t === 'auto' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  document.documentElement.dataset.theme = real;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', real === 'dark' ? '#0e1411' : '#0f3d2e');
}
function tarjetaAjustes() {
  const t = temaActual();
  return `<div class="card">
    <h3>🎨 Apariencia y moneda</h3>
    <div class="field"><span class="lbl">Apariencia</span><div class="seg">
      <button data-act="tema" data-v="auto" class="${t === 'auto' ? 'on' : ''}">🌗 Automático</button>
      <button data-act="tema" data-v="light" class="${t === 'light' ? 'on' : ''}">☀️ Claro</button>
      <button data-act="tema" data-v="dark" class="${t === 'dark' ? 'on' : ''}">🌙 Oscuro</button></div>
      <span class="tiny">Automático sigue el modo de tu celular. Se guarda solo en este equipo.</span></div>
    <div class="field"><label for="aj-tc">Tipo de cambio para gastos en dólares (S/ por US$ 1)</label>
      <div class="money sm"><span>S/</span><input class="input num" id="aj-tc" type="number" inputmode="decimal" step="0.001" value="${tipoCambio()}"></div>
      <span class="tiny">Cada gasto se muestra en su moneda; los totales y el análisis convierten los dólares a soles con este valor.</span></div>
    <div class="settings-item" style="border-top:1px solid var(--line)"><span class="grow"><b>Idioma</b><br><span class="tiny">Español · más idiomas pronto</span></span></div>
  </div>`;
}
function tarjetaCuentas() {
  return `<div class="card">
    <h3>👥 Cuentas <button class="btn sm ghost" data-act="cuentanueva">+ Crear</button></h3>
    <p class="tiny" style="margin:-6px 0 8px">Crea una cuenta para otra persona. Su app es independiente: ella solo ve lo suyo y tú solo lo tuyo.</p>
    <div id="cuentas-lista"><button class="btn ghost" data-act="cuentaslistar">Ver cuentas creadas</button></div>
  </div>`;
}
async function listarCuentas() {
  const box = $('#cuentas-lista'); if (!box) return; box.innerHTML = '<p class="tiny">Cargando…</p>';
  try {
    const { usuarios } = await db.invocar('crear-cuenta', { accion: 'listar' });
    box.innerHTML = usuarios.map(u => `<div class="settings-item"><span class="avatar">${esc(iniciales(u.nombre || u.email))}</span>
      <span class="grow"><b>${esc(u.nombre || u.email.split('@')[0])}</b>${u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ? ' <span class="badge">Tú</span>' : ''}<br><span class="tiny">${esc(u.email)} · ${u.ultimo ? 'último ingreso ' + L.fechaCorta(u.ultimo.slice(0, 10)) : 'aún no ingresa'}</span></span>
      ${u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ? '' : `<button class="btn sm danger" data-act="cuentaborrar" data-v="${u.id}" data-n="${esc(u.email)}">Eliminar</button>`}</div>`).join('');
  } catch (e) { box.innerHTML = `<p class="tiny txt-bad">No se pudo cargar: ${esc(e.message)}</p>`; }
}
function formCuenta() {
  abrirHoja('Crear cuenta', `
    <div class="field"><label>Nombre</label><input class="input" id="u-nom" placeholder="Ej. LUIS MORZAN"></div>
    <div class="field"><label>Correo</label><input class="input" id="u-em" type="email" inputmode="email" autocomplete="off"></div>
    <div class="field"><label>Contraseña (mínimo 6)</label><input class="input" id="u-pw" type="text" autocomplete="off"></div>
    <p class="tiny">Pásale el link de la app, su correo y esta contraseña. Al entrar verá su app vacía para registrar sus propias tarjetas y gastos.</p>
    <div class="err" id="u-err"></div>
    <button class="btn" id="u-save">Crear cuenta</button>`, (sh) => {
    $('#u-save', sh).onclick = async () => {
      const b = $('#u-save', sh); b.disabled = true; b.textContent = 'Creando…'; $('#u-err', sh).textContent = '';
      try {
        await db.invocar('crear-cuenta', { accion: 'crear', nombre: $('#u-nom', sh).value, email: $('#u-em', sh).value, password: $('#u-pw', sh).value });
        const msg = `Hola 👋 te creé una cuenta en mi app Control de Deudas:\n${location.origin + location.pathname}\nCorreo: ${$('#u-em', sh).value.trim()}\nContraseña: ${$('#u-pw', sh).value}`;
        cerrarHoja(); toast('Cuenta creada ✓'); render(); setTimeout(() => { if (confirm('Cuenta creada. ¿Copiar los datos de acceso para enviárselos?')) copiar(msg); }, 300);
      } catch (e) { $('#u-err', sh).textContent = e.message; b.disabled = false; b.textContent = 'Crear cuenta'; }
    };
  });
}

function tarjetaIngresos() {
  const desde = L.sumarPeriodo(L.periodo(L.hoyISO()), -6);
  const lista = S.ingresos.filter(i => mesQueCubre(i.fecha) >= desde).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const grupos = {}; for (const i of lista) (grupos[mesQueCubre(i.fecha)] ??= []).push(i);
  return `<div class="card">
    <h3>💵 Ingresos extras <button class="btn sm ghost" data-act="ingreso" data-v="">+ Agregar</button></h3>
    <p class="tiny" style="margin:-6px 0 8px">Trabajos aparte, gratificación, CTS, bonos… Cada ingreso se suma al mes de sueldo de los primeros pagos que vencen después de recibirlo (si ya pasaron los pagos, cuenta para los siguientes).</p>
    ${Object.keys(grupos).length ? Object.entries(grupos).map(([per, arr]) => `
      <div class="group-h" style="margin:10px 0 2px"><span>Se suma al sueldo de ${L.nombreMes(per)}</span><span class="num">${soles(suma(arr))}</span></div>
      ${arr.map(i => { const t = tipoIngreso(i.tipo); return `<button class="settings-item" data-act="ingreso" data-v="${i.id}"><span class="emo" style="font-size:18px">${t[1]}</span>
        <span class="grow"><b>${esc(i.descripcion || t[2])}</b><br><span class="tiny">${t[2]} · lo recibes el ${L.fechaCorta(i.fecha)}</span></span><b class="num">${soles(i.monto)}</b></button>`; }).join('')}`).join('')
      : '<p class="tiny" style="margin:4px 0">Aún no registras ingresos extras.</p>'}
  </div>`;
}

function formIngreso(id, perSugerido) {
  const i = id ? S.ingresos.find(x => x.id === id) : null;
  let fechaDef = L.hoyISO();
  if (!i && perSugerido && perSugerido !== mesQueCubre(fechaDef)) fechaDef = L.sumarPeriodo(perSugerido, -1) + '-15';
  const F = i ? { ...i } : { monto: '', tipo: 'extra', descripcion: '', fecha: fechaDef };
  abrirHoja(i ? 'Editar ingreso extra' : 'Nuevo ingreso extra', `
    <div class="field"><label>Monto</label><div class="money"><span>S/</span><input class="input num" id="i-monto" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="${F.monto}"></div></div>
    <div class="field"><span class="lbl">Tipo</span><div class="chips-sel" id="i-tipo">${TIPOS_INGRESO.map(t => `<button type="button" class="chip-sel cat ${t[0] === F.tipo ? 'on' : ''}" data-id="${t[0]}"><span>${t[1]}</span>${t[2]}</button>`).join('')}</div></div>
    <div class="field"><label>Descripción (opcional)</label><input class="input" id="i-desc" value="${esc(F.descripcion)}" placeholder="Ej. Página web para cliente, grati de diciembre"></div>
    <div class="field"><label>¿Cuándo lo recibes?</label><input class="input" id="i-fecha" type="date" value="${F.fecha}"><span class="tiny" id="i-per"></span></div>
    <div class="err" id="i-err"></div>
    <button class="btn" id="i-save">Guardar ingreso</button>
    ${i ? '<button class="btn danger" id="i-del" style="margin-top:10px">Eliminar</button>' : ''}`, (sh) => {
    const per = () => {
      const f = $('#i-fecha', sh).value; if (!f) { $('#i-per', sh).innerHTML = ''; return; }
      const m = mesQueCubre(f);
      $('#i-per', sh).innerHTML = `Lo recibes el ${L.fechaCorta(f).slice(0, 5)} → se suma a tu <b>sueldo de ${L.nombreMes(m)}</b> y te sirve para los pagos del ${fechasPagoTexto(m)}.`;
    };
    $('#i-fecha', sh).addEventListener('input', per); per();
    grupoChips(sh, '#i-tipo', (v) => { F.tipo = v; });
    $('#i-save', sh).onclick = async () => {
      const monto = r2($('#i-monto', sh).value); const fecha = $('#i-fecha', sh).value;
      if (!(monto > 0)) { $('#i-err', sh).textContent = 'Ingresa un monto mayor a 0'; return; }
      if (!fecha) { $('#i-err', sh).textContent = 'Elige la fecha'; return; }
      const datos = { monto, fecha, periodo: mesQueCubre(fecha), tipo: F.tipo, descripcion: $('#i-desc', sh).value.trim() };
      try {
        if (i) { await db.actualizar('ingresos', i.id, datos); Object.assign(i, datos); }
        else { const n = { id: uid(), ...datos }; await db.insertar('ingresos', n); S.ingresos.push(n); }
        cerrarHoja(); toast('Ingreso guardado 💵'); render();
      } catch (e) { $('#i-err', sh).textContent = e.message; }
    };
    if (i) $('#i-del', sh).onclick = async () => {
      if (!confirm('¿Eliminar este ingreso?')) return;
      try { await db.borrar('ingresos', i.id); S.ingresos = S.ingresos.filter(x => x.id !== i.id); cerrarHoja(); render(); } catch (e) { toast(e.message); }
    };
    if (!i) setTimeout(() => $('#i-monto', sh)?.focus(), 300);
  });
}

function formCobro(personaId, total) {
  const p = personaDe(personaId); const cb = cobroDe(personaId, S.mes);
  abrirHoja(`Pago de ${nombrePila(p.nombre)}`, `
    <div class="preview"><div class="why">${esc(p.nombre)} debe <b>${soles(total)}</b> en ${L.nombreMes(S.mes)}.</div></div>
    <div class="field"><label>¿Cuánto te pagó?</label><div class="money"><span>S/</span><input class="input num" id="b-monto" type="number" inputmode="decimal" step="0.01" value="${cb ? cb.monto : r2(total)}"></div>
      <span class="tiny">Si te pagó solo una parte, cambia el monto.</span></div>
    <div class="field"><label>Fecha</label><input class="input" id="b-fecha" type="date" value="${cb?.fecha || L.hoyISO()}"></div>
    <div class="err" id="b-err"></div>
    <button class="btn" id="b-save">Guardar pago</button>
    ${cb ? '<button class="btn danger" id="b-del" style="margin-top:10px">Quitar pago (aún no me paga)</button>' : ''}`, (sh) => {
    $('#b-save', sh).onclick = async () => {
      const monto = r2($('#b-monto', sh).value); const fecha = $('#b-fecha', sh).value || L.hoyISO();
      if (!(monto > 0)) { $('#b-err', sh).textContent = 'Ingresa el monto'; return; }
      try {
        if (cb) { await db.actualizar('cobros', cb.id, { monto, fecha }); Object.assign(cb, { monto, fecha }); }
        else { const n = { id: uid(), persona_id: personaId, periodo: S.mes, monto, fecha }; await db.insertar('cobros', n); S.cobros.push(n); }
        cerrarHoja(); toast(monto >= total - 0.009 ? `${nombrePila(p.nombre)} ya pagó ✓` : 'Pago parcial guardado'); const y = window.scrollY; render(); window.scrollTo(0, y);
      } catch (e) { $('#b-err', sh).textContent = e.message; }
    };
    if (cb) $('#b-del', sh).onclick = async () => {
      try { await db.borrar('cobros', cb.id); S.cobros = S.cobros.filter(x => x !== cb); cerrarHoja(); render(); } catch (e) { toast(e.message); }
    };
  });
}

function formSimular() {
  const tarjs = ordenar(S.tarjetas).filter(t => t.activa); const pers = ordenar(S.personas).filter(p => p.activa);
  if (!tarjs.length) { toast('Primero agrega una tarjeta'); return; }
  const F = { monto: '', cuotas: 1, tarjeta_id: (tarjs.find(t => t.id === pref.get('tarjeta')) || tarjs[0]).id, persona_id: principalId(), fecha: L.hoyISO(), descripcion: '' };
  abrirHoja('🧮 ¿Me alcanza?', `
    <p class="tiny" style="margin:-4px 0 12px">Simula una compra antes de hacerla. No se guarda nada.</p>
    <div class="field"><label>Monto total</label><div class="money"><span>S/</span><input class="input num" id="s-monto" type="number" inputmode="decimal" step="0.01" placeholder="0.00"></div></div>
    <div class="field"><label>¿Qué es? (opcional)</label><input class="input" id="s-desc" placeholder="Ej. Zapatillas"></div>
    <div class="two">
      <div class="field"><span class="lbl">Cuotas</span><div class="stepper"><button type="button" id="s-menos">−</button><input id="s-cuotas" class="num" type="number" inputmode="numeric" min="1" max="60" value="1"><button type="button" id="s-mas">+</button></div></div>
      <div class="field"><label>Fecha de compra</label><input class="input" id="s-fecha" type="date" value="${F.fecha}"></div>
    </div>
    <div class="field"><span class="lbl">Tarjeta</span><div class="chips-sel" id="s-tarj">${chipsTarjetas(tarjs, F.tarjeta_id)}</div></div>
    <div class="field"><span class="lbl">¿Para quién?</span><div class="chips-sel" id="s-pers">${chipsPersonas(pers, F.persona_id)}</div></div>
    <div id="s-res"></div>
    <button class="btn ghost" id="s-reg" style="margin-top:12px">Me animo: registrar esta compra</button>`, (sh) => {
    const pintar = () => {
      F.monto = r2($('#s-monto', sh).value); F.cuotas = Math.min(60, Math.max(1, parseInt($('#s-cuotas', sh).value) || 1)); F.fecha = $('#s-fecha', sh).value || L.hoyISO(); F.descripcion = $('#s-desc', sh).value;
      const res = $('#s-res', sh);
      if (!(F.monto > 0)) { res.innerHTML = '<div class="preview"><div class="why">Escribe el monto para ver cómo quedarían tus próximos meses.</div></div>'; return; }
      const t = tarjetaDe(F.tarjeta_id); const ciclo = L.calcularCiclo(F.fecha, t);
      const est = F.cuotas > 1 ? estimarRecargo(t.id, F.cuotas) : null;
      const totalConInt = est ? r2(F.monto * (1 + est.pct / 100)) : F.monto;
      const cuotas = L.cronograma({ montoTotal: totalConInt, numCuotas: F.cuotas, primeraFechaPago: ciclo.primerPago, diaPago: t.dia_pago });
      const esMio = F.persona_id === principalId();
      const filas = cuotas.slice(0, 12).map(q => {
        const per = mesSueldo(q.fecha_pago); const r = resumenMes(per); const ing = ingresoMes(per);
        const tuyo = r2(r.tuyo + (esMio ? q.monto : 0)); const queda = ing ? r2(ing - tuyo) : null;
        const nivel = queda == null ? '' : queda < 0 ? 'bad' : ing && tuyo / ing >= 0.6 ? 'warn' : 'ok';
        return `<tr class="${nivel}"><td>${capital(L.mesCorto(per).slice(0, 3))} ${per.slice(2, 4)}</td><td>${fmt.format(r.tuyo)}</td><td>+${fmt.format(esMio ? q.monto : 0)}</td><td>${ing ? fmt.format(ing) : '—'}</td><td><b>${queda == null ? '—' : fmt.format(queda)}</b></td></tr>`;
      }).join('');
      const peor = cuotas.map(q => { const per = mesSueldo(q.fecha_pago); const ing = ingresoMes(per); return ing ? ing - (resumenMes(per).tuyo + (esMio ? q.monto : 0)) : null; }).filter(x => x != null);
      const minimo = peor.length ? Math.min(...peor) : null;
      const linea = Number(t.linea) > 0 ? r2(Number(t.linea) - lineaUsada(t) - F.monto) : null;
      let veredicto;
      if (minimo == null) veredicto = ['info', 'ℹ️', 'Agrega tu sueldo en Mi sueldo y avisos para decirte si te alcanza.'];
      else if (minimo < 0) veredicto = ['bad', '🚨', `<b>No te alcanza</b>: algún mes te quedarías en <b>${soles(minimo)}</b>. Prueba con más cuotas o espera.`];
      else if (peor.some((x, i) => { const per = mesSueldo(cuotas[i].fecha_pago); return (ingresoMes(per) - x) / ingresoMes(per) >= 0.6; })) veredicto = ['warn', '⚠️', `Te alcanza, pero justo: el mes más ajustado te quedarían <b>${soles(minimo)}</b>.`];
      else veredicto = ['ok', '💚', `<b>Sí te alcanza.</b> El mes más ajustado te quedarían <b>${soles(minimo)}</b>.`];
      res.innerHTML = `<div class="nota-a ${veredicto[0]}"><span class="ic">${veredicto[1]}</span><span>${veredicto[2]}${esMio ? '' : ' (es para otra persona: no afecta tu parte, pero sí ocupa tu línea).'}</span></div>
        ${linea != null ? `<div class="nota-a ${linea < 0 ? 'bad' : 'info'}"><span class="ic">💳</span><span>Línea disponible en ${esc(t.nombre)} después de comprar: <b>${soles(linea)}</b>${linea < 0 ? ' — no te alcanza la línea.' : '.'}</span></div>` : ''}
        ${est && est.pct > 0.05 ? `<div class="nota-a warn"><span class="ic">📊</span><span>Según tu historial, en ${esc(t.nombre)} a ${F.cuotas} cuotas pagas <b>+${est.pct.toFixed(1)}%</b>: cada cuota sería ≈ <b>${soles(cuotas[0].monto)}</b> (total ${soles(totalConInt)}). Ya lo incluí en el cálculo.</span></div>` : ''}
        <div class="why tiny" style="margin:10px 0 6px">1ª cuota el ${L.fechaHumana(ciclo.primerPago)}. Así quedarían tus meses (tu parte):</div>
        <div class="tablewrap"><table class="pivot num sim"><thead><tr><th>Mes</th><th>Ya tienes</th><th>Nueva</th><th>Ingresos</th><th>Te queda</th></tr></thead><tbody>${filas}</tbody></table></div>`;
    };
    sh.querySelectorAll('input').forEach(i => i.addEventListener('input', pintar));
    $('#s-menos', sh).onclick = () => { $('#s-cuotas', sh).value = Math.max(1, (parseInt($('#s-cuotas', sh).value) || 1) - 1); pintar(); };
    $('#s-mas', sh).onclick = () => { $('#s-cuotas', sh).value = Math.min(60, (parseInt($('#s-cuotas', sh).value) || 1) + 1); pintar(); };
    grupoChips(sh, '#s-tarj', (v) => { F.tarjeta_id = v; pintar(); });
    grupoChips(sh, '#s-pers', (v) => { F.persona_id = v; pintar(); });
    $('#s-reg', sh).onclick = () => {
      if (!(F.monto > 0)) { toast('Primero escribe el monto'); return; }
      const pre = { monto: F.monto, num_cuotas: F.cuotas, tarjeta_id: F.tarjeta_id, persona_id: F.persona_id, fecha_compra: F.fecha, descripcion: F.descripcion };
      cerrarHoja(); setTimeout(() => formCompra(null, pre), 280);
    };
    pintar(); setTimeout(() => $('#s-monto', sh)?.focus(), 300);
  });
}

function textoCiclo(t) {
  const ini = t.dia_cierre >= 28 ? 1 : t.dia_cierre + 1;
  const cuando = ['el mismo mes del cierre', 'el mes siguiente', 'dos meses después'][t.meses_pago ?? 1];
  return `Ciclo del ${ini} al ${t.dia_cierre} · paga el ${t.dia_pago}, ${cuando}`;
}

// ===================== Hoja inferior (modal) =====================
function abrirHoja(titulo, html, onMount) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-bg"></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-head"><h2>${titulo}</h2><button class="iconbtn" data-act="cerrar" aria-label="Cerrar">${ICON.x}</button></div>
      <div class="sheet-body">${html}</div>
    </div>`;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { root.querySelector('.sheet-bg').classList.add('show'); root.querySelector('.sheet').classList.add('show'); });
  root.querySelector('.sheet-bg').onclick = cerrarHoja;
  onMount?.(root.querySelector('.sheet'));
}
function cerrarHoja() {
  const root = $('#sheet-root');
  root.querySelector('.sheet')?.classList.remove('show');
  root.querySelector('.sheet-bg')?.classList.remove('show');
  document.body.style.overflow = '';
  setTimeout(() => { root.innerHTML = ''; }, 260);
}

const chipsPersonas = (pers, sel) => pers.map(p => `<button type="button" class="chip-sel ${p.id === sel ? 'on' : ''}" data-id="${p.id}">${esc(nombreCorto(p.nombre))}</button>`).join('');
const chipsTarjetas = (tarjs, sel) => tarjs.map(t => `<button type="button" class="chip-sel ${t.id === sel ? 'on' : ''}" data-id="${t.id}"><span class="dot" style="background:${t.color}"></span>${esc(t.nombre)}</button>`).join('');
const chipsCategorias = (cats, sel) => cats.map(c => `<button type="button" class="chip-sel cat ${c.id === sel ? 'on' : ''}" data-id="${c.id}"><span>${c.emoji}</span>${esc(c.nombre)}</button>`).join('');
function grupoChips(sh, selector, onPick) {
  $(selector, sh).onclick = (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    sh.querySelectorAll(selector + ' [data-id]').forEach(x => x.classList.toggle('on', x === b));
    onPick(b.dataset.id);
  };
}
const marcarChip = (sh, selector, id) => sh.querySelectorAll(selector + ' [data-id]').forEach(x => x.classList.toggle('on', x.dataset.id === id));

// ===================== Formulario de compra =====================
function formCompra(id, pre = null) {
  const c = id ? compraDe(id) : null;
  const tarjs = ordenar(S.tarjetas).filter(t => t.activa || t.id === c?.tarjeta_id);
  const pers = ordenar(S.personas).filter(p => p.activa || p.id === c?.persona_id);
  const cats = ordenar(S.categorias);
  if (!tarjs.length || !pers.length) { toast('Primero agrega una tarjeta'); S.tab = 'tarjetas'; render(); return; }
  const F = {
    monto: c ? c.monto_total : '', moneda: c?.moneda || 'PEN', descripcion: c?.descripcion || '',
    persona_id: c?.persona_id || (pers.find(p => p.id === pref.get('persona')) || pers[0])?.id,
    tarjeta_id: c?.tarjeta_id || (tarjs.find(t => t.id === pref.get('tarjeta')) || tarjs[0])?.id,
    categoria_id: c?.categoria_id || '', catManual: !!c?.categoria_id,
    fecha_compra: c?.fecha_compra || L.hoyISO(), num_cuotas: c?.num_cuotas || 1,
    manual: c?.pago_manual || false, fecha_manual: c?.primera_fecha_pago || '', fijo: false,
    cuotaFija: '', montosCuotas: null,
  };
  // Si la compra ya tenía cuotas con montos distintos a la división automática, se respetan
  if (c && c.num_cuotas > 1) {
    const qs = S.cuotas.filter(q => q.compra_id === c.id).sort((a, b) => a.numero - b.numero);
    const auto = L.cronograma({ montoTotal: c.monto_total, numCuotas: c.num_cuotas, primeraFechaPago: '2000-01-01' }).map(q => q.monto);
    if (qs.length === c.num_cuotas && qs.some((q, k) => Math.abs(Number(q.monto) - auto[k]) > 0.005)) F.montosCuotas = qs.map(q => Number(q.monto));
  }
  // Compra dividida entre varias personas: se edita como una sola
  const miembros = c?.grupo ? S.compras.filter(x => x.grupo === c.grupo) : (c ? [c] : []);
  F.dividir = miembros.length > 1; F.partes = {}; F.partesManual = F.dividir;
  if (F.dividir) {
    F.monto = suma(miembros, x => x.monto_total);
    const porNum = {}; for (const m of miembros) for (const q of S.cuotas.filter(q => q.compra_id === m.id)) porNum[q.numero] = r2((porNum[q.numero] || 0) + Number(q.monto));
    const auto = L.cronograma({ montoTotal: F.monto, numCuotas: F.num_cuotas, primeraFechaPago: '2000-01-01' }).map(q => q.monto);
    const enteras = Object.keys(porNum).sort((a, b) => a - b).map(k => porNum[k]);
    F.montosCuotas = F.num_cuotas > 1 && enteras.length === F.num_cuotas && enteras.some((v, k) => Math.abs(v - auto[k]) > 0.005) ? enteras : null;
    for (const m of miembros) { const q1 = S.cuotas.filter(q => q.compra_id === m.id).sort((a, b) => a.numero - b.numero)[0]; F.partes[m.persona_id] = F.num_cuotas > 1 ? Number(q1?.monto || 0) : Number(m.monto_total); }
  }
  if (pre) Object.assign(F, pre);
  let nPrevio = F.num_cuotas;

  const html = `
  <div class="field"><div class="lblrow"><label>${'Monto total de la compra'}</label>
    <div class="seg mini" id="c-mon"><button type="button" data-m="PEN" class="${F.moneda === 'PEN' ? 'on' : ''}">S/ Soles</button><button type="button" data-m="USD" class="${F.moneda === 'USD' ? 'on' : ''}">US$ Dólares</button></div></div>
    <div class="money"><span id="c-mon-s">${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num ${F.moneda === 'USD' ? 'usd' : ''}" id="c-monto" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0.00" value="${F.monto}"></div></div>
  <div class="field"><label for="c-desc">Descripción</label><input class="input" id="c-desc" placeholder="¿En qué se gastó?" value="${esc(F.descripcion)}" autocomplete="off" list="dl-desc">
    <datalist id="dl-desc">${[...new Set(S.compras.map(x => x.descripcion).filter(Boolean))].slice(0, 200).map(d => `<option value="${esc(d)}">`).join('')}</datalist></div>
  <div class="field"><span class="lbl">Categoría <span class="tiny" id="c-sug"></span></span><div class="chips-sel scroll" id="c-cat">${chipsCategorias(cats, F.categoria_id)}</div></div>
  <div class="switch"><div><b style="font-size:14px">👥 Dividir entre varias personas</b><div class="tiny">Una sola compra; cada uno paga su parte</div></div><button type="button" class="toggle ${F.dividir ? 'on' : ''}" id="c-div" aria-label="Dividir"></button></div>
  <div class="field ${F.dividir ? 'hidden' : ''}" id="c-pers-w"><span class="lbl">¿Quién usó la tarjeta?</span><div class="chips-sel" id="c-pers">${chipsPersonas(pers, F.persona_id)}<button type="button" class="chip-sel add" id="c-addp">+ Nueva</button></div></div>
  <div class="card divbox ${F.dividir ? '' : 'hidden'}" id="c-div-w">
    <span class="lbl">¿Entre quiénes?</span>
    <div class="chips-sel" id="c-div-pers" style="margin:6px 0 10px">${pers.map(p => `<button type="button" class="chip-sel ${F.partes[p.id] != null ? 'on' : ''}" data-id="${p.id}">${esc(nombreCorto(p.nombre))}</button>`).join('')}</div>
    <div id="c-div-rows"></div>
    <div class="btnrow" style="margin-top:8px"><button type="button" class="btn sm ghost grow" id="c-div-igual">⚖️ Repartir en partes iguales</button></div>
    <div id="c-div-sum" style="margin-top:8px"></div>
  </div>
  <div class="field"><span class="lbl">Tarjeta</span><div class="chips-sel" id="c-tarj">${chipsTarjetas(tarjs, F.tarjeta_id)}</div></div>
  ${c ? '' : `<div class="switch"><div><b style="font-size:14px">🔁 Es un gasto fijo mensual</b><div class="tiny">Se repite cada mes con el mismo monto hasta que lo canceles</div></div><button type="button" class="toggle" id="c-fijo" aria-label="Gasto fijo"></button></div>`}
  <div class="two">
    <div class="field"><label for="c-fecha" id="c-fecha-l">Fecha de compra</label><input class="input" id="c-fecha" type="date" value="${F.fecha_compra}"></div>
    <div class="field" id="c-cuotas-w"><span class="lbl">Cuotas</span><div class="stepper"><button type="button" id="c-menos">−</button><input id="c-cuotas" class="num" type="number" inputmode="numeric" min="1" max="60" value="${F.num_cuotas}"><button type="button" id="c-mas">+</button></div></div>
  </div>
  <div class="field ${F.num_cuotas > 1 ? '' : 'hidden'}" id="c-cuota-w">
    <label for="c-cuota">Cuota mensual que te cobra el banco</label>
    <div class="money sm"><span class="c-mon-s2">${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num" id="c-cuota" type="number" inputmode="decimal" step="0.01" value="${F.cuotaFija}"></div>
    <span class="tiny" id="c-cuota-h"></span></div>
  <div id="c-man-w" class="card" style="padding:12px 14px;margin-bottom:14px">
    <b style="font-size:14px">📅 ¿El banco lo cobró en otro mes?</b>
    <div class="tiny" style="margin:2px 0 10px">La fecha de pago se calcula sola. Si el banco lo procesó tarde (o antes), muévelo aquí; las demás cuotas se corren igual.</div>
    <div class="btnrow"><button type="button" class="btn sm ghost grow" id="c-ant">◀ Un mes antes</button><button type="button" class="btn sm ghost grow" id="c-sig">Un mes después ▶</button></div>
    <div class="switch" style="padding:10px 0 0"><span class="tiny">Poner la fecha exacta a mano</span><button type="button" class="toggle ${F.manual ? 'on' : ''}" id="c-man" aria-label="Fecha manual"></button></div>
    <div class="field ${F.manual ? '' : 'hidden'}" id="c-fman-w" style="margin:8px 0 0"><label for="c-fman">Primer pago</label><input class="input" id="c-fman" type="date" value="${F.fecha_manual}"></div>
    <button type="button" class="btn sm ghost ${F.manual ? '' : 'hidden'}" id="c-auto" style="margin-top:8px;width:100%">↺ Volver a la fecha automática</button>
  </div>
  <div class="preview" id="c-prev"></div>
  <div class="err" id="c-err"></div>
  <button class="btn" id="c-save">${c ? 'Guardar cambios' : 'Guardar gasto'}</button>
  ${c ? `<button class="btn ghost ${miembros.length > 1 ? 'hidden' : ''}" id="c-tofijo" style="margin-top:10px">🔁 Convertir en gasto fijo mensual</button>
         <button class="btn danger" id="c-del" style="margin-top:10px">Eliminar gasto</button>` : ''}
  ${c?.importado ? '<p class="tiny" style="text-align:center">Registro importado del Excel antiguo</p>' : ''}`;

  abrirHoja(c ? 'Editar gasto' : 'Nuevo gasto', html, (sh) => {
    const val = () => {
      F.monto = $('#c-monto', sh).value; F.descripcion = $('#c-desc', sh).value;
      F.fecha_compra = $('#c-fecha', sh).value; F.num_cuotas = F.fijo ? 1 : Math.min(60, Math.max(1, parseInt($('#c-cuotas', sh).value) || 1));
      F.fecha_manual = $('#c-fman', sh).value; F.cuotaFija = $('#c-cuota', sh).value;
      if (F.num_cuotas !== nPrevio) { F.montosCuotas = null; F.cuotaFija = ''; $('#c-cuota', sh).value = ''; nPrevio = F.num_cuotas; }
    };
    const sugerir = () => {
      const clave = sugerirClave(F.descripcion); const cat = S.categorias.find(x => x.clave === clave);
      $('#c-sug', sh).textContent = cat && !F.catManual ? '· sugerida automáticamente' : '';
      if (!F.catManual && cat) { F.categoria_id = cat.id; marcarChip(sh, '#c-cat', cat.id); }
    };
    const plan = () => {
      const t = tarjetaDe(F.tarjeta_id);
      if (!F.fecha_compra) return null;
      const ciclo = L.calcularCiclo(F.fecha_compra, t);
      const usarManual = F.manual && F.fecha_manual && !F.fijo;
      const primera = usarManual ? F.fecha_manual : ciclo.primerPago;
      const total = r2(F.monto);
      let cuotas = L.cronograma({ montoTotal: total, numCuotas: F.num_cuotas, primeraFechaPago: primera, diaPago: usarManual ? undefined : t.dia_pago });
      const auto = cuotas.map(q => q.monto);
      if (F.num_cuotas > 1 && r2(F.cuotaFija) > 0) cuotas = cuotas.map(q => ({ ...q, monto: r2(F.cuotaFija) }));
      if (F.num_cuotas > 1 && F.montosCuotas?.length === cuotas.length) cuotas = cuotas.map((q, k) => ({ ...q, monto: F.montosCuotas[k] != null && F.montosCuotas[k] !== '' ? r2(F.montosCuotas[k]) : q.monto }));
      if (c?.cuota_ref && F.num_cuotas === 1) { const [n, tt] = c.cuota_ref.split('/').map(Number); cuotas = cuotas.map(q => ({ ...q, numero: n, total: tt })); }
      return { t, ciclo, primera, total, cuotas, auto, usarManual, pagado: suma(cuotas) };
    };
    const resumenCuotas = (p) => {
      const extra = r2(p.pagado - p.total); const pctI = p.total ? extra / p.total * 100 : 0;
      return extra > 0.009 ? `<div class="cq tot"><span>Pagas en total</span><b class="num">${dinero(p.pagado, F.moneda)}</b></div><div class="cq int"><span>Interés / comisión</span><b class="num">+${dinero(extra, F.moneda)} (${pctI.toFixed(1)}%)</b></div>`
        : extra < -0.009 ? `<div class="cq tot"><span>Suma de cuotas</span><b class="num">${dinero(p.pagado, F.moneda)}</b></div><div class="cq"><span class="tiny">Las cuotas suman menos que el total</span><span></span></div>`
        : `<div class="cq tot"><span>Total</span><b class="num">${dinero(p.total, F.moneda)}</b></div>`;
    };
    const pintar = () => {
      val();
      const mon = F.moneda === 'USD' ? 'US$' : 'S/';
      $('#c-mon-s', sh).textContent = mon; sh.querySelectorAll('.c-mon-s2').forEach(x => { x.textContent = mon; });
      $('#c-monto', sh).classList.toggle('usd', F.moneda === 'USD'); $('#c-cuota', sh).classList.toggle('usd', F.moneda === 'USD');
      $('#c-cuota-w', sh).classList.toggle('hidden', F.num_cuotas <= 1 || F.fijo);
      $('#c-cuotas-w', sh).classList.toggle('hidden', F.fijo);
      $('#c-man-w', sh).classList.toggle('hidden', F.fijo);
      $('#c-fecha-l', sh).textContent = F.fijo ? 'Primer cobro' : 'Fecha de compra';
      const p = plan(); const prev = $('#c-prev', sh);
      if (!p) { prev.innerHTML = '<div class="why">Elige la fecha.</div>'; return; }
      if (F.fijo) {
        const proximos = L.cargosFijo({ desde: F.fecha_compra, dia_cargo: L.partes(F.fecha_compra).d }, p.t, L.sumarPeriodo(L.periodo(F.fecha_compra), 2));
        prev.innerHTML = `<div class="why">Se cobrará <b>${dinero(r2(F.monto), F.moneda)}</b> el día <b>${L.partes(F.fecha_compra).d}</b> de cada mes en ${esc(p.t.nombre)}, hasta que lo canceles.</div>` +
          proximos.map(g => `<div class="cq"><span>Cobro ${L.fechaCorta(g.fecha_cargo).slice(0, 5)} → paga ${L.fechaCorta(g.fecha_pago)}</span><b class="num">${dinero(r2(F.monto), F.moneda)}</b></div>`).join('') + '<div class="cq"><span>… y así cada mes</span><span></span></div>';
        return;
      }
      // Ayuda de la cuota: calculada + estadística de intereses de esa tarjeta
      if (F.num_cuotas > 1) {
        const est = estimarRecargo(F.tarjeta_id, F.num_cuotas);
        $('#c-cuota', sh).placeholder = fmt.format(p.auto[0]);
        $('#c-cuota-h', sh).innerHTML = `Dividido sin interés: <b>${dinero(p.auto[0], F.moneda)}</b>. Si el banco te cobra otra cuota, escríbela aquí o edita cada cuota abajo.` +
          (est ? `<br>📊 En esta tarjeta, a ${F.num_cuotas} cuotas sueles pagar <b>+${est.pct.toFixed(1)}%</b> (≈ ${dinero(r2(p.total * (1 + est.pct / 100) / F.num_cuotas), F.moneda)} por cuota, según ${est.n} compra${est.n > 1 ? 's' : ''}).` : '');
      }
      const why = p.usarManual ? `Primer pago puesto a mano: <b>${L.fechaHumana(p.primera)}</b>.`
        : `Compra del <b>${L.fechaHumana(F.fecha_compra)}</b> → entra al ciclo <b>${L.fechaCorta(p.ciclo.inicio).slice(0, 5)} al ${L.fechaCorta(p.ciclo.cierre).slice(0, 5)}</b> de ${esc(p.t.nombre)} → se paga el <b>${L.fechaHumana(p.ciclo.primerPago)}</b>.`;
      const editable = p.cuotas.length > 1;
      prev.innerHTML = `<div class="why">${why}${editable ? '<br><span class="tiny">Puedes editar el monto de cada cuota.</span>' : ''}</div>` +
        p.cuotas.map((q, k) => editable
          ? `<div class="cq"><span>Cuota ${q.numero}/${q.total} · ${L.fechaCorta(q.fecha_pago)}</span><input class="cq-in num" data-i="${k}" type="number" inputmode="decimal" step="0.01" value="${q.monto.toFixed(2)}"></div>`
          : `<div class="cq"><span>${q.total > 1 ? `Cuota ${q.numero}/${q.total}` : 'Pago único'} · ${L.fechaCorta(q.fecha_pago)}</span><b class="num">${dinero(q.monto, F.moneda)}</b></div>`).join('') +
        `<div id="c-sum">${editable ? resumenCuotas(p) : ''}</div>`;
    };
    sh.querySelectorAll('input').forEach(i => i.addEventListener('input', pintar));
    $('#c-cuota', sh).addEventListener('input', () => { F.montosCuotas = null; });
    // Editar una cuota puntual: solo actualiza el resumen (sin redibujar para no perder el foco)
    $('#c-prev', sh).addEventListener('input', (e) => {
      if (!e.target.classList.contains('cq-in')) return;
      const ins = [...sh.querySelectorAll('.cq-in')];
      F.montosCuotas = ins.map(x => x.value);
      const p = plan(); $('#c-sum', sh).innerHTML = resumenCuotas(p);
    });
    $('#c-desc', sh).addEventListener('input', () => { val(); sugerir(); });
    $('#c-mon', sh).onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; F.moneda = b.dataset.m; sh.querySelectorAll('#c-mon button').forEach(x => x.classList.toggle('on', x === b)); pintar(); };
    grupoChips(sh, '#c-cat', (v) => { F.categoria_id = v; F.catManual = true; $('#c-sug', sh).textContent = ''; });
    grupoChips(sh, '#c-pers', (v) => { F.persona_id = v; });
    // ----- Dividir entre personas -----
    const baseDiv = () => { const p = plan(); if (!p) return 0; return F.num_cuotas > 1 ? p.cuotas[0].monto : p.total; };
    const elegidos = () => [...sh.querySelectorAll('#c-div-pers .on')].map(b => b.dataset.id);
    const igual = () => { const ids = elegidos(); const base = baseDiv(); const k = ids.length; if (!k) return;
      const parte = Math.floor(base / k * 100) / 100; F.partes = {}; ids.forEach((id, i) => { F.partes[id] = i === k - 1 ? r2(base - parte * (k - 1)) : parte; }); F.partesManual = false; };
    const sumaDiv = () => {
      const base = baseDiv(); const ids = elegidos(); const tot = r2(ids.reduce((a, id) => a + (Number(F.partes[id]) || 0), 0)); const dif = r2(base - tot);
      const por = F.num_cuotas > 1 ? 'de cada cuota' : 'del total';
      $('#c-div-sum', sh).innerHTML = ids.length < 2 ? '<span class="tiny">Elige al menos 2 personas.</span>'
        : Math.abs(dif) < 0.01 ? `<span class="tiny txt-ok">✓ Las partes suman ${dinero(tot, F.moneda)} ${por}.</span>`
        : `<span class="tiny txt-warn">Las partes suman ${dinero(tot, F.moneda)}; ${dif > 0 ? 'faltan' : 'sobran'} ${dinero(Math.abs(dif), F.moneda)} para llegar a ${dinero(base, F.moneda)} ${por}.</span>`;
    };
    const filasDiv = () => {
      const ids = elegidos(); const n = F.num_cuotas;
      if (!F.partesManual || ids.some(id => F.partes[id] == null) || Object.keys(F.partes).some(id => !ids.includes(id))) igual();
      $('#c-div-rows', sh).innerHTML = ids.map(id => { const p = personaDe(id); const v = Number(F.partes[id]) || 0;
        return `<div class="divrow"><span class="avatar">${esc(iniciales(p.nombre))}</span><span class="grow"><b>${esc(nombreCorto(p.nombre))}</b>${n > 1 ? `<br><span class="tiny div-tot" data-pid="${id}">${n} cuotas · total ≈ ${dinero(r2(v * n), F.moneda)}</span>` : ''}</span>
          <div class="money xs"><span>${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num div-in" data-pid="${id}" type="number" inputmode="decimal" step="0.01" value="${v.toFixed(2)}"></div></div>`; }).join('') +
        `<p class="tiny" style="margin:4px 0 0">${n > 1 ? 'Monto que paga cada uno <b>en cada cuota</b>.' : 'Monto que paga cada uno.'}</p>`;
      sumaDiv();
    };
    $('#c-div', sh).onclick = (e) => {
      F.dividir = !F.dividir; e.currentTarget.classList.toggle('on', F.dividir);
      $('#c-div-w', sh).classList.toggle('hidden', !F.dividir); $('#c-pers-w', sh).classList.toggle('hidden', F.dividir);
      if (F.dividir && !elegidos().length) { const b = sh.querySelector(`#c-div-pers [data-id="${F.persona_id}"]`); b?.classList.add('on'); }
      if (F.dividir) filasDiv();
    };
    $('#c-div-pers', sh).onclick = (e) => { const b = e.target.closest('[data-id]'); if (!b) return; b.classList.toggle('on'); filasDiv(); };
    $('#c-div-igual', sh).onclick = () => { igual(); filasDiv(); };
    $('#c-div-rows', sh).addEventListener('input', (e) => { if (!e.target.classList.contains('div-in')) return; F.partes[e.target.dataset.pid] = e.target.value; F.partesManual = true;
      const t = sh.querySelector(`.div-tot[data-pid="${e.target.dataset.pid}"]`); if (t) t.textContent = `${F.num_cuotas} cuotas · total ≈ ${dinero(r2((Number(e.target.value) || 0) * F.num_cuotas), F.moneda)}`;
      sumaDiv(); });
    // Si cambia el monto o las cuotas, se vuelve a repartir (salvo que hayas editado a mano)
    const repartirSiCambia = () => { if (F.dividir) { if (!F.partesManual) igual(); filasDiv(); } };
    ['#c-monto', '#c-cuotas', '#c-cuota'].forEach(sel => $(sel, sh).addEventListener('input', () => setTimeout(repartirSiCambia, 0)));
    $('#c-menos', sh).addEventListener('click', () => setTimeout(repartirSiCambia, 0));
    $('#c-mas', sh).addEventListener('click', () => setTimeout(repartirSiCambia, 0));
    if (F.dividir) filasDiv();
    grupoChips(sh, '#c-tarj', (v) => { F.tarjeta_id = v; pintar(); });
    $('#c-addp', sh).onclick = async () => {
      const n = prompt('Nombre de la persona'); if (!n?.trim()) return;
      const p = { id: uid(), nombre: n.trim().toUpperCase(), activa: true, orden: S.personas.length };
      try {
        await db.insertar('personas', p); S.personas.push(p); F.persona_id = p.id;
        $('#c-addp', sh).insertAdjacentHTML('beforebegin', chipsPersonas([p], p.id)); marcarChip(sh, '#c-pers', p.id);
      } catch (e) { toast('Error: ' + e.message); }
    };
    $('#c-menos', sh).onclick = () => { $('#c-cuotas', sh).value = Math.max(1, (parseInt($('#c-cuotas', sh).value) || 1) - 1); pintar(); };
    $('#c-mas', sh).onclick = () => { $('#c-cuotas', sh).value = Math.min(60, (parseInt($('#c-cuotas', sh).value) || 1) + 1); pintar(); };
    const ponerManual = (on) => { F.manual = on; $('#c-man', sh).classList.toggle('on', on); $('#c-fman-w', sh).classList.toggle('hidden', !on); $('#c-auto', sh).classList.toggle('hidden', !on); };
    $('#c-man', sh).onclick = () => {
      ponerManual(!F.manual);
      if (F.manual && !$('#c-fman', sh).value) { const p = plan(); if (p) $('#c-fman', sh).value = p.ciclo.primerPago; }
      pintar();
    };
    const mover = (k) => { val(); const p = plan(); if (!p) return; const base = F.manual && F.fecha_manual ? F.fecha_manual : p.ciclo.primerPago;
      const t = tarjetaDe(F.tarjeta_id); $('#c-fman', sh).value = L.sumarMeses(base, k, t.dia_pago || L.partes(base).d); ponerManual(true); pintar();
      toast(`Primer pago: ${L.fechaCorta($('#c-fman', sh).value)}`); };
    $('#c-ant', sh).onclick = () => mover(-1);
    $('#c-sig', sh).onclick = () => mover(1);
    $('#c-auto', sh).onclick = () => { $('#c-fman', sh).value = ''; ponerManual(false); pintar(); };
    const tf = $('#c-fijo', sh); if (tf) tf.onclick = () => { F.fijo = !F.fijo; tf.classList.toggle('on', F.fijo); pintar(); };
    $('#c-save', sh).onclick = async () => {
      val(); const p = plan(); const err = $('#c-err', sh);
      if (!(r2(F.monto) > 0)) { err.textContent = 'Ingresa un monto mayor a 0'; return; }
      if (!F.fecha_compra) { err.textContent = 'Falta la fecha'; return; }
      if (!F.categoria_id) { err.textContent = 'Elige una categoría'; return; }
      if (p.cuotas.some(q => !(q.monto > 0))) { err.textContent = 'Revisa el monto de las cuotas'; return; }
      const btn = $('#c-save', sh); btn.disabled = true; btn.textContent = 'Guardando…';
      try {
        pref.set('persona', F.persona_id); pref.set('tarjeta', F.tarjeta_id);
        if (F.fijo) {
          const f = { id: uid(), persona_id: F.persona_id, tarjeta_id: F.tarjeta_id, categoria_id: F.categoria_id, descripcion: F.descripcion.trim(), monto: r2(F.monto), moneda: F.moneda, dia_cargo: L.partes(F.fecha_compra).d, desde: F.fecha_compra, hasta: null };
          await db.insertar('fijos', f); S.fijos.push(f);
          cerrarHoja(); toast('Gasto fijo guardado 🔁'); render(); return;
        }
        if (F.dividir) {
          const ids = [...sh.querySelectorAll('#c-div-pers .on')].map(b => b.dataset.id);
          const base = F.num_cuotas > 1 ? p.cuotas[0].monto : p.total; const tot = r2(ids.reduce((a, id) => a + (Number(F.partes[id]) || 0), 0));
          if (ids.length < 2) { err.textContent = 'Elige al menos 2 personas para dividir'; btn.disabled = false; btn.textContent = 'Guardar'; return; }
          if (Math.abs(tot - base) >= 0.01) { err.textContent = `Las partes deben sumar ${dinero(base, F.moneda)} (ahora suman ${dinero(tot, F.moneda)})`; btn.disabled = false; btn.textContent = 'Guardar'; return; }
          await guardarCompraDividida(miembros, F, p, ids.map(id => ({ pid: id, parte: Number(F.partes[id]) })), base);
        } else {
          if (miembros.length > 1) await borrarCompras(miembros.filter(m => m.id !== c.id));
          if (c && c.grupo) c.grupo = null;
          await guardarCompra(c, F, p);
        }
        cerrarHoja(); toast(c ? 'Cambios guardados' : F.dividir ? 'Compra dividida y guardada 👥' : 'Gasto guardado ✓');
        if (!c) S.mes = mesSueldo(p.cuotas[0].fecha_pago);
        render();
      } catch (e) { err.textContent = 'No se pudo guardar: ' + e.message; btn.disabled = false; btn.textContent = 'Reintentar'; }
    };
    if (c) {
      $('#c-del', sh).onclick = async () => {
        if (!confirm(miembros.length > 1 ? `Esta compra está dividida entre ${miembros.length} personas. ¿Eliminarla completa, con todas sus cuotas?` : '¿Eliminar este gasto y todas sus cuotas?')) return;
        try {
          await borrarCompras(miembros.length ? miembros : [c]);
          cerrarHoja(); toast('Gasto eliminado'); render();
        } catch (e) { toast('Error: ' + e.message); }
      };
      $('#c-tofijo', sh).onclick = () => { cerrarHoja(); setTimeout(() => formFijo(null, c), 280); };
    }
    if (!c) sugerir();
    pintar();
    sh.querySelector('#c-cat .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    if (!c) setTimeout(() => $('#c-monto', sh)?.focus(), 300);
  });
}

async function borrarCompras(lista) {
  const ids = lista.map(x => x.id); if (!ids.length) return;
  await db.borrarVarios('compras', ids);
  if (modoDemo) await db.borrarVarios('cuotas', S.cuotas.filter(q => ids.includes(q.compra_id)).map(q => q.id));
  S.compras = S.compras.filter(x => !ids.includes(x.id)); S.cuotas = S.cuotas.filter(q => !ids.includes(q.compra_id));
}

/** Guarda una compra dividida: una compra por persona (mismo grupo), cada una con sus cuotas. */
async function guardarCompraDividida(miembros, F, p, partes, base) {
  const ahora = new Date().toISOString();
  const grupo = miembros.find(m => m.grupo)?.grupo || uid();
  const previo = miembros[0];
  if (miembros.length) await borrarCompras(miembros);
  const nuevas = [], cuotas = []; const acum = p.cuotas.map(() => 0); let acumTotal = 0;
  partes.forEach(({ pid, parte }, i) => {
    const ultimo = i === partes.length - 1; const ratio = base ? parte / base : 0; const id = uid();
    const monto_total = ultimo ? r2(p.total - acumTotal) : r2(p.total * ratio); acumTotal = r2(acumTotal + monto_total);
    nuevas.push({ id, grupo, persona_id: pid, tarjeta_id: F.tarjeta_id, categoria_id: F.categoria_id || null, descripcion: F.descripcion.trim(), monto_total, moneda: F.moneda || 'PEN',
      num_cuotas: F.num_cuotas, fecha_compra: F.fecha_compra, primera_fecha_pago: p.cuotas[0].fecha_pago, pago_manual: !!p.usarManual, importado: false,
      created_at: previo?.created_at || ahora, updated_at: ahora });
    p.cuotas.forEach((q, k) => { const m = ultimo ? r2(q.monto - acum[k]) : r2(q.monto * ratio); acum[k] = r2(acum[k] + m);
      cuotas.push({ id: uid(), compra_id: id, numero: q.numero, total: q.total, monto: m, fecha_pago: q.fecha_pago }); });
  });
  await db.insertar('compras', nuevas); S.compras.push(...nuevas);
  await db.insertar('cuotas', cuotas); S.cuotas.push(...cuotas);
}

async function guardarCompra(c, F, p) {
  const ahora = new Date().toISOString();
  const datos = {
    persona_id: F.persona_id, tarjeta_id: F.tarjeta_id, categoria_id: F.categoria_id || null, descripcion: F.descripcion.trim(),
    monto_total: p.total, moneda: F.moneda || 'PEN', num_cuotas: F.num_cuotas, fecha_compra: F.fecha_compra,
    primera_fecha_pago: p.cuotas[0].fecha_pago, pago_manual: !!p.usarManual, updated_at: ahora,
  };
  if (c && 'grupo' in c) datos.grupo = c.grupo || null;
  const id = c?.id || uid();
  const cuotas = p.cuotas.map(q => ({ id: uid(), compra_id: id, numero: q.numero, total: q.total, monto: q.monto, fecha_pago: q.fecha_pago }));
  if (c) {
    await db.actualizar('compras', id, datos);
    await db.borrarDonde('cuotas', 'compra_id', id);
    Object.assign(c, datos);
    S.cuotas = S.cuotas.filter(q => q.compra_id !== id);
  } else {
    const nueva = { id, ...datos, importado: false, created_at: ahora };
    await db.insertar('compras', nueva); S.compras.push(nueva);
  }
  await db.insertar('cuotas', cuotas); S.cuotas.push(...cuotas);
}

// ===================== Formulario gasto fijo =====================
function formFijo(id, origen = null) {
  const f = id ? S.fijos.find(x => x.id === id) : null;
  const tarjs = ordenar(S.tarjetas).filter(t => t.activa || t.id === f?.tarjeta_id);
  const pers = ordenar(S.personas).filter(p => p.activa || p.id === f?.persona_id);
  const cats = ordenar(S.categorias);
  const base = f || (origen ? {
    persona_id: origen.persona_id, tarjeta_id: origen.tarjeta_id, categoria_id: origen.categoria_id, descripcion: origen.descripcion, moneda: origen.moneda || 'PEN',
    monto: origen.num_cuotas > 1 ? r2(origen.monto_total / origen.num_cuotas) : origen.monto_total,
    dia_cargo: L.partes(origen.fecha_compra).d, desde: L.sumarMeses(origen.fecha_compra, 1), hasta: null,
  } : { persona_id: principalId(), tarjeta_id: tarjs[0]?.id, categoria_id: S.categorias.find(c => c.clave === 'suscripcion')?.id || '', descripcion: '', monto: '', dia_cargo: Number(L.hoyISO().slice(8)), desde: L.hoyISO(), hasta: null });
  const F = { moneda: 'PEN', ...base };
  const cancelado = f?.hasta && f.hasta <= L.hoyISO();
  const html = `
  ${origen ? `<div class="preview"><div class="why">Se crea un gasto fijo a partir de <b>${esc(origen.descripcion)}</b>, empezando el mes siguiente. Si ya tenías anotados meses futuros iguales, te ofreceré borrarlos para que no se dupliquen.</div></div>` : ''}
  <div class="field"><div class="lblrow"><label>Monto mensual</label><div class="seg mini" id="f-mon"><button type="button" data-m="PEN" class="${F.moneda !== 'USD' ? 'on' : ''}">S/ Soles</button><button type="button" data-m="USD" class="${F.moneda === 'USD' ? 'on' : ''}">US$ Dólares</button></div></div><div class="money"><span id="f-mon-s">${F.moneda === 'USD' ? 'US$' : 'S/'}</span><input class="input num" id="f-monto" type="number" inputmode="decimal" step="0.01" value="${F.monto}"></div></div>
  <div class="field"><label>Descripción</label><input class="input" id="f-desc" value="${esc(F.descripcion)}" placeholder="Ej. Netflix, Internet casa, Dentista"></div>
  <div class="field"><span class="lbl">Categoría</span><div class="chips-sel scroll" id="f-cat">${chipsCategorias(cats, F.categoria_id)}</div></div>
  <div class="field"><span class="lbl">¿De quién es?</span><div class="chips-sel" id="f-pers">${chipsPersonas(pers, F.persona_id)}</div></div>
  <div class="field"><span class="lbl">Tarjeta</span><div class="chips-sel" id="f-tarj">${chipsTarjetas(tarjs, F.tarjeta_id)}</div></div>
  <div class="two">
    <div class="field"><label>Día de cobro</label><input class="input num" id="f-dia" type="number" inputmode="numeric" min="1" max="31" value="${F.dia_cargo}"></div>
    <div class="field"><label>Desde</label><input class="input" id="f-desde" type="date" value="${F.desde}"></div>
  </div>
  <div class="preview" id="f-prev"></div>
  <div class="err" id="f-err"></div>
  <button class="btn" id="f-save">${f ? 'Guardar cambios' : 'Guardar gasto fijo'}</button>
  ${f ? `<div class="card" style="margin-top:14px;padding:14px">
      <b style="font-size:14px">${cancelado ? 'Este gasto fijo está cancelado' : 'Cancelar este gasto fijo'}</b>
      <p class="tiny" style="margin:4px 0 10px">${cancelado ? 'Puedes reactivarlo para que siga cobrándose.' : 'Deja de aparecer desde la fecha que elijas en adelante. Los meses anteriores se conservan.'}</p>
      ${cancelado ? '<button class="btn ghost" id="f-react">Reactivar</button>' : `<div class="two"><input class="input" id="f-hasta" type="date" value="${f.hasta || L.hoyISO()}"><button class="btn danger" id="f-cancel">Cancelar desde ahí</button></div>`}
    </div>
    <button class="btn danger" id="f-del" style="margin-top:4px">Eliminar por completo</button>` : ''}`;
  abrirHoja(f ? 'Gasto fijo' : 'Nuevo gasto fijo', html, (sh) => {
    const val = () => { F.monto = $('#f-monto', sh).value; F.descripcion = $('#f-desc', sh).value; F.dia_cargo = Math.min(31, Math.max(1, parseInt($('#f-dia', sh).value) || 1)); F.desde = $('#f-desde', sh).value; };
    const pintar = () => {
      val(); const t = tarjetaDe(F.tarjeta_id); if (!F.desde) return;
      const desde = F.desde > L.hoyISO() ? F.desde : L.hoyISO();
      const prox = L.cargosFijo({ ...F, desde: F.desde, hasta: f?.hasta }, t, L.sumarPeriodo(L.periodo(desde), 3)).filter(g => g.fecha_cargo >= L.sumarMeses(desde, -1)).slice(0, 3);
      $('#f-prev', sh).innerHTML = `<div class="why">Cobro el día <b>${F.dia_cargo}</b> de cada mes en ${esc(t.nombre)}.</div>` + (prox.length ? prox.map(g => `<div class="cq"><span>Cobro ${L.fechaCorta(g.fecha_cargo).slice(0, 5)} → paga ${L.fechaCorta(g.fecha_pago)}</span><b class="num">${soles(r2(F.monto))}</b></div>`).join('') : '<div class="cq"><span>Sin cobros próximos</span><span></span></div>');
    };
    sh.querySelectorAll('#f-monto,#f-desc,#f-dia,#f-desde').forEach(i => i.addEventListener('input', pintar));
    $('#f-mon', sh).onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; F.moneda = b.dataset.m; sh.querySelectorAll('#f-mon button').forEach(x => x.classList.toggle('on', x === b)); $('#f-mon-s', sh).textContent = F.moneda === 'USD' ? 'US$' : 'S/'; $('#f-monto', sh).classList.toggle('usd', F.moneda === 'USD'); };
    grupoChips(sh, '#f-cat', (v) => { F.categoria_id = v; });
    grupoChips(sh, '#f-pers', (v) => { F.persona_id = v; });
    grupoChips(sh, '#f-tarj', (v) => { F.tarjeta_id = v; pintar(); });
    $('#f-save', sh).onclick = async () => {
      val(); const err = $('#f-err', sh);
      if (!(r2(F.monto) > 0)) { err.textContent = 'Ingresa el monto mensual'; return; }
      if (!F.descripcion.trim()) { err.textContent = 'Escribe una descripción'; return; }
      if (!F.categoria_id) { err.textContent = 'Elige una categoría'; return; }
      if (!F.desde) { err.textContent = 'Elige desde cuándo'; return; }
      const datos = { persona_id: F.persona_id, tarjeta_id: F.tarjeta_id, categoria_id: F.categoria_id, descripcion: F.descripcion.trim(), monto: r2(F.monto), moneda: F.moneda, dia_cargo: F.dia_cargo, desde: F.desde };
      try {
        if (f) { await db.actualizar('fijos', f.id, datos); Object.assign(f, datos); }
        else {
          const n = { id: uid(), ...datos, hasta: null }; await db.insertar('fijos', n); S.fijos.push(n);
          if (origen) {
            const dups = S.compras.filter(x => x.id !== origen.id && x.tarjeta_id === origen.tarjeta_id && normalizar(x.descripcion) === normalizar(origen.descripcion) && x.fecha_compra >= F.desde);
            if (dups.length && confirm(`Encontré ${dups.length} registro(s) de "${origen.descripcion}" desde ${L.fechaCorta(F.desde)} que ya tenías anotados a mano. ¿Borrarlos para que no se dupliquen con el gasto fijo?`)) {
              const ids = dups.map(x => x.id); await db.borrarVarios('compras', ids);
              if (modoDemo) await db.borrarVarios('cuotas', S.cuotas.filter(q => ids.includes(q.compra_id)).map(q => q.id));
              S.compras = S.compras.filter(x => !ids.includes(x.id)); S.cuotas = S.cuotas.filter(q => !ids.includes(q.compra_id));
            }
          }
        }
        cerrarHoja(); toast('Gasto fijo guardado 🔁'); S.tab = 'gastos'; S.vistaGastos = 'fijos'; render();
      } catch (e) { err.textContent = e.message; }
    };
    if (f) {
      const can = $('#f-cancel', sh); if (can) can.onclick = async () => {
        const h = $('#f-hasta', sh).value; if (!h) return;
        try { await db.actualizar('fijos', f.id, { hasta: h }); f.hasta = h; cerrarHoja(); toast('Gasto fijo cancelado'); render(); } catch (e) { toast(e.message); }
      };
      const re = $('#f-react', sh); if (re) re.onclick = async () => {
        try { await db.actualizar('fijos', f.id, { hasta: null }); f.hasta = null; cerrarHoja(); toast('Reactivado'); render(); } catch (e) { toast(e.message); }
      };
      $('#f-del', sh).onclick = async () => {
        if (!confirm('¿Eliminar por completo? También desaparece de los meses pasados. Si solo ya no lo pagas, mejor usa "Cancelar".')) return;
        try { await db.borrar('fijos', f.id); S.fijos = S.fijos.filter(x => x.id !== f.id); cerrarHoja(); render(); } catch (e) { toast(e.message); }
      };
    }
    pintar();
  });
}

function cancelarFijosSeleccionados() {
  const ids = [...S.seleccionFijos]; if (!ids.length) return;
  abrirHoja(`Cancelar ${ids.length} gasto${ids.length > 1 ? 's' : ''} fijo${ids.length > 1 ? 's' : ''}`, `
    <div class="preview">${ids.map(i => { const f = S.fijos.find(x => x.id === i); return `<div class="cq"><span>${esc(f.descripcion)}</span><b class="num">${soles(f.monto)}</b></div>`; }).join('')}</div>
    <div class="field"><label>Dejan de cobrarse desde</label><input class="input" id="m-hasta" type="date" value="${L.hoyISO()}"></div>
    <button class="btn danger" id="m-ok">Cancelar todos desde esa fecha</button>`, (sh) => {
    $('#m-ok', sh).onclick = async () => {
      const h = $('#m-hasta', sh).value; if (!h) return;
      try {
        await db.actualizarVarios('fijos', ids, { hasta: h });
        S.fijos.forEach(f => { if (ids.includes(f.id)) f.hasta = h; }); S.seleccionFijos.clear();
        cerrarHoja(); toast('Gastos fijos cancelados'); render();
      } catch (e) { toast(e.message); }
    };
  });
}

// ===================== Formulario tarjeta =====================
function formTarjeta(id) {
  const t = id ? S.tarjetas.find(x => x.id === id) : null;
  const F = t ? { ...t } : { nombre: '', banco: '', dia_cierre: 15, dia_pago: 5, meses_pago: 1, color: COLORES[S.tarjetas.length % COLORES.length], activa: true };
  const bancos = [...new Set(S.tarjetas.map(x => x.banco))];
  const enUso = t && (S.compras.some(c => c.tarjeta_id === t.id) || S.fijos.some(c => c.tarjeta_id === t.id));
  const html = `
  <div class="field"><label>Nombre de la tarjeta</label><input class="input" id="t-nom" placeholder="Ej. SAGA FALABELLA (JHONATAN)" value="${esc(F.nombre)}"></div>
  <div class="field"><label>Banco donde se paga</label><input class="input" id="t-banco" list="dl-b" placeholder="Ej. SAGA FALABELLA" value="${esc(F.banco)}"><datalist id="dl-b">${bancos.map(b => `<option value="${esc(b)}">`).join('')}</datalist></div>
  <div class="two">
    <div class="field"><label>Día de cierre</label><input class="input num" id="t-cierre" type="number" inputmode="numeric" min="1" max="31" value="${F.dia_cierre}"></div>
    <div class="field"><label>Día de pago</label><input class="input num" id="t-pago" type="number" inputmode="numeric" min="1" max="31" value="${F.dia_pago}"></div>
  </div>
  <div class="field"><label>Línea de crédito (opcional)</label><div class="money sm"><span>S/</span><input class="input num" id="t-linea" type="number" inputmode="decimal" step="0.01" placeholder="Ej. 5000" value="${Number(F.linea) > 0 ? F.linea : ''}"></div></div>
  <div class="field"><span class="lbl">El pago cae…</span><div class="seg" id="t-mp">
    ${['Mismo mes del cierre', 'Mes siguiente', '2 meses después'].map((x, i) => `<button type="button" data-v="${i}" class="${F.meses_pago == i ? 'on' : ''}">${x}</button>`).join('')}</div></div>
  <div class="preview"><div class="why" id="t-prev"></div></div>
  <div class="field"><span class="lbl">Color</span><div class="colors" id="t-col">${COLORES.map(c => `<button type="button" data-c="${c}" class="${c === F.color ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div></div>
  <div class="switch"><b style="font-size:14px">Tarjeta activa</b><button type="button" class="toggle ${F.activa ? 'on' : ''}" id="t-act"></button></div>
  <div class="err" id="t-err"></div>
  <button class="btn" id="t-save">Guardar tarjeta</button>
  ${t ? `<button class="btn danger" id="t-del" style="margin-top:10px">${enUso ? 'No se puede eliminar (tiene gastos) · desactívala' : 'Eliminar tarjeta'}</button>` : ''}
  <p class="tiny" style="line-height:1.5">Los cambios de ciclo se aplican a los gastos nuevos, a los fijos y a los que vuelvas a guardar.</p>`;
  abrirHoja(t ? 'Editar tarjeta' : 'Nueva tarjeta', html, (sh) => {
    const leer = () => { F.nombre = $('#t-nom', sh).value.trim().toUpperCase(); F.banco = $('#t-banco', sh).value.trim().toUpperCase(); F.dia_cierre = parseInt($('#t-cierre', sh).value) || 1; F.dia_pago = parseInt($('#t-pago', sh).value) || 1; };
    const prev = () => {
      leer(); const d = Math.min(31, Math.max(1, F.dia_cierre)); const hoy = L.hoyISO();
      const ej = L.calcularCiclo(hoy, { ...F, dia_cierre: d, dia_pago: Math.min(31, Math.max(1, F.dia_pago)) });
      $('#t-prev', sh).innerHTML = `${textoCiclo({ ...F, dia_cierre: d })}.<br>Ejemplo: una compra de hoy (${L.fechaCorta(hoy).slice(0, 5)}) se pagaría el <b>${L.fechaHumana(ej.primerPago)}</b>.`;
    };
    sh.querySelectorAll('input').forEach(i => i.addEventListener('input', prev));
    $('#t-mp', sh).onclick = (e) => { const b = e.target.closest('[data-v]'); if (!b) return; F.meses_pago = +b.dataset.v; sh.querySelectorAll('#t-mp button').forEach(x => x.classList.toggle('on', x === b)); prev(); };
    $('#t-col', sh).onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; F.color = b.dataset.c; sh.querySelectorAll('#t-col button').forEach(x => x.classList.toggle('on', x === b)); };
    $('#t-act', sh).onclick = (e) => { F.activa = !F.activa; e.currentTarget.classList.toggle('on', F.activa); };
    $('#t-save', sh).onclick = async () => {
      leer(); const err = $('#t-err', sh);
      if (!F.nombre || !F.banco) { err.textContent = 'Completa nombre y banco'; return; }
      if (F.dia_cierre < 1 || F.dia_cierre > 31 || F.dia_pago < 1 || F.dia_pago > 31) { err.textContent = 'Los días deben estar entre 1 y 31'; return; }
      const datos = { nombre: F.nombre, banco: F.banco, dia_cierre: F.dia_cierre, dia_pago: F.dia_pago, meses_pago: F.meses_pago, color: F.color, activa: F.activa, linea: r2($('#t-linea', sh).value) || null };
      try {
        if (t) { await db.actualizar('tarjetas', t.id, datos); Object.assign(t, datos); }
        else { const n = { id: uid(), orden: S.tarjetas.length + 1, ...datos }; await db.insertar('tarjetas', n); S.tarjetas.push(n); }
        cerrarHoja(); toast('Tarjeta guardada'); render();
      } catch (e) { err.textContent = e.message; }
    };
    if (t) $('#t-del', sh).onclick = async () => {
      if (enUso) { toast('Tiene gastos registrados: desactívala en su lugar'); return; }
      if (!confirm('¿Eliminar esta tarjeta?')) return;
      try { await db.borrar('tarjetas', t.id); S.tarjetas = S.tarjetas.filter(x => x.id !== t.id); cerrarHoja(); render(); } catch (e) { toast(e.message); }
    };
    prev();
  });
}

// ===================== Formulario persona =====================
function formPersona(id) {
  const p = id ? S.personas.find(x => x.id === id) : null;
  let activa = p ? p.activa : true;
  const enUso = p && (S.compras.some(c => c.persona_id === p.id) || S.fijos.some(c => c.persona_id === p.id));
  abrirHoja(p ? 'Editar persona' : 'Nueva persona', `
    <div class="field"><label>Nombre</label><input class="input" id="p-nom" value="${esc(p?.nombre || '')}" placeholder="Ej. ANGIE MORZAN"></div>
    <div class="field"><label>WhatsApp (opcional)</label><input class="input" id="p-tel" type="tel" inputmode="tel" value="${esc(p?.telefono || '')}" placeholder="Ej. 987654321"><span class="tiny">Para abrir su chat directo con el mensaje listo.</span></div>
    <div class="switch"><b style="font-size:14px">Aparece en el formulario</b><button type="button" class="toggle ${activa ? 'on' : ''}" id="p-act"></button></div>
    <div class="err" id="p-err"></div>
    <button class="btn" id="p-save">Guardar</button>
    ${p ? `<button class="btn danger" id="p-del" style="margin-top:10px">${enUso ? 'Tiene gastos · desactívala' : 'Eliminar persona'}</button>` : ''}`, (sh) => {
    $('#p-act', sh).onclick = (e) => { activa = !activa; e.currentTarget.classList.toggle('on', activa); };
    $('#p-save', sh).onclick = async () => {
      const nombre = $('#p-nom', sh).value.trim().toUpperCase(); if (!nombre) { $('#p-err', sh).textContent = 'Escribe un nombre'; return; }
      const telefono = $('#p-tel', sh).value.trim() || null;
      try {
        if (p) { await db.actualizar('personas', p.id, { nombre, activa, telefono }); Object.assign(p, { nombre, activa, telefono }); }
        else { const n = { id: uid(), nombre, activa, telefono, orden: S.personas.length }; await db.insertar('personas', n); S.personas.push(n); }
        cerrarHoja(); render();
      } catch (e) { $('#p-err', sh).textContent = e.message; }
    };
    if (p) $('#p-del', sh).onclick = async () => {
      if (enUso) { toast('Tiene gastos registrados: desactívala'); return; }
      if (!confirm('¿Eliminar a ' + p.nombre + '?')) return;
      try { await db.borrar('personas', p.id); S.personas = S.personas.filter(x => x.id !== p.id); cerrarHoja(); render(); } catch (e) { toast(e.message); }
    };
  });
}

// ===================== Formulario categoría =====================
function formCategoria(id) {
  const c = id ? S.categorias.find(x => x.id === id) : null;
  const F = c ? { ...c } : { nombre: '', emoji: '📦', color: COLORES[S.categorias.length % COLORES.length] };
  const enUso = c && (S.compras.some(x => x.categoria_id === c.id) || S.fijos.some(x => x.categoria_id === c.id));
  const EMOJIS = ['🍔', '🛒', '🚗', '🏠', '📱', '🎬', '🩺', '🐶', '🎓', '❤️', '👕', '🎮', '🛍️', '🏦', '💸', '📦', '✈️', '🎁', '⚽', '💄', '🧾', '👶', '🍺', '💡'];
  abrirHoja(c ? 'Editar categoría' : 'Nueva categoría', `
    <div class="field"><label>Nombre</label><input class="input" id="k-nom" value="${esc(F.nombre)}" placeholder="Ej. Viajes"></div>
    <div class="field"><label>Tope mensual (opcional)</label><div class="money sm"><span>S/</span><input class="input num" id="k-tope" type="number" inputmode="decimal" step="0.01" placeholder="Sin tope" value="${Number(F.tope) > 0 ? F.tope : ''}"></div><span class="tiny">Te aviso cuando tu parte en esta categoría llegue al 80% y si te pasas.</span></div>
    <div class="field"><span class="lbl">Ícono</span><div class="emojis" id="k-emo">${EMOJIS.map(e => `<button type="button" class="${e === F.emoji ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}</div></div>
    <div class="err" id="k-err"></div>
    <button class="btn" id="k-save">Guardar</button>
    ${c ? `<button class="btn danger" id="k-del" style="margin-top:10px">Eliminar categoría${enUso ? ' (sus gastos quedan sin categoría)' : ''}</button>` : ''}`, (sh) => {
    $('#k-emo', sh).onclick = (e) => { const b = e.target.closest('[data-e]'); if (!b) return; F.emoji = b.dataset.e; sh.querySelectorAll('#k-emo button').forEach(x => x.classList.toggle('on', x === b)); };
    $('#k-save', sh).onclick = async () => {
      const nombre = $('#k-nom', sh).value.trim(); if (!nombre) { $('#k-err', sh).textContent = 'Escribe un nombre'; return; }
      try {
        const tope = r2($('#k-tope', sh).value) || null;
        if (c) { await db.actualizar('categorias', c.id, { nombre, emoji: F.emoji, tope }); Object.assign(c, { nombre, emoji: F.emoji, tope }); }
        else { const n = { id: uid(), clave: null, nombre, emoji: F.emoji, color: F.color, orden: S.categorias.length, tope }; await db.insertar('categorias', n); S.categorias.push(n); }
        cerrarHoja(); render();
      } catch (e) { $('#k-err', sh).textContent = e.message; }
    };
    if (c) $('#k-del', sh).onclick = async () => {
      if (!confirm('¿Eliminar la categoría ' + c.nombre + '?')) return;
      try {
        await db.borrar('categorias', c.id); S.categorias = S.categorias.filter(x => x.id !== c.id);
        S.compras.forEach(x => { if (x.categoria_id === c.id) x.categoria_id = null; }); S.fijos.forEach(x => { if (x.categoria_id === c.id) x.categoria_id = null; });
        if (modoDemo) { const ids = S.compras.filter(x => !x.categoria_id).map(x => x.id); await db.actualizarVarios('compras', ids, { categoria_id: null }); }
        cerrarHoja(); render();
      } catch (e) { toast(e.message); }
    };
  });
}

// ===================== Ajustes / estado de cuenta =====================
async function guardarAjustes(cambios, silencioso = false) {
  S.ajustes = { ...S.ajustes, ...cambios };
  const fila = { datos: S.ajustes, updated_at: new Date().toISOString() };
  if (!modoDemo) fila.user_id = S.sesion.user.id;
  try { await db.upsert('ajustes', fila, 'user_id'); if (!silencioso) { toast('Guardado'); render(); } } catch (e) { toast('Error: ' + e.message); }
}

async function guardarEstado(banco, cambios, per = S.mes) {
  const actual = estadoDe(banco, per);
  const fila = { banco, periodo: per, monto_banco: actual?.monto_banco ?? null, pagado: actual?.pagado ?? false, ...cambios };
  if (!modoDemo) fila.user_id = S.sesion.user.id;
  try {
    await db.upsert('estados_cuenta', fila, 'user_id,banco,periodo');
    if (actual) Object.assign(actual, fila); else S.estados.push({ id: uid(), ...fila });
    render();
  } catch (e) { toast('Error: ' + e.message); }
}

// ===================== Notificaciones (Web Push) =====================
function b64aUint8(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
async function activarNotificaciones() {
  try {
    if (!VAPID_PUBLIC_KEY) { toast('Falta la clave VAPID en config.js (ver guía)'); return; }
    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') { toast('No se dio permiso de notificaciones'); render(); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aUint8(VAPID_PUBLIC_KEY) });
    const json = sub.toJSON();
    const fila = { endpoint: json.endpoint, sub: json };
    if (!modoDemo) fila.user_id = S.sesion.user.id;
    await db.upsert('push_subs', fila, 'endpoint');
    if (!S.ajustes.dias_aviso) await guardarAjustes({ dias_aviso: DIAS_AVISO_DEF });
    toast('Notificaciones activadas 🔔'); render();
  } catch (e) { toast('No se pudo activar: ' + e.message); }
}
async function probarNotificacion() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const g = proximosPagos(60)[0];
    await reg.showNotification('Control de Deudas · prueba 🔔', {
      body: g ? `${g.banco}: ${soles(g.monto)} el ${L.diaSemana(g.fecha)} ${L.fechaCorta(g.fecha).slice(0, 5)} (en ${g.dias} días)` : 'Así te llegarán los recordatorios de pago.',
      icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'prueba',
    });
  } catch (e) { toast('Error: ' + e.message); }
}

// ===================== Importar / exportar =====================
async function importar(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { toast('El archivo no es válido'); return; }
  const regs = data.registros || [];
  if (!regs.length) { toast('El archivo no tiene registros'); return; }
  if (S.compras.some(c => c.importado) && !confirm('Ya importaste un historial antes. ¿Importar de nuevo? (se duplicarían los registros)')) return;
  if (!confirm(`Se importarán ${regs.length} registros. ¿Continuar?`)) return;
  toast('Importando…');
  try {
    const norm = (s) => s.trim().toUpperCase();
    const tmap = Object.fromEntries(S.tarjetas.map(t => [norm(t.nombre), t.id]));
    const pmap = Object.fromEntries(S.personas.map(p => [norm(p.nombre), p.id]));
    const cmap = Object.fromEntries(S.categorias.filter(c => c.clave).map(c => [c.clave, c.id]));
    const nuevasT = [], nuevasP = [];
    for (const t of data.tarjetas || []) if (!tmap[norm(t.nombre)]) { const n = { id: uid(), activa: true, orden: S.tarjetas.length + nuevasT.length + 1, ...t, nombre: norm(t.nombre) }; nuevasT.push(n); tmap[n.nombre] = n.id; }
    for (const r of regs) {
      if (!tmap[norm(r.tarjeta)]) { const n = { id: uid(), nombre: norm(r.tarjeta), banco: norm(r.tarjeta), dia_cierre: 15, dia_pago: 5, meses_pago: 1, color: '#495057', activa: true, orden: 99 }; nuevasT.push(n); tmap[n.nombre] = n.id; }
      if (!pmap[norm(r.persona)]) { const n = { id: uid(), nombre: norm(r.persona), activa: true, orden: S.personas.length + nuevasP.length }; nuevasP.push(n); pmap[n.nombre] = n.id; }
    }
    if (nuevasT.length) { await db.insertar('tarjetas', nuevasT); S.tarjetas.push(...nuevasT); }
    if (nuevasP.length) { await db.insertar('personas', nuevasP); S.personas.push(...nuevasP); }
    const compras = [], cuotas = [];
    for (const r of regs) {
      const id = uid();
      compras.push({ id, persona_id: pmap[norm(r.persona)], tarjeta_id: tmap[norm(r.tarjeta)], categoria_id: cmap[sugerirClave(r.descripcion)] || null, descripcion: r.descripcion, monto_total: r2(r.monto), num_cuotas: 1,
        fecha_compra: r.fecha_compra, primera_fecha_pago: r.fecha_pago, pago_manual: true, importado: true,
        cuota_ref: r.cuota_total > 1 ? `${r.cuota_numero}/${r.cuota_total}` : null, created_at: r.creado ? new Date(r.creado).toISOString() : new Date().toISOString(), updated_at: new Date().toISOString() });
      cuotas.push({ id: uid(), compra_id: id, numero: r.cuota_numero || 1, total: r.cuota_total || 1, monto: r2(r.monto), fecha_pago: r.fecha_pago });
    }
    await db.insertar('compras', compras); S.compras.push(...compras);
    await db.insertar('cuotas', cuotas); S.cuotas.push(...cuotas);
    S.mes = null; S.cargos = calcularCargos(); S.mes = mesPorDefecto();
    toast(`Listo: ${compras.length} registros importados`); render();
  } catch (e) { toast('Error importando: ' + e.message); }
}

async function exportar() {
  const filas = S.cargos.map(c => ({
    'FECHA DE COMPRA/COBRO': c.fecha_cargo, 'PERSONA QUE USA LA TARJETA': c.persona.nombre, 'QUE TARJETA USO?': c.tarjeta.nombre,
    'BANCO DONDE SE PAGA': c.tarjeta.banco, 'CATEGORIA': c.categoria.nombre, 'DESCRIPCION': c.descripcion, 'TIPO': c.tipo === 'fijo' ? 'FIJO MENSUAL' : 'COMPRA',
    'MONTO CUOTA': c.monto, 'CUOTA': `${c.numero}/${c.total}`, 'FECHA DE PAGO': c.fecha_pago, 'MES DE PAGO': L.periodo(c.fecha_pago), 'MES DE SUELDO': mesSueldo(c.fecha_pago),
  })).sort((a, b) => a['FECHA DE PAGO'].localeCompare(b['FECHA DE PAGO']));
  const nombre = `mis-deudas-${L.hoyISO()}`;
  try {
    const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const ws = XLSX.utils.json_to_sheet(filas); ws['!cols'] = Object.keys(filas[0] || {}).map(() => ({ wch: 20 }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Cuotas');
    XLSX.writeFile(wb, nombre + '.xlsx');
  } catch {
    const cols = Object.keys(filas[0] || {});
    const csv = '﻿' + [cols.join(';'), ...filas.map(f => cols.map(c => `"${String(f[c] ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = nombre + '.csv'; a.click();
  }
}

// ===================== Eventos globales =====================
const acciones = {
  tab: (el) => { cerrarMenu(); if (el.dataset.v === 'creditos') S.creditoSel = null; S.tab = el.dataset.v; render(); window.scrollTo(0, 0); },
  nueva: () => formCompra(null),
  editar: (el) => formCompra(el.dataset.v),
  fijo: (el) => formFijo(el.dataset.v || null),
  mes: (el) => { S.mes = L.sumarPeriodo(S.mes, +el.dataset.v); render(); },
  irmes: (el) => { S.mes = el.dataset.v; render(); },
  irmes2: (el) => { S.mes = el.dataset.v; render(); },
  quien: (el) => { S.vistaQuien = el.dataset.v; render(); },
  abrir: (el) => { const k = el.dataset.v; S.abiertos.has(k) ? S.abiertos.delete(k) : S.abiertos.add(k); render(); },
  copiarmsg: (el) => { const p = personaDe(el.dataset.v); copiar(mensajePersona(p, cargosDelMes(S.mes).filter(c => c.persona.id === p.id))); },
  vgastos: (el) => { S.vistaGastos = el.dataset.v; render(); },
  filtrosincat: () => { S.filtro.categoria = '__sin'; render(); },
  selfijo: (el) => { const k = el.dataset.v; S.seleccionFijos.has(k) ? S.seleccionFijos.delete(k) : S.seleccionFijos.add(k); render(); },
  cancelarfijos: () => cancelarFijosSeleccionados(),
  pagado: (el) => { const per = el.dataset.per || S.mes; const e = estadoDe(el.dataset.v, per); guardarEstado(el.dataset.v, { pagado: !e?.pagado }, per); },
  tarjeta: (el) => formTarjeta(el.dataset.v || null),
  persona: (el) => formPersona(el.dataset.v || null),
  categoria: (el) => formCategoria(el.dataset.v || null),
  autocat: async () => { await autoCategorizar(); render(); },
  quitardia: (el) => { const d = diasAviso().filter(x => x !== +el.dataset.v); guardarAjustes({ dias_aviso: d.length ? d : [0] }); },
  agregardia: () => { const v = prompt('¿Cuántos días antes del pago quieres el aviso? (0 = el mismo día)'); const n = parseInt(v); if (isNaN(n) || n < 0 || n > 60) return; guardarAjustes({ dias_aviso: [...new Set([...diasAviso(), n])] }); },
  activarnoti: () => activarNotificaciones(),
  probarnoti: () => probarNotificacion(),
  validar: (el) => alternarValidado(el.dataset.v),
  validartodos: (el) => validarTodos(el.dataset.v),
  limpiarfiltros: () => { S.filtro = { q: '', persona: '', tarjeta: '', categoria: '', mesPago: '', mesCompra: '', banco: '' }; render(); },
  ingreso: (el) => formIngreso(el.dataset.v || null, el.dataset.per),
  cobro: (el) => formCobro(el.dataset.v, Number(el.dataset.total)),
  simular: () => formSimular(),
  envios: () => abrirEnvios(false),
  incluir: (el) => alternarIncluido(el.dataset.v),
  reparar: () => abrirReparacion(),
  credito: (el) => formCredito(el.dataset.v || null),
  vercredito: (el) => { S.creditoSel = el.dataset.v || null; S.tab = 'creditos'; render(); window.scrollTo(0, 0); },
  pagocredito: (el) => formPagoCredito(el.dataset.v, null, el.dataset.n ? +el.dataset.n : null),
  verpago: (el) => verPago(el.dataset.v),
  editpago: (el) => { const p = S.pagosCredito.find(x => x.id === el.dataset.v); cerrarHoja(); setTimeout(() => formPagoCredito(p.credito_id, p.id), 280); },
  reportecredito: (el) => reporteCredito(el.dataset.v),
  prestamo: (el) => formPrestamo(el.dataset.v || null),
  devolucion: (el) => formDevolucion(el.dataset.v),
  irprestamos: () => { S.tab = 'prestamos'; render(); window.scrollTo(0, 0); },
  menu: () => abrirMenu(),
  donut: (el) => { S.donut = el.dataset.v; render(); },
  tema: (el) => { aplicarTema(el.dataset.v); render(); },
  cuentanueva: () => formCuenta(),
  cuentaslistar: () => listarCuentas(),
  cuentaborrar: async (el) => { if (!confirm(`¿Eliminar la cuenta ${el.dataset.n}? Se borran todos sus datos.`)) return; try { await db.invocar('crear-cuenta', { accion: 'eliminar', id: el.dataset.v }); toast('Cuenta eliminada'); listarCuentas(); } catch (e) { toast(e.message); } },
  cerrar: () => cerrarHoja(),
  exportar: () => exportar(),
  recargar: async () => { toast('Actualizando…'); await cargarTodo(); toast('Datos actualizados'); },
  salir: async () => { if (!confirm('¿Cerrar sesión en este equipo?')) return; await db.salir(); location.reload(); },
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = acciones[el.dataset.act]; if (fn) { e.preventDefault(); fn(el); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'imp' && e.target.files[0]) importar(e.target.files[0]); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { cerrarMenu(); cerrarHoja(); } });
document.addEventListener('visibilitychange', () => {
  // Solo recarga si pasaron más de 3 minutos: ahorra datos (egress) del plan gratis de Supabase
  if (document.visibilityState === 'visible' && S.sesion && !modoDemo && !$('#sheet-root').innerHTML && Date.now() - (S.ultimaCarga || 0) > 180000) cargarTodo();
});

let _rz; window.addEventListener('resize', () => { clearTimeout(_rz); _rz = setTimeout(() => { if (S.tab === 'analisis' && !$('#sheet-root').innerHTML) render(); }, 250); });

window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (temaActual() === 'auto') aplicarTema('auto'); });

iniciar();
