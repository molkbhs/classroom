import campus from './campus.json';
export const ROOMS = campus.rooms;
export const roomByName = (name) => ROOMS.find((r) => r.name === name);
export const roomAt = (x, y, floor = 0) =>
  ROOMS.find((r) => r.floor === floor && x >= r.x[0] && x < r.x[1] && y >= r.y[0] && y < r.y[1]) ?? null;
// Place la n-ième personne d'une salle sur une grille, pour éviter les chevauchements.
export function placeInRoom(name, n) {
  const r = roomByName(name), cols = Math.max(1, Math.floor((r.x[1] - r.x[0]) / 1.8));
  return { x: r.x[0] + 0.9 + (n % cols) * 1.8, y: r.y[0] + 0.9 + Math.floor(n / cols) * 1.4, floor: r.floor };
}
export const peopleRows = (people) => { // [{student, room, …}] → avec x, y, floor
  const count = {};
  return people.filter((p) => p.room && roomByName(p.room)).map((p) => ({ ...p, ...placeInRoom(p.room, count[p.room] = (count[p.room] ?? -1) + 1) }));
};
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function parseRows(rows) {
  const head = rows[0].map((h) => String(h).trim().toLowerCase());
  const col = (n, optional) => { const i = head.indexOf(n); if (i < 0 && !optional) throw new Error(`Colonne manquante : ${n}`); return i; };
  const [t, s, x, y, c, f] = [col('temps'), col('etudiant'), col('x'), col('y'), col('confiance'), col('etage', true)];
  return rows.slice(1).filter((r) => r[t] != null && r[s] != null).map((r) => {
    const px = num(r[x]), py = num(r[y]), floor = f >= 0 ? num(r[f]) ?? 0 : 0;
    const room = px === null || py === null ? null : roomAt(px, py, floor)?.name ?? null;
    return { time: String(r[t]), student: String(r[s]), x: px, y: py, floor, room, confidence: room ? num(r[c]) ?? 0 : 0 };
  });
}
