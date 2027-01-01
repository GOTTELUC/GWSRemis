const $ = s => document.querySelector(s);
const KEY = 'gwsremis.v1';
const DEF = { mode:'km', base:1500, perKm:800, perBlock:100, blockMeters:100, perWait:150, round:10,
  nightFrom:'22:00', nightTo:'06:00', nightPct:20, specialPct:20, driver:'' };
let db = { tariffs: {...DEF}, configured:false, trips:[], moves:[], active:null };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) db = {...db, ...s, tariffs:{...DEF, ...s.tariffs}}; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { alert('No se pudo guardar en este navegador. Exportá un respaldo.'); } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const money = n => '$ ' + Math.round(n).toLocaleString('es-AR');
const pad = n => String(n).padStart(2, '0');
const local = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const day = () => local().slice(0, 10);
const nice = s => s.slice(0,10).split('-').reverse().join('/') + (s.length > 10 ? ' ' + s.slice(11,16) : '');
const clock = s => pad(Math.floor(s/60)) + ':' + pad(Math.floor(s%60));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/* ---------- navegación ---------- */
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('main section').forEach(s => s.hidden = s.id !== b.dataset.v);
  render(); scrollTo(0, 0);
});

/* ---------- viaje con GPS ---------- */
let watch = null, timer = null, wake = null;
const coords = p => p ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : '';
const waitSec = a => a.waitSec + (a.waitFrom ? (Date.now() - a.waitFrom) / 1000 : 0);
const current = a => ({ meters:a.track.meters, waitSec:waitSec(a), night:a.night, special:a.special, tolls:0 });

async function lockScreen() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (db.active && !document.hidden) lockScreen(); });

function follow() {
  lockScreen();
  watch = navigator.geolocation.watchPosition(pos => {
    const a = db.active; if (!a) return;
    const p = { lat:pos.coords.latitude, lng:pos.coords.longitude, acc:pos.coords.accuracy, t:pos.timestamp };
    $('#gps').textContent = `GPS: precisión ${Math.round(p.acc)} m` + (p.acc > 35 ? ' (señal débil, no suma)' : '');
    if (p.acc <= 35) { a.first ||= p; a.end = p; }
    // durante la espera no suma distancia, pero mantiene la posición
    a.track = a.waitFrom ? (p.acc <= 35 ? {...a.track, last:p} : a.track) : Core.addPoint(a.track, p);
    save(); tick();
  }, err => {
    $('#gps').textContent = err.code === 1 ? 'Permiso de ubicación denegado. Habilitalo en el navegador.' : 'Buscando señal GPS…';
  }, { enableHighAccuracy:true, maximumAge:0, timeout:20000 });
  timer = setInterval(tick, 1000); tick();
}
function stop() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  clearInterval(timer); wake?.release().catch(() => {}); watch = null;
}
function tick() {
  const a = db.active;
  $('#idle').hidden = !!a; $('#running').hidden = !a; $('#aviso').hidden = db.configured;
  if (!a) { $('#estado').textContent = 'Listo para iniciar'; $('#total').textContent = money(0);
    $('#mKm').textContent = '0,00'; $('#mDur').textContent = $('#mEsp').textContent = '00:00'; $('#gps').textContent = ''; return; }
  $('#estado').textContent = (a.waitFrom ? 'En espera' : 'Viaje en curso') + (a.night ? ' · tarifa nocturna' : '') + (a.special ? ' · día especial' : '');
  $('#total').textContent = money(Core.fare(current(a), a.tariffs).total);
  $('#mKm').textContent = (a.track.meters / 1000).toFixed(2).replace('.', ',');
  $('#mDur').textContent = clock((Date.now() - a.start) / 1000);
  $('#mEsp').textContent = clock(waitSec(a));
  $('#esperar').textContent = a.waitFrom ? 'Reanudar recorrido' : 'Iniciar espera';
}
$('#iniciar').onclick = () => {
  if (!navigator.geolocation || !window.isSecureContext) return alert('El GPS necesita abrir la app desde una dirección https. Podés usar "Cargar viaje manual".');
  const now = new Date();
  db.active = { start:now.getTime(), date:local(now), origin:$('#origen').value.trim(), special:$('#especial').checked,
    night:Core.isNight(now, db.tariffs), tariffs:{...db.tariffs}, waitSec:0, waitFrom:null, track:{meters:0, last:null} };
  save(); follow();
};
$('#esperar').onclick = () => {
  const a = db.active;
  if (a.waitFrom) { a.waitSec = waitSec(a); a.waitFrom = null; } else a.waitFrom = Date.now();
  save(); tick();
};
$('#cancelar').onclick = () => { if (confirm('¿Cancelar el viaje sin guardarlo?')) { stop(); db.active = null; save(); tick(); } };
$('#finalizar').onclick = () => {
  const a = db.active;
  openTrip({ date:a.date, meters:a.track.meters, waitSec:waitSec(a), durSec:(Date.now() - a.start)/1000,
    night:a.night, special:a.special, tolls:0, origin:a.origin || coords(a.first), dest:coords(a.end),
    from:a.first, to:a.end, gaps:a.track.gaps, method:'Efectivo', paid:true }, a.tariffs, true);
};

