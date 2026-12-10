import { Suspense, lazy, useMemo, useState } from 'react';
import { api, useFetch } from '../api.js';
import { ErrorBox, useToast } from '../ui.jsx';
import { useApplied } from '../context/AdaptContext.js';
import { ROOMS, peopleRows } from '../context/positions.js';
// La 3D (three.js) est chargée à part pour alléger le premier affichage.
const Scene = lazy(() => import('../context/Position3D.jsx').then((m) => ({ default: m.Scene })));
const PositionSim = lazy(() => import('../context/PositionSim.jsx'));

const FLOORS = [...new Set(ROOMS.map((r) => r.floor))].sort();
const FLOOR_NAME = (f) => ['Rez-de-chaussée (RDC)', '1er étage', '2e étage'][f] || `Étage ${f}`;
const SHORT = (f) => ['RDC', '1er étage', '2e étage'][f] || `Étage ${f}`;
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

// Page « Positions » : plan 3D avec la localisation en direct de chaque personne qui partage sa salle.
export default function Positions() {
  const toast = useToast();
  const applied = useApplied();
  const { data, error, reload } = useFetch('/api/positions', { poll: 5000 });
  const [busy, setBusy] = useState(false);
  const [floor, setFloor] = useState(null); // null = tous les étages
  const [sim, setSim] = useState(false); // simulation : positions lues dans un scénario au lieu du direct
  const [simRows, setSimRows] = useState(null);
  const mine = (data || []).find((p) => p.mine)?.room ?? null;
  const live = useMemo(() => peopleRows(data || []).map((p) => ({ ...p, confidence: 100 })), [data]);
  const rows = sim && simRows ? simRows : live;
  const big = typeof window !== 'undefined' && window.innerWidth > 860;
  const h3d = !big ? 420 : floor === null ? 500 : 620; // côte à côte : plus large que haut

  const share = async (room) => {
    setBusy(true);
    try { await api('/api/positions', { method: 'POST', body: { room } }); toast(room ? `Salle partagée : ${room}` : 'Partage arrêté.'); reload(); }
    catch (e) { toast(e.message, { type: 'err' }); }
    setBusy(false);
  };

  return (
    <div className="stack positions">
      <section className="card">
        <p>Chaque personne choisit si elle partage sa salle. Les personnes qui partagent sont visibles par toute la classe, enseignants compris, pendant 15 minutes.</p>
        <div className="floors-pick">
          {FLOORS.map((f) => (
            <div key={f} className="floor-rooms">
              <h3>{FLOOR_NAME(f)}</h3>
              <div className="row wrap">
                {ROOMS.filter((r) => r.floor === f).map((r) => (
                  <button key={r.name} disabled={busy} className={'btn room-btn ' + (mine === r.name ? 'primary' : 'ghost')} style={{ '--room': hex(r.color) }} aria-pressed={mine === r.name} onClick={() => share(r.name)}>{r.name}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="row wrap">
          <span className="muted">{mine ? <>Vous partagez : <strong>{mine}</strong> ({SHORT(ROOMS.find((r) => r.name === mine)?.floor ?? 0)})</> : 'Vous ne partagez pas votre position.'}</span>
          <button className="btn ghost sm" disabled={busy || !mine} onClick={() => share(null)}>Ne plus partager</button>
        </div>
      </section>
      {error && <ErrorBox message={error} onRetry={reload} />}

      <section className={'card sim-card' + (sim ? ' on' : '')}>
        <div className="row between wrap">
          <h2>Simulation des positions {sim && <span className="pill">Simulation en cours</span>}</h2>
          <button className={'btn sm ' + (sim ? 'ghost' : 'primary')} aria-pressed={sim} onClick={() => { setSim(!sim); if (sim) setSimRows(null); }}>{sim ? 'Revenir au direct' : 'Simuler'}</button>
        </div>
        {sim ? (
          <Suspense fallback={<p className="muted">Chargement du scénario…</p>}><PositionSim onRows={setSimRows} /></Suspense>
        ) : <p className="muted">Rejouez la position de chaque personne à un instant t, et simulez un capteur indisponible ou une localisation peu fiable.</p>}
      </section>

      <section className="card">
        <div className="row between wrap">
          <h2>Plan de l’établissement</h2>
          <div className="seg" role="group" aria-label="Étage affiché">
            <button className={floor === null ? 'on' : ''} aria-pressed={floor === null} onClick={() => setFloor(null)}>Tous les étages</button>
            {FLOORS.map((f) => <button key={f} className={floor === f ? 'on' : ''} aria-pressed={floor === f} onClick={() => setFloor(f)}>{SHORT(f)}</button>)}
          </div>
        </div>
        <Suspense fallback={<div className="c3d" style={{ height: h3d }} aria-busy="true">Chargement de la vue 3D…</div>}>
          <Scene rows={rows} economy={applied.has('economy')} floor={floor} height={h3d} />
        </Suspense>
        <p className="legend"><i className="dot me" /> {sim ? 'Personne suivie' : 'Vous'} <i className="dot prof" /> Enseignant <i className="dot student" /> Étudiant {sim && <><i className="dot weak" /> Position peu fiable </>}<span className="muted">· Glissez pour tourner, molette pour zoomer</span></p>
      </section>

      <div className="grid two">
        {FLOORS.map((f) => {
          const here = rows.filter((r) => (r.floor ?? 0) === f);
          return (
            <section key={f} className="card">
              <h2>{FLOOR_NAME(f)} <small className="muted">· {here.length} personne{here.length > 1 ? 's' : ''}</small></h2>
              {here.length === 0 ? <p className="muted">{sim ? 'Personne n’est localisé à cet étage à cet instant.' : 'Personne ne partage sa position à cet étage.'}</p> : (
                <ul className="plain">
                  {ROOMS.filter((r) => r.floor === f && here.some((p) => p.room === r.name)).map((r) => (
                    <li key={r.name} className="room-row"><span className="room-chip" style={{ background: hex(r.color) }}>{r.name}</span>
                      <span>{here.filter((p) => p.room === r.name).map((p) => (p.mine && !sim ? 'Vous' : p.student) + (p.role === 'prof' ? ' (enseignant)' : '') + (p.confidence < 60 ? ' (peu fiable)' : '')).join(', ')}</span></li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
