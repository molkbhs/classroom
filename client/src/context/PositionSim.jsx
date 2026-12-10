import { useEffect, useMemo, useState } from 'react';
import readXlsxFile from 'read-excel-file';
import { Play, Pause, SkipBack, SkipForward, WifiOff, AlertTriangle, RotateCcw } from 'lucide-react';
import { parseRows, roomAt } from './positions.js';
import { manager } from './manager.js';

// État simulé d'un capteur, par personne.
export const SENSOR = {
  ok: { label: 'Normal', short: 'OK' },
  down: { label: 'Capteur indisponible', short: 'Indispo.' },
  weak: { label: 'Localisation peu fiable', short: 'Peu fiable' },
};
// petit décalage déterministe (même résultat à chaque rendu) pour simuler une position imprécise
const jitter = (name, t) => { let h = 0; for (const c of name + t) h = (h * 31 + c.charCodeAt(0)) | 0; return [((h & 255) / 255 - 0.5) * 4, (((h >> 8) & 255) / 255 - 0.5) * 3]; };

// Applique les pannes simulées aux positions d'un instant t.
export function applySensors(rows, sensors, lastKnown) {
  return rows.map((r) => {
    const s = sensors[r.student] || 'ok';
    if (s === 'down') return { ...r, x: null, y: null, room: null, confidence: 0, sensor: 'down', last: lastKnown[r.student] || null };
    if (s === 'weak' && r.x !== null) {
      const [dx, dy] = jitter(r.student, r.time), x = r.x + dx, y = r.y + dy;
      return { ...r, x, y, room: roomAt(x, y, r.floor)?.name ?? null, confidence: 35, sensor: 'weak', real: r.room };
    }
    return { ...r, sensor: r.x === null ? 'down' : r.confidence < 60 ? 'weak' : 'ok', last: r.x === null ? lastKnown[r.student] || null : null };
  });
}

