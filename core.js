// Cálculos puros (sin pantalla): se prueban con Node
const Core = (() => {
  const dist = (a, b) => {
    const R = 6371000, r = Math.PI / 180;
    const x = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  };
  // Filtra ruido del GPS: devuelve el nuevo estado del recorrido
  function addPoint(track, p) {
    if (p.acc > 35) return track;
    if (!track.last) return { ...track, last: p };
    const d = dist(track.last, p), secs = Math.max((p.t - track.last.t) / 1000, 1);
    if (d < Math.max(12, p.acc * 0.8)) return track;   // quieto o temblor de señal
    if (d / secs > 50) {                               // salto imposible (>180 km/h)
      const n = (track.bad || 0) + 1;
      return n >= 3 ? { ...track, last: p, bad: 0, gaps: true } : { ...track, bad: n };
    }
    return { ...track, meters: track.meters + d, last: p, bad: 0, gaps: track.gaps || secs > 30 };
  }
  const isNight = (date, t) => {
    const m = date.getHours() * 60 + date.getMinutes();
    const mins = s => { const [h, mm] = s.split(':').map(Number); return h * 60 + mm; };
    const a = mins(t.nightFrom), b = mins(t.nightTo);
    return a > b ? (m >= a || m < b) : (m >= a && m < b);
  };
  function fare(trip, t) {
    const units = t.mode === 'cuadra'
      ? Math.ceil(trip.meters / t.blockMeters - 1e-9)
      : Math.round(trip.meters / 10) / 100;
    const travel = units * (t.mode === 'cuadra' ? t.perBlock : t.perKm);
    const wait = Math.floor(trip.waitSec / 60) * t.perWait;
    const base = t.base + travel + wait;
    const night = trip.night ? base * t.nightPct / 100 : 0;
    const special = trip.special ? base * t.specialPct / 100 : 0;
    let sub = base + night + special;
    if (t.round > 0) sub = Math.round(sub / t.round) * t.round;
    return { units, travel, wait, night, special, total: sub + (trip.tolls || 0) };
  }
  function summary(trips, moves, from, to) {
    const inR = x => x.date.slice(0, 10) >= from && x.date.slice(0, 10) <= to;
    const tr = trips.filter(inR), mv = moves.filter(inR);
    const sum = (a) => a.reduce((s, x) => s + x.amount, 0);
    const paid = sum(tr.filter(x => x.paid)), pending = sum(tr.filter(x => !x.paid));
    const other = sum(mv.filter(x => x.type === 'ingreso'));
    const expenses = sum(mv.filter(x => x.type === 'gasto'));
    return { trips: tr, moves: mv, paid, pending, other, expenses,
      billed: paid + pending + other, net: paid + other - expenses,
      km: tr.reduce((s, x) => s + x.meters, 0) / 1000 };
  }
  return { dist, addPoint, isNight, fare, summary };
})();
if (typeof module !== 'undefined') module.exports = Core;
