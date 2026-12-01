/* Consumibles con inventario (pintura zinc, sprays…): alta, entradas, ajustes de recuento y stock.
 * Se entregan con los vales normales; el stock = entradas y ajustes − entregado neto.
 * Se carga después de app.js y usa su estado y utilidades. */
'use strict';

const UNIDADES = ['bote', 'lata', 'ud', 'l', 'kg', 'caja'];
const puedeStock = () => can.registrar(); // administrador y almacén

/* --- Selector Equipos / Consumibles de la pestaña Inventario --- */
function invSeg() {
  return `<div class="seg inv-seg"><button class="${S.inv === 'equipos' ? 'on p' : ''}" data-inv="equipos">⚙ Equipos</button>
    <button class="${S.inv === 'consumibles' ? 'on p' : ''}" data-inv="consumibles">🎨 Consumibles</button></div>`;
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-inv]'); if (!b || b.dataset.inv === S.inv) return;
  S.inv = b.dataset.inv; LS.set('inv', S.inv);
  renderEquipos();
});

/* ------------------------------------------------------------------ */
/* Lista de consumibles                                                */
/* ------------------------------------------------------------------ */
function renderConsumibles() {
  view().innerHTML = `
    ${invSeg()}
    <div id="cons-cards" style="margin-top:12px"></div>
    ${puedeStock() ? '<button class="btn block" id="cons-nuevo" style="margin-top:10px">＋ Nuevo consumible</button>' : ''}
    <input id="cons-q" class="search" type="search" placeholder="Buscar consumible…" value="${esc(S.consQ)}">
    <div id="cons-list" class="list"></div>`;
  $('#cons-q').oninput = (e) => { S.consQ = e.target.value; renderConsumiblesList(); };
  if ($('#cons-nuevo')) $('#cons-nuevo').onclick = () => abrirConsumible(null, 'editar');
  renderConsumiblesList();
}

function renderConsumiblesList() {
  const box = $('#cons-list'), cards = $('#cons-cards'); if (!box) return;
  const todos = S.mats.filter((m) => m.consumible);
  const activos = todos.filter((m) => m.activo !== false);
  const st = activos.map((m) => stockDe(m.codigo));
  cards.innerHTML = `<div class="cards">
    <div class="card"><div class="big">${activos.length}</div><div class="lbl">Consumibles</div></div>
    <div class="card"><div class="big" style="color:${st.some((s) => s.estado === 'bajo') ? 'var(--warn)' : 'inherit'}">${st.filter((s) => s.estado === 'bajo').length}</div><div class="lbl">Con stock bajo</div></div>
    <div class="card"><div class="big" style="color:${st.some((s) => s.estado === 'sin') ? 'var(--bad)' : 'inherit'}">${st.filter((s) => s.estado === 'sin').length}</div><div class="lbl">Sin stock</div></div>
  </div>`;
  if (!todos.length) {
    box.innerHTML = `<div class="empty">Todavía no hay consumibles.${puedeStock() ? '<br>Pulsa <b>＋ Nuevo consumible</b> para dar de alta, por ejemplo, la pintura zinc.' : ''}</div>`;
    return;
  }
  const lista = S.consQ.trim() ? search(S.consQ, todos) : todos;
  const fx = fixedSub();
  box.innerHTML = lista.map((m) => {
    const s = stockDe(m.codigo), u = esc(m.unidad || '');
    const pct = s.entradas + s.ajustes > 0 ? Math.max(0, Math.min(100, (s.disp / (s.entradas + s.ajustes)) * 100)) : 0;
    const porSub = S.subs.filter((x) => !fx || x.id === fx)
      .map((x) => [x.nombre, round3((s.r.proyecto[x.id] || 0) + (s.r.spare[x.id] || 0))]).filter(([, n]) => n);
    return `<button class="item ${m.activo === false ? 'anul' : ''}" data-cons="${esc(m.codigo)}">
      <div class="row"><b class="grow">${esc(m.descripcion)}</b>${stockPill(s)}${m.activo === false ? '<span class="pill">Inactivo</span>' : ''}</div>
      <div class="desc mono">${esc(m.codigo)}</div>
      <div class="meta"><span>Stock: <b style="font-size:16px">${fmt(s.disp)}</b> ${u}</span>
        <span>Entradas ${fmt(s.entradas + s.ajustes)}</span><span>Entregado ${fmt(s.entregado)}</span>${s.min != null ? `<span>Mín. ${fmt(s.min)}</span>` : ''}</div>
      <div class="bar ${s.estado === 'sin' ? 'over' : ''}"><i style="width:${pct}%;background:${s.estado === 'bajo' ? 'var(--warn)' : ''}"></i></div>
      ${porSub.length ? `<div class="desc">${porSub.map(([n, q]) => `${esc(n)}: <b>${fmt(q)}</b>`).join(' · ')}</div>` : ''}
    </button>`;
  }).join('') || '<div class="empty">Ningún consumible coincide.</div>';
}

