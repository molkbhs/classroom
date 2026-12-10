import { useEffect, useRef, useState } from 'react';
import { AlarmClock, CalendarDays, ClipboardCheck, CloudRain, Dot, MessageSquare, NotebookPen, PenLine, TreePalm, Upload, UserCheck } from 'lucide-react';
import { api } from '../api.js';
import { Avatar, Empty, Loading, ago, fmtDateTime } from '../ui.jsx';

export const NKINDS = {
  homework: { label: 'Devoirs', icon: NotebookPen },
  submission: { label: 'Rendus', icon: Upload },
  reminder: { label: 'Rappels', icon: AlarmClock },
  post: { label: 'Publications', icon: PenLine },
  comment: { label: 'Commentaires', icon: MessageSquare },
  exam: { label: 'Examens', icon: ClipboardCheck },
  attendance: { label: 'Présence', icon: UserCheck },
  schedule: { label: 'Emploi du temps', icon: CalendarDays },
  holiday: { label: 'Jours libres', icon: TreePalm },
  weather: { label: 'Météo', icon: CloudRain },
};

const dayKey = (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

// Toutes les actions des enseignants et des étudiants qui vous concernent, de la plus récente à la plus ancienne.
export default function Notifications({ go, notifs }) {
  const [kind, setKind] = useState('');
  const [onlyNew, setOnlyNew] = useState(false);
  const fresh = useRef(null); // ce qui était non lu à l'ouverture de la page reste surligné
  useEffect(() => {
    if (!notifs.data || fresh.current) return;
    fresh.current = new Set(notifs.data.list.filter((n) => n.unread).map((n) => n.id));
    if (notifs.data.unread) api('/api/notifications/read', { method: 'POST' }).then(notifs.reload).catch(() => {});
  }, [notifs.data]);
  if (!notifs.data) return <Loading />;

  const isNew = (n) => n.unread || fresh.current?.has(n.id);
  const list = notifs.data.list.filter((n) => (!kind || n.kind === kind) && (!onlyNew || isNew(n)));
  const counts = notifs.data.list.reduce((a, n) => ({ ...a, [n.kind]: (a[n.kind] || 0) + 1 }), {});
  const groups = [];
  list.forEach((n) => { const k = dayKey(n.at); const g = groups[groups.length - 1]; if (g?.key === k) g.items.push(n); else groups.push({ key: k, items: [n] }); });

  return (
    <div className="stack">
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Filtrer par type">
          <button className={'chip' + (!kind ? ' on' : '')} aria-pressed={!kind} onClick={() => setKind('')}>Tout ({notifs.data.list.length})</button>
          {Object.entries(NKINDS).filter(([k]) => counts[k]).map(([k, v]) => <button key={k} className={'chip' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => setKind(k)}><v.icon size={14} aria-hidden="true" /> {v.label} ({counts[k]})</button>)}
        </div>
        <span className="spacer" />
        <label className="check"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> Nouvelles seulement</label>
      </div>
      {list.length === 0 ? <Empty title="Aucune notification">Les publications, devoirs, rendus, examens, pointages, changements d’emploi du temps et alertes apparaîtront ici.</Empty> : groups.map((g) => (
        <section key={g.key} className="card">
          <h2 className="day-title">{g.key}</h2>
          <ul className="plain notif-list">
            {g.items.map((n) => (
              <li key={n.id} className={'notif k-' + n.kind + (isNew(n) ? ' new' : '')}>
                <span className="notif-icon" aria-hidden="true">{(() => { const Ic = NKINDS[n.kind]?.icon || Dot; return <Ic size={18} />; })()}</span>
                <div className="notif-body">
                  <strong>{n.title}</strong>
                  {n.text && <p>{n.text}</p>}
                  <small className="muted">{n.actor ? <>{n.mine ? 'Vous' : n.actor.name} · </> : 'Système · '}<time dateTime={n.at} title={fmtDateTime(n.at)}>{ago(n.at)}</time>{isNew(n) && <b className="new-dot"> · nouveau</b>}</small>
                </div>
                {n.actor && <Avatar user={n.actor} size={30} />}
                <button className="btn ghost sm" onClick={() => go(n.tab)}>Voir</button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