// Panneau de simulation : position de chaque personne à l'instant t, avec pannes de capteur à la demande.
// onRows reçoit les lignes à afficher sur le plan 3D (null = simulation arrêtée).
export default function PositionSim({ onRows }) {
  const [data, setData] = useState([]), [i, setI] = useState(0), [error, setError] = useState('');
  const [playing, setPlaying] = useState(false), [sensors, setSensors] = useState({}), [followed, setFollowed] = useState('');
  const load = async (file) => {
    try { setData(parseRows(await readXlsxFile(file))); setI(0); setError(''); }
    catch (e) { setError('Fichier illisible. ' + e.message); }
  };
  useEffect(() => { fetch('/positions.xlsx').then((r) => r.blob()).then(load).catch(() => setError('Scénario positions.xlsx introuvable.')); }, []);
  const times = useMemo(() => [...new Set(data.map((d) => d.time))], [data]);
  const people = useMemo(() => [...new Set(data.map((d) => d.student))], [data]);

  // dernière position connue de chacun avant l'instant t
  const lastKnown = useMemo(() => {
    const out = {};
    data.filter((d) => times.indexOf(d.time) < i && d.room).forEach((d) => { out[d.student] = { room: d.room, time: d.time }; });
    return out;
  }, [data, times, i]);
  const rows = useMemo(() => applySensors(data.filter((d) => d.time === times[i]), sensors, lastKnown), [data, times, i, sensors, lastKnown]);

  useEffect(() => { onRows(rows.filter((r) => r.room).map((r) => ({ ...r, mine: r.student === followed }))); }, [rows, followed]);
  useEffect(() => () => onRows(null), []);
  useEffect(() => {
    if (!playing) return;
    if (i >= times.length - 1) { setPlaying(false); return; }
    const id = setTimeout(() => setI(i + 1), 2000);
    return () => clearTimeout(id);
  }, [playing, i, times.length]);
  // la personne suivie alimente le contexte de l'application (règles « pointage » / « confirmer la salle »)
  useEffect(() => {
    if (!followed) return;
    const me = rows.find((r) => r.student === followed);
    manager.set('room', me?.room ?? null, { source: 'simulation positions', confidence: me?.confidence ?? 0 });
  }, [followed, rows]);

  const setAll = (s) => setSensors(Object.fromEntries(people.map((p) => [p, s])));
  const setOne = (p, s) => setSensors({ ...sensors, [p]: s });
  const down = rows.filter((r) => r.sensor === 'down').length, weak = rows.filter((r) => r.sensor === 'weak').length;

  return (
    <div className="stack possim">
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="possim-time">
        <span className="muted">Instant t</span>
        <div className="seg" role="group" aria-label="Instant simulé">
          {times.map((t, k) => <button key={t} className={k === i ? 'on' : ''} aria-pressed={k === i} onClick={() => { setPlaying(false); setI(k); }}>{t}</button>)}
        </div>
        <div className="row">
          <button className="btn ghost sm" aria-label="Instant précédent" disabled={i <= 0} onClick={() => { setPlaying(false); setI(i - 1); }}><SkipBack size={14} /></button>
          <button className="btn primary sm" disabled={!times.length} onClick={() => { if (i >= times.length - 1) setI(0); setPlaying(!playing); }}>{playing ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Lecture</>}</button>
          <button className="btn ghost sm" aria-label="Instant suivant" disabled={i >= times.length - 1} onClick={() => { setPlaying(false); setI(i + 1); }}><SkipForward size={14} /></button>
        </div>
      </div>

      <div className="row wrap">
        <span className="muted">Pour tout le monde :</span>
        <button className="btn ghost sm" onClick={() => setAll('down')}><WifiOff size={14} /> Capteur indisponible</button>
        <button className="btn ghost sm" onClick={() => setAll('weak')}><AlertTriangle size={14} /> Localisation peu fiable</button>
        <button className="btn ghost sm" onClick={() => setSensors({})}><RotateCcw size={14} /> Tout rétablir</button>
      </div>

      <table className="table possim-table">
        <thead><tr><th>Personne</th><th>Position à {times[i] ?? '–'}</th><th>Capteur</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.student} className={'sensor-' + r.sensor}>
            <td><label className="check"><input type="radio" name="followed" checked={followed === r.student} onChange={() => setFollowed(r.student)} /> {r.student}</label></td>
            <td>{r.sensor === 'down' ? <><span className="status s-absent">Position inconnue</span>{r.last && <small className="muted"> dernière : {r.last.room} à {r.last.time}</small>}</>
              : !r.room ? <span className="status s-late">Hors plan</span>
              : <>{r.room}{r.sensor === 'weak' && <> <span className="status s-late">peu fiable · {r.confidence} %</span>{r.real && r.real !== r.room && <small className="muted"> (en réalité : {r.real})</small>}</>}</>}</td>
            <td><div className="seg" role="group" aria-label={`Capteur de ${r.student}`}>
              {Object.entries(SENSOR).map(([k, v]) => <button key={k} className={(sensors[r.student] || 'ok') === k ? 'on' : ''} aria-pressed={(sensors[r.student] || 'ok') === k} onClick={() => setOne(r.student, k)}>{v.short}</button>)}
            </div></td>
          </tr>
        ))}</tbody>
      </table>
      <p className="muted">{rows.length - down - weak} position{rows.length - down - weak > 1 ? 's' : ''} fiable{rows.length - down - weak > 1 ? 's' : ''} · {down} inconnue{down > 1 ? 's' : ''} · {weak} peu fiable{weak > 1 ? 's' : ''} (en orange sur le plan).
        {followed ? ` La position de ${followed} alimente le contexte de l’application.` : ' Cochez une personne pour la suivre (point rouge) et alimenter le contexte de l’application.'}</p>
      <label className="field"><span>Charger un autre scénario (.xlsx : temps, etudiant, etage, x, y, confiance)</span><input type="file" accept=".xlsx" onChange={(e) => e.target.files[0] && load(e.target.files[0])} /></label>
    </div>
  );
}