/* ------------------------------------------------------------------ */
/* Hoja de un consumible: ficha, alta/edición, entrada y ajuste        */
/* ------------------------------------------------------------------ */
async function abrirConsumible(codigo, modo = 'ver') {
  sheet = { kind: 'consumible', codigo, modo: 'ver', lineas: null };
  prepararCons(codigo ? modo : 'editar'); // sin código = alta nueva
  openSheet(sheet);
  if (codigo) {
    try { sheet.lineas = await API.lineasCodigo(codigo); } catch { sheet.lineas = []; }
    if (sheet?.kind === 'consumible' && sheet.modo === 'ver') renderSheet();
  }
}

function prepararCons(modo) {
  const m = S.matMap.get(sheet.codigo) || {};
  sheet.modo = modo; sheet.form = modo !== 'ver';
  sheet.f = {
    editar: () => ({ codigo: m.codigo || '', descripcion: m.descripcion || '', unidad: m.unidad || 'bote',
      stock_minimo: m.stock_minimo ?? '', stock_inicial: '', activo: m.activo !== false }),
    entrada: () => ({ fecha: today(), cantidad: '', proveedor: '', albaran: '', observaciones: '' }),
    ajuste: () => ({ fecha: today(), contado: '', observaciones: '' }),
    ver: () => null,
  }[modo]();
}

function renderConsumibleSheet() {
  const sh = $('#sheet');
  const m = S.matMap.get(sheet.codigo);
  if (sheet.codigo && !m) return closeSheet();
  const cuerpo = { ver: consVer, editar: consFormEditar, entrada: consFormEntrada, ajuste: consFormAjuste }[sheet.modo];
  sh.innerHTML = sheetHead(m ? m.descripcion : 'Nuevo consumible', m ? m.codigo : '') + cuerpo(m);
  $('h3', sh).classList.add('eq-title');
}

const cFld = (label, k, attrs = '') => `<div class="field"><label>${label}</label><input data-ck="${k}" value="${esc(sheet.f[k])}" ${attrs}></div>`;
const cVolver = () => '<button type="button" class="btn ghost block" data-cmodo="ver" style="margin-top:8px">Cancelar</button>';

