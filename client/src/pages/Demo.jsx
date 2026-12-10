import ExcelPlayer, { Scene } from '../context/Position3D.jsx';
import EventLog from '../context/EventLog.jsx';
import { peopleRows } from '../context/positions.js';

const PAGES = [['home', 'Aperçu'], ['positions', 'Positions'], ['notifications', 'Notifications'], ['homework', 'Devoirs'], ['posts', 'Publications'], ['timetable', 'Emploi du temps'], ['exams', 'Examens et notes'], ['attendance', 'Présence']];

export default function Demo({ demo, go }) {
  const rows = demo.ctx ? peopleRows(Object.entries(demo.ctx.people).map(([name, [room, confidence]]) =>
    ({ student: name, room, confidence, role: name === 'Enseignant' ? 'prof' : 'student', mine: name === 'Nour' }))) : [];
  return (
    <section className="card stack">
      <p>Le système est <strong>pervasif</strong> : des événements (capteurs, services, enseignant) modifient le contexte, et l'application s'adapte seule, sans clic. Vous suivez Nour, étudiante.</p>
      <div className="row wrap">
        {demo.scenarios.map((s) => <button key={s.id} className={'btn ' + (demo.scenario?.id === s.id ? 'primary' : 'ghost')} aria-pressed={demo.scenario?.id === s.id} onClick={() => demo.start(s.id)}>{s.title}</button>)}
        <button className={'btn ' + (demo.free ? 'primary' : 'ghost')} aria-pressed={demo.free} onClick={() => demo.start('libre')}>Mode libre</button>
      </div>
      {demo.scenario && <p><strong>{demo.scenario.summary}</strong> ({demo.scenario.kind})</p>}
      <details open={demo.free}><summary>Déclencher un événement à la main</summary>
        <div className="row wrap">{demo.events.map((ev) => <button key={ev.text} className="btn ghost sm" onClick={() => demo.fire(ev)}>{ev.text}</button>)}</div></details>
      {demo.ctx && <p className="muted">Batterie {demo.ctx.battery} % · bruit {demo.ctx.noise} dB · réseau {demo.ctx.network} · météo {demo.ctx.weather === 'alert' ? 'alerte' : 'normale'}</p>}
      <Scene rows={rows} />
      <p className="muted">Rouge : Nour · Vert : enseignant · Bleu : étudiants · Orange : position peu fiable</p>
      <h2>Journal des événements</h2>
      <EventLog log={demo.log} />
      <div><strong>Voir l'effet sur :</strong><div className="row wrap">{PAGES.map(([id, label]) => <button key={id} className="btn ghost sm" onClick={() => go(id)}>{label}</button>)}</div></div>
      <details><summary>Scénario depuis un fichier Excel</summary><ExcelPlayer /></details>
    </section>
  );
}
