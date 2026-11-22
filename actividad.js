/* Actividad de usuarios: registro de conexiones y panel para el administrador.
 * Se carga después de app.js y equipos.js y usa su estado y utilidades. */
'use strict';

const ACCIONES = {
  inicio_sesion: ['🔑', 'Inicio de sesión'], apertura: ['📱', 'Abre la app'], cierre_sesion: ['🚪', 'Cierra sesión'],
  reporte_excel: ['⬇', 'Descarga el reporte Excel'], importar_bom: ['📥', 'Importa el BOM'],
  vale: ['📦', 'Vale de entrega'], devolucion: ['↩', 'Vale de devolución'],
  entrega_equipo: ['🚜', 'Entrega de equipo'], incidencia: ['⚠', 'Incidencia de equipo'],
};
const INACTIVO_DIAS = 7;
const nLineas = (n) => (n === 1 ? '1 línea' : `${n} líneas`);

// "Android 14 · Chrome · app" — para saber desde dónde entra cada uno
function dispositivo() {
  const ua = navigator.userAgent;
  const so = /iPhone|iPad|iPod/.test(ua) ? `iPhone/iPad iOS ${(ua.match(/OS (\d+)/) || [])[1] || ''}`.trim()
    : /Android/.test(ua) ? `Android ${(ua.match(/Android (\d+)/) || [])[1] || ''}`.trim()
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Otro';
  const nav = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung' : /CriOS|Chrome\//.test(ua) ? 'Chrome'
    : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return [so, nav, app ? 'app instalada' : 'navegador'].filter(Boolean).join(' · ');
}

/* ------------------------------------------------------------------ */
/* Backends                                                            */
/* ------------------------------------------------------------------ */
function actividadSupabase(sb) {
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  return {
    async registrarActividad(accion, detalle = null) {
      ok(await sb.rpc('registrar_actividad', { p_accion: accion, p_detalle: detalle, p_version: VERSION, p_dispositivo: dispositivo() }));
    },
    async resumenUsuarios() { return ok(await sb.rpc('resumen_usuarios')); },
    async actividadUsuario(email) { return ok(await sb.rpc('actividad_usuario', { p_email: email })); },
  };
}

function actividadDemo() {
  const KEY = 'ent_demo_db', KEY_EQ = 'ent_demo_eq';
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const email = 'demo@local';
  const subName2 = (id) => (get(KEY).subs || []).find((s) => s.id === id)?.nombre || '';
  return {
    async registrarActividad(accion, detalle = null) {
      if (LS.get('demo_offline', false)) throw new TypeError('Failed to fetch');
      const db = get(KEY);
      db.actividad = [...(db.actividad || []), { creado: new Date().toISOString(), email, accion, detalle, version: VERSION, dispositivo: dispositivo() }].slice(-500);
      try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* sin espacio */ }
    },
    async resumenUsuarios() {
      if (LS.get('demo_rol', 'admin') !== 'admin') throw new Error('Solo un administrador puede ver la actividad');
      const db = get(KEY), eq = get(KEY_EQ);
      const act = db.actividad || [], vales = db.vales || [], ents = db.ents || [];
      const hace30 = Date.now() - 30 * 86400000;
      const con = act.filter((a) => ['inicio_sesion', 'apertura'].includes(a.accion) && new Date(a.creado) > hace30);
      const fotos = [...(eq.prestamos || []).flatMap((p) => [...(p.fotos_entrega || []), ...(p.fotos_devolucion || [])]),
        ...(eq.incidencias || []).flatMap((i) => [...(i.fotos || []), ...(i.fotos_resolucion || [])])];
      const ult = act[act.length - 1];
      // Como en el servidor: lo más reciente entre conexiones y datos introducidos
      const fechas = [...act, ...vales, ...(eq.prestamos || []), ...(eq.incidencias || [])].map((x) => x.creado).filter(Boolean).sort();
      return [{
        email, nombre: LS.get('nombre', ''), rol: LS.get('demo_rol', 'admin'), subcontrata_id: null,
        ultimo_login: act.filter((a) => a.accion === 'inicio_sesion').pop()?.creado || null,
        ultima_actividad: fechas[fechas.length - 1] || null, ultimo_dispositivo: ult?.dispositivo || null, ultima_version: ult?.version || null,
        conexiones_30d: con.length, dias_activos_30d: new Set(act.filter((a) => new Date(a.creado) > hace30).map((a) => a.creado.slice(0, 10))).size,
        vales: vales.filter((v) => v.clase === 'entrega').length, lineas: ents.length, devoluciones: vales.filter((v) => v.clase === 'devolucion').length,
        excesos: ents.filter((e) => e.requiere_aprobacion).length,
        anulaciones: vales.filter((v) => v.anulado).length + ents.filter((e) => e.anulada && !vales.find((v) => v.id === e.vale_id)?.anulado).length,
        entregas_equipos: (eq.prestamos || []).length, incidencias: (eq.incidencias || []).length, fotos: fotos.length,
      }];
    },
    async actividadUsuario() {
      const db = get(KEY), eq = get(KEY_EQ);
      const eqName = (id) => (eq.equipos || []).find((e) => e.id === id)?.nombre || '';
      const out = [
        ...(db.actividad || []).map((a) => ({ creado: a.creado, tipo: a.accion, texto: a.detalle || '', dispositivo: a.dispositivo })),
        ...(db.vales || []).map((v) => ({ creado: v.creado, tipo: v.clase === 'devolucion' ? 'devolucion' : 'vale', dispositivo: null,
          texto: `${valeNum(v)} · ${subName2(v.subcontrata_id)} · ${nLineas((db.ents || []).filter((e) => e.vale_id === v.id).length)}${v.anulado ? ' (anulado)' : ''}` })),
        ...(eq.prestamos || []).map((p) => ({ creado: p.creado, tipo: 'entrega_equipo', dispositivo: null, texto: `${eqName(p.equipo_id)} → ${subName2(p.subcontrata_id) || 'obra'}` })),
        ...(eq.incidencias || []).map((i) => ({ creado: i.creado, tipo: 'incidencia', dispositivo: null, texto: `${eqName(i.equipo_id)}: ${String(i.descripcion).slice(0, 80)}` })),
      ];
      return out.sort((a, b) => b.creado.localeCompare(a.creado)).slice(0, 300);
    },
  };
}
Object.assign(API, DEMO ? actividadDemo() : actividadSupabase(API._sb));