function consVer(m) {
  const s = stockDe(m.codigo), u = esc(m.unidad || '');
  const movs = [
    ...S.movStock.filter((x) => x.codigo === m.codigo).map((x) => ({ fecha: x.fecha, orden: x.creado, mov: x })),
    ...(sheet.lineas || []).map((l) => ({ fecha: l.vale?.fecha || String(l.creado).slice(0, 10), orden: l.creado, linea: l })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.orden).localeCompare(String(a.orden)));
  return `
    ${infoConsumible(m)}
    ${m.activo === false ? '<div class="alert">Consumible inactivo: no aparece al buscar en Entregar.</div>' : ''}
    ${puedeStock() ? `<div class="eq-acciones">
      ${m.activo !== false ? '<button class="btn block" data-centregar>➜ Entregar a una subcontrata</button>' : ''}
      <div class="row"><button class="btn ghost grow" data-cmodo="entrada">＋ Entrada de material</button>
        <button class="btn ghost grow" data-cmodo="ajuste">⚖ Ajuste (recuento)</button></div>
    </div>` : ''}
    <h2>Movimientos</h2>
    ${sheet.lineas == null ? '<div class="spin">Cargando…</div>' : !movs.length ? '<p class="muted small">Sin movimientos.</p>'
      : `<div class="list">${movs.map(({ fecha, mov, linea }) => {
        if (mov) {
          const ent = mov.tipo === 'entrada';
          return `<div class="mov ${mov.anulada ? 'anul' : ''}">
            <div class="top-line"><span>${fday(fecha)}</span><span>${esc(mov.usuario || '')}</span></div>
            <div><span class="q" style="color:${mov.cantidad < 0 ? 'var(--bad)' : 'var(--ok)'}">${mov.cantidad > 0 ? '+' : ''}${fmt(mov.cantidad)} ${u}</span>
              <span class="pill ${ent ? 'ok' : 'w'}">${ent ? 'Entrada' : 'Ajuste'}</span></div>
            <div class="muted small">${[mov.proveedor, mov.albaran && 'Albarán ' + mov.albaran, mov.observaciones].filter(Boolean).map(esc).join(' · ')}</div>
            ${mov.anulada ? `<div class="small" style="color:var(--bad)">Anulado por ${esc(mov.anulada_por || '')}: ${esc(mov.anulada_motivo || '')}</div>`
              : puedeStock() ? `<div style="text-align:right"><button class="btn sm ghost" data-canular="${mov.id}">Anular</button></div>` : ''}
          </div>`;
        }
        const dev = linea.clase === 'devolucion', anul = linea.anulada || linea.vale?.anulado;
        const n = dev ? Number(linea.cantidad) : -Number(linea.cantidad);
        return `<div class="mov ${anul ? 'anul' : ''}" ${linea.vale_id ? `data-vale="${linea.vale_id}" style="cursor:pointer"` : ''}>
          <div class="top-line"><span>${fday(fecha)}</span><b>${esc(subName(linea.subcontrata_id))}</b></div>
          <div><span class="q" style="color:${n < 0 ? 'inherit' : 'var(--ok)'}">${n > 0 ? '+' : ''}${fmt(n)} ${u}</span>
            <span class="pill ${dev ? 'd' : 'p'}">${dev ? 'Devolución' : 'Entrega'}</span>
            <span class="mono small">${linea.vale ? esc(valeNum(linea.vale)) : ''}</span>${anul ? ' <span class="pill x">Anulado</span>' : ''}</div>
          <div class="muted small">Recibe: ${esc(linea.receptor || '—')}</div>
        </div>`;
      }).join('')}</div>`}
    ${puedeStock() ? '<button class="btn ghost block" data-cmodo="editar" style="margin-top:14px">✎ Editar consumible</button>' : ''}`;
}

function consFormEditar(m) {
  const f = sheet.f, nuevo = !m;
  return `
    ${nuevo ? cFld('Código *', 'codigo', 'placeholder="Ej. ZINC-400" style="text-transform:uppercase"') : ''}
    ${cFld('Descripción *', 'descripcion', 'placeholder="Ej. Pintura zinc spray 400 ml"')}
    <div class="field"><label>Unidad</label><div class="chips">${UNIDADES.map((x) =>
      `<button type="button" class="chip ${f.unidad === x ? 'on' : ''}" data-cunidad="${x}">${x}</button>`).join('')}</div>
      <input data-ck="unidad" value="${esc(f.unidad)}" style="margin-top:6px" placeholder="u otra unidad"></div>
    ${cFld('Stock mínimo (aviso de stock bajo)', 'stock_minimo', 'inputmode="decimal" placeholder="Opcional"')}
    ${nuevo ? cFld('Stock inicial (lo que hay ahora en almacén)', 'stock_inicial', 'inputmode="decimal" placeholder="0"') : ''}
    ${nuevo ? '' : `<label class="toggle"><input type="checkbox" data-ck="activo" ${f.activo ? 'checked' : ''}> Activo (aparece al entregar)</label>`}
    <div id="c-err"></div>
    <button class="btn block" data-cenviar="editar" style="margin-top:14px">${nuevo ? 'Dar de alta' : 'Guardar cambios'}</button>
    ${nuevo ? '' : cVolver()}`;
}

function consFormEntrada(m) {
  return `
    <h2>Entrada de material</h2>
    ${cFld('Fecha', 'fecha', 'type="date"')}
    ${cFld(`Cantidad recibida (${esc(m.unidad || 'ud')}) *`, 'cantidad', 'inputmode="decimal" placeholder="0"')}
    ${cFld('Proveedor', 'proveedor')}
    ${cFld('Nº de albarán', 'albaran')}
    ${cFld('Observaciones', 'observaciones')}
    <div id="c-err"></div>
    <button class="btn block" data-cenviar="entrada" style="margin-top:14px">Registrar entrada</button>
    ${cVolver()}`;
}