/* ---------- formulario de viaje (GPS, manual y edición) ---------- */
let edit = null;
const F = $('#fViaje').elements;
function openTrip(t, tariffs, fromGps) {
  edit = { t, tariffs, fromGps, manualAmount: !!t.id };
  $('#dTit').textContent = fromGps ? 'Finalizar viaje' : t.id ? 'Editar viaje' : 'Viaje manual';
  F.date.value = t.date; F.km.value = (t.meters/1000).toFixed(2); F.origin.value = t.origin; F.dest.value = t.dest;
  F.durMin.value = Math.round(t.durSec/60); F.waitMin.value = Math.floor(t.waitSec/60); F.tolls.value = t.tolls;
  F.special.checked = t.special; F.method.value = t.method; F.paid.value = t.paid ? '1' : '0'; F.amount.value = t.id ? t.amount : '';
  recalc(); $('#dlg').showModal();
}
const formData = () => ({ meters:+F.km.value*1000, waitSec:+F.waitMin.value*60, special:F.special.checked, tolls:+F.tolls.value,
  night: edit.fromGps ? edit.t.night : Core.isNight(new Date(F.date.value), edit.tariffs) });
function recalc() {
  const f = Core.fare(formData(), edit.tariffs);
  if (!edit.manualAmount) F.amount.value = Math.round(f.total);
  $('#detalle').textContent = `Calculado: ${money(f.total)}` + (f.night ? ' · incluye recargo nocturno' : '') +
    (edit.t.gaps ? ' · Hubo cortes de señal GPS: revisá los kilómetros.' : '');
}
$('#fViaje').addEventListener('input', e => {
  if (e.target.name === 'amount') edit.manualAmount = true;
  else if (['km','waitMin','tolls','special','date'].includes(e.target.name)) { edit.manualAmount = false; recalc(); }
});
$('#cerrar').onclick = () => $('#dlg').close();
$('#fViaje').onsubmit = () => {
  const f = formData();
  const rec = { ...edit.t, ...f, id:edit.t.id || uid(), date:F.date.value, origin:F.origin.value.trim(), dest:F.dest.value.trim(),
    durSec:+F.durMin.value*60, amount:+F.amount.value, method:F.method.value, paid:F.paid.value === '1' };
  const i = db.trips.findIndex(x => x.id === rec.id);
  i < 0 ? db.trips.push(rec) : db.trips[i] = rec;
  if (edit.fromGps) { stop(); db.active = null; $('#origen').value = ''; $('#especial').checked = false; }
  save(); tick(); render();
};
$('#manual').onclick = () => openTrip({ date:local(), meters:0, waitSec:0, durSec:0, tolls:0, special:$('#especial').checked,
  origin:$('#origen').value, dest:'', method:'Efectivo', paid:true }, db.tariffs, false);

