import { useState } from 'react';
import { RULES } from './rules.js';
import { statusOf } from './adaptationState.js';

const TEXT = {
  checkin: 'Pointage mis en avant',
  confirmRoom: 'Confirmation de la salle',
  economy: 'Mode économie',
  visualAlerts: 'Alertes visuelles',
  weatherClosure: 'Cours suspendus (alerte météo)',
  lightContent: 'Contenu allégé',
};

function Item({ rule, status, accept, reject, restore }) {
  const [open, setOpen] = useState(false);
  const label = { proposed: 'Proposé', applied: 'Activé', rejected: 'Désactivé' }[status];
  return (
    <section className="card" aria-label={TEXT[rule.id]}>
      <strong>{TEXT[rule.id]}</strong> <span className="muted">{label}</span>
      {open && <p>{rule.why}</p>}
      <div className="row wrap">
        <button className="btn ghost sm" onClick={() => setOpen(!open)} aria-expanded={open}>Pourquoi ?</button>
        {status === 'proposed' && <button className="btn primary sm" onClick={() => accept(rule.id)}>Activer</button>}
        {status !== 'rejected' && <button className="btn ghost sm" onClick={() => reject(rule.id)}>{status === 'proposed' ? 'Refuser' : 'Désactiver'}</button>}
        {status === 'rejected' && <button className="btn ghost sm" onClick={() => restore(rule.id)}>Rétablir</button>}
      </div>
    </section>
  );
}

export default function AdaptationCards({ adaptation, hide = [] }) {
  const { state, ...actions } = adaptation;
  return (
    <div className="stack" aria-live="polite">
      {RULES.filter((r) => state.active.has(r.id) && !hide.includes(r.id)).map((r) => (
        <Item key={r.id} rule={r} status={statusOf(state, r)} {...actions} />
      ))}
    </div>
  );
}