function consFormAjuste(m) {
  const s = stockDe(m.codigo), f = sheet.f, u = esc(m.unidad || '');
  const dif = f.contado === '' ? null : round3(parseNum(f.contado) - s.disp);
  return `
    <h2>Ajuste de inventario</h2>
    <p class="muted small">Cuenta lo que hay físicamente en el almacén. La app registra la diferencia con el stock calculado.</p>
    <div class="card kv small"><span>Stock según la app</span><b>${fmt(s.disp)} ${u}</b>
      ${dif != null ? `<span>Diferencia</span><b style="color:${dif < 0 ? 'var(--bad)' : dif > 0 ? 'var(--ok)' : 'inherit'}">${dif > 0 ? '+' : ''}${fmt(dif)} ${u}</b>` : ''}</div>
    ${cFld('Fecha del recuento', 'fecha', 'type="date"')}
    ${cFld(`Cantidad contada (${u || 'ud'}) *`, 'contado', 'inputmode="decimal" placeholder="0" id="c-contado"')}
    ${cFld('Motivo *', 'observaciones', 'placeholder="Ej. recuento mensual, botes dañados"')}
    <div id="c-err"></div>
    <button class="btn block" data-cenviar="ajuste" style="margin-top:14px">Guardar ajuste</button>
    ${cVolver()}`;
}

async function enviarCons(accion, btn) {
  if (sheet.busy) return;
  const f = sheet.f, err = (msg) => { $('#c-err').innerHTML = `<div class="alert bad">${esc(msg)}</div>`; };
  const m = S.matMap.get(sheet.codigo);
  let p;
  if (accion === 'editar') {
    if (!String(f.codigo).trim() || !f.descripcion.trim()) return err('Indica el código y la descripción.');
    p = { codigo: String(f.codigo).trim().toUpperCase(), descripcion: f.descripcion.trim(), unidad: String(f.unidad).trim(),
      stock_minimo: f.stock_minimo === '' ? '' : parseNum(f.stock_minimo), stock_inicial: f.stock_inicial === '' ? '' : parseNum(f.stock_inicial), activo: !!f.activo };
    if (!m && S.matMap.has(p.codigo)) return err(`El código ${p.codigo} ya existe.`);
  } else if (accion === 'entrada') {
    if (!(parseNum(f.cantidad) > 0)) return err('Indica la cantidad recibida.');
    p = { codigo: m.codigo, tipo: 'entrada', fecha: f.fecha, cantidad: round3(parseNum(f.cantidad)), proveedor: f.proveedor, albaran: f.albaran, observaciones: f.observaciones };
  } else if (accion === 'ajuste') {
    if (f.contado === '') return err('Indica la cantidad contada.');
    const dif = round3(parseNum(f.contado) - stockDe(m.codigo).disp);
    if (!dif) return err('El recuento coincide con el stock: no hace falta ajustar.');
    if (!f.observaciones.trim()) return err('Indica el motivo del ajuste.');
    p = { codigo: m.codigo, tipo: 'ajuste', fecha: f.fecha, cantidad: dif, observaciones: f.observaciones };
  }
  sheet.busy = true; btn.disabled = true;
  try {
    if (accion === 'editar') await API.guardarConsumible(p); else await API.registrarMovStock(p);
  } catch (e) {
    sheet.busy = false; btn.disabled = false;
    return err(isNetErr(e) ? 'Sin conexión: el inventario necesita cobertura.' : e.message);
  }
  sheet.busy = false;
  if (accion === 'editar') { sheet.codigo = p.codigo; await loadMats(); }
  await loadMovStock(); saveCache();
  prepararCons('ver'); renderSheet(); renderConsumiblesList();
  toast({ editar: m ? 'Consumible guardado' : 'Consumible dado de alta', entrada: 'Entrada registrada', ajuste: 'Ajuste registrado' }[accion]);
  if (!sheet.lineas) { try { sheet.lineas = await API.lineasCodigo(p.codigo); renderSheet(); } catch { /* sin conexión */ } }
}

