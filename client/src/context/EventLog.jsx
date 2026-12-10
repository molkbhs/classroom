import { RULES } from './rules.js';
import { TITLE } from './ContextNotes.jsx';

// Chaîne pervasive : événement déclencheur → règle ECA (condition, action) → adaptation.
export function Entry({ e }) {
  const rule = (id) => RULES.find((r) => r.id === id);
  return (
    <li className="ev">
      <strong>{e.t}</strong> · <em>{e.source}</em> : {e.text}
      {e.started.map((id) => <div key={id} className="chain">→ <b>{TITLE[id]}</b> ({rule(id).initiative === 'système' ? 'proactif, sans action' : 'proposé'}) : si {rule(id).cond}, alors {rule(id).action}.</div>)}
      {e.ended.map((id) => <div key={id} className="chain muted">→ Fin : {TITLE[id]}.</div>)}
      {!e.started.length && !e.ended.length && <div className="chain muted">→ Aucune règle déclenchée.</div>}
    </li>
  );
}
export default function EventLog({ log }) {
  return log.length ? <ol className="plain evlog" aria-live="polite">{[...log].reverse().map((e, i) => <Entry key={log.length - i} e={e} />)}</ol> : <p className="muted">Aucun événement pour l'instant.</p>;
}