/* ------------------------------------------------------------------ */
/* Registro: nunca bloquea la app (sin cobertura o sin la tabla, se ignora) */
/* ------------------------------------------------------------------ */
function registrar(accion, detalle) {
  API.registrarActividad(accion, detalle).catch(() => {});
}
// "App abierta": cada vez que se arranca la app, y cada vez que se vuelve a ella tras
// estar al menos VUELTA_MIN minutos en segundo plano (cambiar un momento a WhatsApp no cuenta)
const VUELTA_MIN = 5;
let aperturaHecha = false;   // el arranque se registra una vez por carga (o lo sustituye el inicio de sesión)
let ocultaDesde = null;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ocultaDesde = Date.now(); });

function registrarArranque() {
  if (aperturaHecha) return;
  aperturaHecha = true;
  registrar('apertura');
}
function registrarVuelta() {
  const fuera = ocultaDesde ? Date.now() - ocultaDesde : 0;
  ocultaDesde = null;
  if (fuera >= VUELTA_MIN * 60000) registrar('apertura');
}

/* ------------------------------------------------------------------ */
/* Panel de actividad (hoja inferior)                                  */
/* ------------------------------------------------------------------ */
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'nunca');

async function abrirActividad(email = null) {
  openSheet({ kind: 'actividad', email, datos: null, hist: null });
  try {
    if (email) sheet.hist = await API.actividadUsuario(email);
    else sheet.datos = await API.resumenUsuarios();
  } catch (e) {
    sheet.error = isNetErr(e) ? 'Sin conexión: la actividad necesita cobertura.'
      : /resumen_usuarios|actividad_usuario|function/i.test(e.message) ? 'Falta actualizar la base de datos: vuelve a ejecutar schema.sql en Supabase.' : e.message;
  }
  if (sheet?.kind === 'actividad') renderSheet();
}

function renderActividadSheet() {
  const sh = $('#sheet');
  if (sheet.email) renderHistorial(sh); else renderResumenActividad(sh);
  $('h3', sh).classList.add('eq-title');
}

