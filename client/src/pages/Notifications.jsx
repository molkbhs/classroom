import { useEffect, useState } from 'react';
import { AlarmClock, CalendarDays, Check, CheckCheck, ClipboardCheck, CloudRain, Dot, MessageSquare, NotebookPen, PenLine, Pin, TreePalm, Upload, UserCheck } from 'lucide-react';
import { api, useFetch } from '../api.js';
import { Avatar, Empty, Loading, ago, dueIn, fmtDateTime } from '../ui.jsx';
import { DueBadge } from './Homework.jsx';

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
const PIN_MS = 86400e3; // un devoir à rendre dans moins de 24 h est épinglé ; moins de 2 h : prioritaire

// ---------- simulation : une notification de devoir dont l'échéance approche (locale, rien n'est envoyé) ----------
const SIM_DUES = [
  { label: 'Dans 3 jours', ms: 3 * 86400e3 },
  { label: 'Dans 20 h', ms: 20 * 3600e3 },
  { label: 'Dans 1 h 30', ms: 90 * 60e3 },
  { label: 'Dans 10 min', ms: 10 * 60e3 },
];
let simStore = null; // gardé hors du composant : la simulation survit au changement d'onglet
const makeSim = (ms) => ({
  id: 'sim-hw', sim: true, kind: 'homework', tab: 'homework', unread: true, actor: null,
  at: simStore?.at || new Date(Date.now() - 5 * 60e3).toISOString(),
  dueAt: new Date(Date.now() + ms).toISOString(),
  title: 'Nouveau devoir : Compte rendu de TP (simulation)',
  text: 'Devoir fictif pour tester l’épinglage : rien n’est envoyé au serveur.',
});

function NotifSim({ sim, setSim }) {
  return (
    <details className="card sim-card" open={!!sim}>
      <summary><strong>Simuler une échéance proche</strong> <span className="muted">· une notification de devoir s’épingle en haut quand il reste moins de 24 h, et devient prioritaire sous 2 h</span></summary>
      <div className="row wrap" style={{ marginTop: 10 }}>
        {SIM_DUES.map((d) => <button key={d.label} className={'btn sm ' + (d.ms <= PIN_MS ? 'primary' : 'ghost')} aria-pressed={!!sim && Math.abs(new Date(sim.dueAt) - Date.now() - d.ms) < 60e3} onClick={() => setSim(makeSim(d.ms))}>{d.label}</button>)}
        <button className="btn ghost sm" disabled={!sim} onClick={() => setSim(null)}>Retirer la simulation</button>
      </div>
    </details>
  );
}

function useTick(ms) { const [, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]); }