/* ---------- historial y caja ---------- */
const byDate = (a, b) => b.date.localeCompare(a.date);
function renderTrips() {
  const a = $('#hDesde').value || '0000', b = $('#hHasta').value || '9999';
  const l = db.trips.filter(t => t.date.slice(0,10) >= a && t.date.slice(0,10) <= b).sort(byDate);
  $('#lista').innerHTML = l.map(t => `<div class="item"><div><b>${nice(t.date)}</b>
    <small>${esc(t.origin) || 'Sin origen'} → ${esc(t.dest) || 'Sin destino'}</small>
    <small>${(t.meters/1000).toFixed(2)} km · ${Math.round(t.durSec/60)} min · ${t.method}</small></div>
    <div class="r"><b>${money(t.amount)}</b><small>${t.paid ? 'Cobrado' : 'PENDIENTE'}</small>
    ${t.paid ? '' : `<button class="link" data-a="pay" data-id="${t.id}">Cobrar</button>`}
    <button class="link" data-a="edit" data-id="${t.id}">Editar</button>
    <button class="link" data-a="del" data-id="${t.id}">Borrar</button></div></div>`).join('') || '<p class="note">No hay viajes en este período.</p>';
}
$('#lista').onclick = e => {
  const { a, id } = e.target.dataset; if (!a) return;
  const t = db.trips.find(x => x.id === id);
  if (a === 'pay') t.paid = true;
  if (a === 'edit') return openTrip(t, db.tariffs, false);
  if (a === 'del') { if (!confirm('¿Borrar este viaje?')) return; db.trips = db.trips.filter(x => x !== t); }
  save(); renderTrips();
};
$('#hDesde').onchange = $('#hHasta').onchange = renderTrips;

const CATS = { gasto:['Combustible','Seguro','Reparaciones','Mantenimiento','Peajes','Lavado','Patentes','Otros gastos'], ingreso:['Otros ingresos'] };
const cats = () => $('#cCat').innerHTML = CATS[$('#cTipo').value].map(c => `<option>${c}</option>`).join('');
$('#cTipo').onchange = cats; cats(); $('#cFecha').value = day();
$('#fMov').onsubmit = e => {
  e.preventDefault();
  db.moves.push({ id:uid(), type:$('#cTipo').value, cat:$('#cCat').value, amount:+$('#cImp').value, date:$('#cFecha').value, note:$('#cDet').value.trim() });
  save(); $('#cImp').value = $('#cDet').value = ''; renderMoves();
};
function renderMoves() {
  $('#movs').innerHTML = [...db.moves].sort(byDate).map(m => `<div class="item"><div><b>${esc(m.cat)}</b><small>${nice(m.date)} ${esc(m.note)}</small></div>
    <div class="r"><b>${m.type === 'gasto' ? '− ' : '+ '}${money(m.amount)}</b><button class="link" data-id="${m.id}">Borrar</button></div></div>`).join('');
}
$('#movs').onclick = e => { const id = e.target.dataset.id;
  if (id && confirm('¿Borrar este movimiento?')) { db.moves = db.moves.filter(m => m.id !== id); save(); renderMoves(); } };

/* ---------- informes ---------- */
function preset() {
  const p = $('#per').value, d = new Date(), y = d.getFullYear(), m = pad(d.getMonth()+1);
  if (p === 'dia') $('#rDesde').value = $('#rHasta').value = day();
  if (p === 'mes') { $('#rDesde').value = `${y}-${m}-01`; $('#rHasta').value = `${y}-${m}-${new Date(y, d.getMonth()+1, 0).getDate()}`; }
  if (p === 'anio') { $('#rDesde').value = `${y}-01-01`; $('#rHasta').value = `${y}-12-31`; }
  renderReport();
}
$('#per').onchange = preset;
$('#rDesde').onchange = $('#rHasta').onchange = () => { $('#per').value = 'otro'; renderReport(); };
const report = () => Core.summary(db.trips, db.moves, $('#rDesde').value, $('#rHasta').value);
const rows = s => [['Viajes realizados', s.trips.length], ['Kilómetros', s.km.toFixed(1)], ['Viajes cobrados', money(s.paid)],
  ['Viajes pendientes', money(s.pending)], ['Otros ingresos', money(s.other)], ['Facturación bruta', money(s.billed)],
  ['Gastos', money(s.expenses)], ['Resultado neto (cobrado − gastos)', money(s.net)]];
function renderReport() { $('#resumen').innerHTML = rows(report()).map(([k,v]) => `<div class="line"><span>${k}</span><b>${v}</b></div>`).join(''); }