function renderResumenActividad(sh) {
  const us = sheet.datos;
  sh.innerHTML = sheetHead('Actividad de usuarios', 'Conexiones, datos introducidos y últimos accesos') + (
    sheet.error ? `<div class="alert bad">${esc(sheet.error)}</div>`
    : !us ? '<div class="spin">Cargando…</div>'
    : `<div class="list">${us.map((u) => {
      const ult = u.ultima_actividad || u.ultimo_login;
      const dias = ult ? (Date.now() - new Date(ult)) / 86400000 : Infinity;
      const viejo = u.ultima_version && u.ultima_version !== VERSION;
      const n = (v) => fmt(Number(v) || 0);
      return `<button class="item" data-actuser="${esc(u.email)}">
        <div class="row"><b class="grow">${esc(u.nombre || u.email)}</b><span class="pill p">${esc(ROLES[u.rol] || u.rol)}</span></div>
        <div class="desc">${esc(u.email)}${u.rol === 'subcontrata' && u.subcontrata_id ? ' · ' + esc(subName(u.subcontrata_id)) : ''}</div>
        <div class="meta">
          <span>Último acceso: <b>${fechaHora(ult)}</b></span>
          ${dias > INACTIVO_DIAS ? `<span class="pill w">${ult ? 'Inactivo' : 'Nunca ha entrado'}</span>` : ''}
          ${viejo ? `<span class="pill x">App v${esc(u.ultima_version)} sin actualizar</span>` : ''}
        </div>
        ${u.ultimo_dispositivo ? `<div class="desc">${esc(u.ultimo_dispositivo)}${u.ultima_version ? ' · v' + esc(u.ultima_version) : ''}</div>` : ''}
        <div class="act-grid">
          <div><b>${n(u.conexiones_30d)}</b><span>conexiones 30 d</span></div>
          <div><b>${n(u.dias_activos_30d)}</b><span>días activos 30 d</span></div>
          <div><b>${n(u.vales)}</b><span>vales (${n(u.lineas)} líneas)</span></div>
          <div><b>${n(u.devoluciones)}</b><span>devoluciones</span></div>
          <div><b>${n(u.entregas_equipos)}</b><span>entregas equipos</span></div>
          <div><b>${n(u.incidencias)}</b><span>incidencias</span></div>
          <div><b>${n(u.fotos)}</b><span>fotos</span></div>
          <div><b style="color:${Number(u.excesos) ? 'var(--warn)' : 'inherit'}">${n(u.excesos)}</b><span>excesos</span></div>
          <div><b>${n(u.anulaciones)}</b><span>anulaciones</span></div>
        </div>
      </button>`;
    }).join('')}</div>
    <p class="muted small">Conexiones: cada inicio de sesión y cada vez que se abre la app (también al volver a ella tras ${VUELTA_MIN} minutos o más en otra app).
      Último acceso: lo más reciente entre conexiones, datos introducidos y uso de la sesión.
      “Inactivo”: más de ${INACTIVO_DIAS} días sin entrar. Toca un usuario para ver su historial.</p>`);
}

function renderHistorial(sh) {
  const h = sheet.hist;
  sh.innerHTML = sheetHead('Historial', sheet.email) + `
    <button class="btn ghost sm" data-actvolver style="margin-top:8px">‹ Todos los usuarios</button>
    ${sheet.error ? `<div class="alert bad">${esc(sheet.error)}</div>`
      : !h ? '<div class="spin">Cargando…</div>'
      : !h.length ? '<div class="empty">Sin actividad registrada.</div>'
      : `<div class="list">${h.map((a) => {
        const [ico, txt] = ACCIONES[a.tipo] || ['•', a.tipo];
        return `<div class="mov act-row">
          <div class="top-line"><span>${esc(fechaHora(a.creado))}</span><span>${ico}</span></div>
          <div><b>${esc(txt)}</b>${a.texto ? ` · ${esc(a.texto)}` : ''}</div>
          ${a.dispositivo ? `<div class="muted small">${esc(a.dispositivo)}</div>` : ''}
        </div>`;
      }).join('')}</div>
      ${h.length >= 300 ? '<p class="muted small">Se muestran los 300 últimos movimientos.</p>' : ''}`}`;
}

document.addEventListener('click', (ev) => {
  const t = ev.target;
  if (t.closest('[data-actividad]')) return abrirActividad();
  if (sheet?.kind !== 'actividad') return;
  const u = t.closest('[data-actuser]'); if (u) return abrirActividad(u.dataset.actuser);
  if (t.closest('[data-actvolver]')) return abrirActividad();
});

/* ------------------------------------------------------------------ */
/* Hoja de actividad en el reporte Excel (solo administrador)          */
/* ------------------------------------------------------------------ */
async function hojaActividad(wb) {
  if (!can.admin()) return;
  let us;
  try { us = await API.resumenUsuarios(); } catch { return; } // sin la función nueva el reporte sigue sin esta hoja
  const d = (v) => (v ? new Date(v) : '');
  const rows = [['Usuario', 'Correo', 'Rol', 'Subcontrata', 'Último acceso', 'Último inicio de sesión', 'Dispositivo', 'Versión app',
    'Conexiones 30 d', 'Días activos 30 d', 'Vales', 'Líneas', 'Devoluciones', 'Excesos', 'Anulaciones', 'Entregas equipos', 'Incidencias', 'Fotos']];
  for (const u of us) {
    rows.push([u.nombre || '', u.email, ROLES[u.rol] || u.rol, u.subcontrata_id ? subName(u.subcontrata_id) : '', d(u.ultima_actividad), d(u.ultimo_login),
      u.ultimo_dispositivo || '', u.ultima_version || '', ...['conexiones_30d', 'dias_activos_30d', 'vales', 'lineas', 'devoluciones', 'excesos',
        'anulaciones', 'entregas_equipos', 'incidencias', 'fotos'].map((k) => Number(u[k]) || 0)]);
  }
  const ws = sheetFrom(rows, [20, 26, 13, 15, 16, 16, 30, 9, 10, 10, 7, 7, 10, 8, 10, 10, 10, 7]);
  fmtCols(ws, rows, [4, 5], 'dd/mm/yyyy hh:mm');
  XLSX.utils.book_append_sheet(wb, ws, 'Actividad usuarios');
}