async function anularMovStock(id) {
  const motivo = prompt('Motivo de la anulación:'); if (motivo == null) return;
  if (!motivo.trim()) return toast('Hay que indicar un motivo.');
  try { await API.anularMovStock(Number(id), motivo.trim()); await loadMovStock(); saveCache(); renderSheet(); renderConsumiblesList(); toast('Movimiento anulado'); }
  catch (e) { toast('Error: ' + e.message); }
}

document.addEventListener('click', (ev) => {
  const t = ev.target;
  const c = t.closest('[data-cons]'); if (c) return abrirConsumible(c.dataset.cons);
  if (sheet?.kind !== 'consumible') return;
  const md = t.closest('[data-cmodo]'); if (md) { prepararCons(md.dataset.cmodo); return renderSheet(); }
  const un = t.closest('[data-cunidad]'); if (un) { sheet.f.unidad = un.dataset.cunidad; return renderSheet(); }
  const en = t.closest('[data-cenviar]'); if (en) return enviarCons(en.dataset.cenviar, en);
  const an = t.closest('[data-canular]'); if (an) return anularMovStock(an.dataset.canular);
  if (t.closest('[data-centregar]')) {
    // Abrir el consumible en Entregar para añadirlo al vale
    const cod = sheet.codigo; closeSheet();
    S.q = cod; go('entregar'); openSheet({ kind: 'item', codigo: cod });
  }
});
document.addEventListener('input', (ev) => {
  const k = ev.target.dataset?.ck;
  if (!k || sheet?.kind !== 'consumible' || !sheet.f) return;
  sheet.f[k] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
  if (k === 'contado') { // recalcular la diferencia sin perder el foco
    const pos = ev.target.selectionStart; renderSheet();
    const i = $('#c-contado'); if (i) { i.focus(); i.setSelectionRange(pos, pos); }
  }
});
document.addEventListener('change', (ev) => {
  const k = ev.target.dataset?.ck;
  if (k && ev.target.type === 'checkbox' && sheet?.kind === 'consumible' && sheet.f) sheet.f[k] = ev.target.checked;
});

/* ------------------------------------------------------------------ */
/* Hojas de consumibles en el reporte Excel                            */
/* ------------------------------------------------------------------ */
function hojasConsumibles(wb, subs) {
  const cons = S.mats.filter((m) => m.consumible);
  if (!cons.length) return;
  const head = ['Código', 'Descripción', 'Unidad', 'Entradas', 'Ajustes', ...subs.map((s) => `Entregado ${s.nombre}`), 'Entregado total', 'Stock', 'Stock mínimo', 'Estado', 'Activo'];
  const rows = [head];
  for (const m of cons) {
    const s = stockDe(m.codigo);
    rows.push([m.codigo, m.descripcion, m.unidad, s.entradas, s.ajustes, ...subs.map((x) => round3((s.r.proyecto[x.id] || 0) + (s.r.spare[x.id] || 0))),
      s.entregado, s.disp, s.min ?? '', { sin: 'Sin stock', bajo: 'Stock bajo', ok: 'Correcto' }[s.estado], m.activo === false ? 'No' : 'Sí']);
  }
  XLSX.utils.book_append_sheet(wb, sheetFrom(rows, [14, 36, 8, 10, 9, ...subs.map(() => 14), 13, 9, 11, 11, 7]), 'Consumibles');

  const mv = [['Fecha', 'Código', 'Descripción', 'Tipo', 'Cantidad', 'Unidad', 'Proveedor', 'Albarán', 'Observaciones', 'Usuario', 'Anulado', 'Motivo anulación']];
  for (const x of S.movStock.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id)) {
    const m = S.matMap.get(x.codigo);
    mv.push([new Date(x.fecha + 'T12:00:00'), x.codigo, m?.descripcion || '', x.tipo === 'entrada' ? 'Entrada' : 'Ajuste', Number(x.cantidad), m?.unidad || '',
      x.proveedor || '', x.albaran || '', x.observaciones || '', x.usuario || '', x.anulada ? 'Sí' : 'No', x.anulada_motivo || '']);
  }
  const ws = sheetFrom(mv, [11, 14, 36, 9, 9, 7, 18, 12, 30, 18, 8, 24]);
  fmtCols(ws, mv, [0], 'dd/mm/yyyy');
  XLSX.utils.book_append_sheet(wb, ws, 'Movimientos stock');
}
