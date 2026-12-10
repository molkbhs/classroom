import { Entry } from './EventLog.jsx';
import { Check } from 'lucide-react';

export default function DemoBar({ demo }) {
  if (!demo.on) return null;
  const e = demo.log[demo.log.length - 1];
  const ok = demo.step && [...demo.active].sort().join() === demo.step.expect.join();
  return (
    <aside className="demobar" aria-label="Démonstration en cours">
      <p><strong>{demo.scenario ? demo.scenario.title : 'Mode libre'}</strong>{demo.scenario && demo.n >= 0 && <span className="muted"> · étape {demo.n + 1}/{demo.last + 1} {ok && <Check size={14} aria-label="réussie" />}</span>}</p>
      {e ? <ul className="plain"><Entry e={e} /></ul> : <p className="muted">En attente du premier événement…</p>}
      <div className="row wrap">
        {demo.scenario && <button className="btn primary sm" onClick={demo.toggle}>{demo.playing ? 'Pause' : demo.n >= demo.last ? 'Rejouer' : 'Lecture'}</button>}
        {demo.scenario && <button className="btn ghost sm" disabled={demo.n >= demo.last} onClick={demo.next}>Événement suivant</button>}
        <button className="btn ghost sm" onClick={demo.stop}>Quitter la démo</button>
      </div>
    </aside>
  );
}