function buildPdf() {
  const s = report(), doc = new jspdf.jsPDF(), from = $('#rDesde').value, to = $('#rHasta').value;
  let y = 44;
  const line = (cells, xs, bold) => {
    if (y > 282) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    cells.forEach((c, i) => doc.text(String(c), xs[i][0], y, { align: xs[i][1] || 'left' })); y += 6.5;
  };
  doc.setFillColor(11,31,58); doc.rect(0,0,210,30,'F'); doc.setTextColor(255);
  doc.setFontSize(17); doc.text('Reporte de actividad - GWS Remis', 14, 14);
  doc.setFontSize(10); doc.text(`${nice(from)} al ${nice(to)}   ${db.tariffs.driver}`, 14, 23);
  doc.setTextColor(11,31,58); doc.setFontSize(11);
  rows(s).forEach(([k,v]) => line([k.replace('−','-'), String(v)], [[14],[196,'right']], k.startsWith('Resultado')));
  const title = t => { y += 5; if (y > 265) { doc.addPage(); y = 18; } doc.setFontSize(12); line([t], [[14]], true); doc.setFontSize(9); };
  const cut = (t, w) => { t = String(t); while (doc.getTextWidth(t) > w) t = t.slice(0,-1); return t; };
  if (s.trips.length) {
    const xs = [[14],[46],[140,'right'],[144],[196,'right']];
    title('Viajes'); line(['Fecha','Recorrido','Km','Estado','Importe'], xs, true);
    [...s.trips].sort(byDate).forEach(t => line([nice(t.date), cut(`${t.origin || '-'} > ${t.dest || '-'}`, 80),
      (t.meters/1000).toFixed(2), t.paid ? 'Cobrado' : 'Pendiente', money(t.amount)], xs));
  }
  if (s.moves.length) {
    const xs = [[14],[46],[90],[196,'right']];
    title('Gastos y otros ingresos'); line(['Fecha','Categoría','Detalle','Importe'], xs, true);
    [...s.moves].sort(byDate).forEach(m => line([nice(m.date), m.cat, cut(m.note, 80), (m.type === 'gasto' ? '-' : '') + money(m.amount)], xs));
  }
  return { doc, name:`reporte-remis-${from}-${to}.pdf` };
}
$('#pdf').onclick = () => { const { doc, name } = buildPdf(); doc.save(name); };
$('#compartir').onclick = async () => {
  const { doc, name } = buildPdf();
  const file = new File([doc.output('blob')], name, { type:'application/pdf' });
  if (navigator.canShare?.({ files:[file] })) { try { await navigator.share({ files:[file], title:'Reporte GWS Remis' }); } catch {} }
  else { doc.save(name); alert('Este navegador no permite compartir directo. Se descargó el PDF: adjuntalo en WhatsApp.'); }
};

/* ---------- ajustes y respaldo ---------- */
const T = $('#fTar').elements;
const fill = () => Object.keys(DEF).forEach(k => T[k].value = db.tariffs[k]);
$('#fTar').onsubmit = e => {
  e.preventDefault();
  Object.keys(DEF).forEach(k => db.tariffs[k] = typeof DEF[k] === 'number' ? +T[k].value || 0 : T[k].value);
  db.tariffs.blockMeters ||= 100; db.configured = true; save(); fill(); tick(); alert('Tarifas guardadas');
};
$('#exportar').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...db, active:null })], { type:'application/json' }));
  a.download = `respaldo-remis-${day()}.json`; a.click();
};
$('#importar').onchange = async e => {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(d.trips) || !Array.isArray(d.moves)) throw 0;
    const clean = x => ({ ...x, id:String(x.id).replace(/[^a-z0-9]/gi,''), date:String(x.date).replace(/[^0-9T:-]/g,''), amount:+x.amount || 0 });
    const merge = (a, b) => [...new Map([...a, ...b.map(clean)].map(x => [x.id, x])).values()];
    db.trips = merge(db.trips, d.trips.map(t => ({ ...t, meters:+t.meters || 0, durSec:+t.durSec || 0, method:['Efectivo','Transferencia'].includes(t.method) ? t.method : 'Otro' })));
    db.moves = merge(db.moves, d.moves);
    if (d.configured) { db.tariffs = { ...DEF, ...d.tariffs }; db.configured = true; }
    save(); fill(); tick(); alert('Respaldo importado');
  } catch { alert('El archivo no es un respaldo válido.'); }
  e.target.value = '';
};

let installPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('#instalar').hidden = false; });
$('#instalar').onclick = async () => { await installPrompt?.prompt(); installPrompt = null; $('#instalar').hidden = true; };
// pide al navegador que no borre los datos por falta de espacio
navigator.storage?.persist?.().catch(() => {});

function render() { renderTrips(); renderMoves(); renderReport(); }
fill(); preset(); render(); tick();
if (db.active) follow();
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && document.querySelector('link[rel=manifest]'))
  navigator.serviceWorker.register('sw.js');