// Toutes les actions des enseignants et des étudiants qui vous concernent, de la plus récente à la plus ancienne.
// Une notification n'est marquée comme lue que lorsqu'on l'ouvre (ou « Marquer comme lu ») : les autres restent nouvelles.
export default function Notifications({ user, go, notifs }) {
  const [kind, setKind] = useState('');
  const [onlyNew, setOnlyNew] = useState(false);
  const [read, setRead] = useState(() => new Set()); // lues localement, en attendant le serveur
  const [sim, setSimState] = useState(simStore);
  const setSim = (s) => { simStore = s; setSimState(s); };
  const hw = useFetch('/api/homework', { poll: 60000 });
  useTick(30000);
  if (!notifs.data) return <Loading />;

  const isProf = user?.role === 'prof';
  const hws = hw.data || [];
  // devoir lié : id enregistré par le serveur, sinon titre (anciennes notifications)
  const homeworkOf = (n) => {
    if (n.sim) return { dueAt: n.dueAt, mySubmission: null };
    if (!['homework', 'reminder'].includes(n.kind) || n.tab !== 'homework') return null;
    return hws.find((h) => h.id === n.ref) || hws.find((h) => n.title.includes(`« ${h.title} »`) || n.title.endsWith(`: ${h.title}`)) || null;
  };
  const pinOf = (n) => {
    const h = homeworkOf(n);
    if (!h || (!isProf && h.mySubmission) || n.title.startsWith('Devoir supprimé') || n.title.startsWith('Devoir corrigé')) return null;
    const left = new Date(h.dueAt) - Date.now();
    if (left <= 0 || left > PIN_MS) return null;
    return { dueAt: h.dueAt, priority: dueIn(h.dueAt).level === 'urgent' };
  };

  const all = [...(sim ? [sim] : []), ...notifs.data.list].map((n) => ({ ...n, unread: n.unread && !read.has(n.id) }));
  const markRead = (n) => {
    if (!n.unread) return;
    setRead((s) => new Set(s).add(n.id));
    if (!n.sim) api(`/api/notifications/${n.id}/read`, { method: 'POST' }).then(notifs.reload).catch(() => {});
  };
  const open = (n) => { markRead(n); go(n.tab); };
  const markAll = () => {
    setRead(new Set(all.map((n) => n.id)));
    api('/api/notifications/read', { method: 'POST' }).then(notifs.reload).catch(() => {});
  };

  const visible = all.filter((n) => (!kind || n.kind === kind) && (!onlyNew || n.unread));
  // une seule notification épinglée par devoir (la plus récente)
  const pinned = [], pinnedHw = new Set();
  visible.forEach((n) => { const p = pinOf(n); const key = homeworkOf(n)?.id || n.id; if (p && !pinnedHw.has(key)) { pinnedHw.add(key); pinned.push({ ...n, pin: p }); } });
  pinned.sort((a, b) => b.pin.priority - a.pin.priority || new Date(a.pin.dueAt) - new Date(b.pin.dueAt));
  const pinnedIds = new Set(pinned.map((n) => n.id));
  const list = visible.filter((n) => !pinnedIds.has(n.id));
  const counts = all.reduce((a, n) => ({ ...a, [n.kind]: (a[n.kind] || 0) + 1 }), {});
  const unread = all.filter((n) => n.unread).length;
  const groups = [];
  list.forEach((n) => { const k = dayKey(n.at); const g = groups[groups.length - 1]; if (g?.key === k) g.items.push(n); else groups.push({ key: k, items: [n] }); });

  const Item = ({ n }) => {
    const Ic = n.pin ? Pin : NKINDS[n.kind]?.icon || Dot;
    return (
      <li className={'notif k-' + n.kind + (n.unread ? ' new' : '') + (n.pin ? ' pinned' : '') + (n.pin?.priority ? ' priority' : '')}>
        <span className="notif-icon" aria-hidden="true"><Ic size={18} /></span>
        <div className="notif-body">
          <strong>{n.pin && <span className={'pill ' + (n.pin.priority ? 'danger' : 'warn')}>{n.pin.priority ? 'Prioritaire' : 'Important'}</span>} {n.title}</strong>
          {n.text && <p>{n.text}</p>}
          <small className="muted">{n.actor ? <>{n.mine ? 'Vous' : n.actor.name} · </> : n.sim ? 'Simulation · ' : 'Système · '}<time dateTime={n.at} title={fmtDateTime(n.at)}>{ago(n.at)}</time>{n.unread && <b className="new-dot"> · nouveau</b>}</small>
          {n.pin && <div><DueBadge dueAt={n.pin.dueAt} /></div>}
        </div>
        {n.actor && <Avatar user={n.actor} size={30} />}
        <div className="notif-actions">
          {n.unread && <button className="btn ghost sm" onClick={() => markRead(n)} title="Marquer comme lu" aria-label={`Marquer « ${n.title} » comme lu`}><Check size={14} /></button>}
          <button className={'btn sm ' + (n.pin?.priority ? 'primary blink' : 'ghost')} onClick={() => open(n)}>Voir</button>
        </div>
      </li>
    );
  };

  return (
    <div className="stack">
      <NotifSim sim={sim} setSim={setSim} />
      <div className="toolbar">
        <div className="chips" role="group" aria-label="Filtrer par type">
          <button className={'chip' + (!kind ? ' on' : '')} aria-pressed={!kind} onClick={() => setKind('')}>Tout ({all.length})</button>
          {Object.entries(NKINDS).filter(([k]) => counts[k]).map(([k, v]) => <button key={k} className={'chip' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => setKind(k)}><v.icon size={14} aria-hidden="true" /> {v.label} ({counts[k]})</button>)}
        </div>
        <span className="spacer" />
        <label className="check"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> Nouvelles seulement</label>
        <button className="btn ghost sm" disabled={!unread} onClick={markAll}><CheckCheck size={14} /> Tout marquer comme lu{unread ? ` (${unread})` : ''}</button>
      </div>
      {pinned.length > 0 && (
        <section className="card pinned-card" aria-label="Notifications épinglées">
          <h2 className="day-title"><Pin size={16} /> Épinglées · échéance proche</h2>
          <ul className="plain notif-list">{pinned.map((n) => <Item key={'p' + n.id} n={n} />)}</ul>
        </section>
      )}
      {list.length === 0 && pinned.length === 0 ? <Empty title="Aucune notification">Les publications, devoirs, rendus, examens, pointages, changements d’emploi du temps et alertes apparaîtront ici.</Empty> : groups.map((g) => (
        <section key={g.key} className="card">
          <h2 className="day-title">{g.key}</h2>
          <ul className="plain notif-list">{g.items.map((n) => <Item key={n.id} n={n} />)}</ul>
        </section>
      ))}
    </div>
  );
}
