import { useEffect, useMemo, useRef, useState } from 'react';
import { CloudLightning, PartyPopper, TriangleAlert } from 'lucide-react';
import { api, useFetch } from './api.js';
import { Avatar, SubjectTag, dayAfter, fmtTime, longDate, useToast } from './ui.jsx';

export const useNow = () => useFetch('/api/attendance/now', { poll: 5000 });
const first = (n) => n.split(' ')[0];

// ---------- confetti burst when a student checks in ----------
export function Confetti({ fire }) {
  const bits = useMemo(() => Array.from({ length: 30 }, (_, i) => ({ i, x: Math.random() * 200 - 100, y: -(60 + Math.random() * 160), r: Math.random() * 540 - 270, c: ['#ffd84d', '#4fc3c3', '#ff7a59', '#9b8cff', '#6fd69b'][i % 5] })), [fire]);
  if (!fire) return null;
  return <div className="confetti" aria-hidden="true" key={fire}>{bits.map((b) => <i key={b.i} style={{ '--x': b.x + 'px', '--y': b.y + 'px', '--r': b.r + 'deg', background: b.c }} />)}</div>;
}

const slotRange = (slot, nowIso) => {
  const mk = (t) => { const d = new Date(nowIso); d.setHours(+t.slice(0, 2), +t.slice(3), 0, 0); return d; };
  return { start: mk(slot.start), end: mk(slot.end) };
};
function Progress({ start, end, now }) {
  const pct = Math.min(100, Math.max(0, ((new Date(now) - new Date(start)) / (new Date(end) - new Date(start))) * 100));
  return <div className="progress" role="img" aria-label={`${Math.round(pct)} % de la séance écoulée`}><i style={{ width: pct + '%' }} /></div>;
}

// ---------- holidays: weather ambience (wind + rain) ----------
export const useHoliday = () => useFetch('/api/holidays', { poll: 300000 });

export function Weather() {
  const drops = useMemo(() => Array.from({ length: 70 }, (_, i) => ({ i, l: Math.random() * 115 - 5, d: Math.random() * 2, t: 0.7 + Math.random() * 0.7, h: 14 + Math.random() * 20 })), []);
  const gusts = useMemo(() => Array.from({ length: 6 }, (_, i) => ({ i, t: 8 + Math.random() * 80, d: Math.random() * 7, w: 120 + Math.random() * 200 })), []);
  return (
    <div className="weather" aria-hidden="true">
      {gusts.map((g) => <b key={g.i} style={{ top: g.t + '%', width: g.w, animationDelay: g.d + 's' }} />)}
      {drops.map((d) => <i key={d.i} style={{ left: d.l + '%', height: d.h, animationDuration: d.t + 's', animationDelay: d.d + 's' }} />)}
    </div>
  );
}

// banner + weather overlay + on/off switch, shown only while a holiday is running
export function HolidayLayer() {
  const { data } = useHoliday();
  const [on, setOn] = useState(() => localStorage.getItem('weather') !== 'off');
  // le bouton « Arrêter le vent et la pluie » est dans le bandeau rouge d'alerte
  useEffect(() => { const f = () => setOn(localStorage.getItem('weather') !== 'off'); window.addEventListener('weather-fx', f); return () => window.removeEventListener('weather-fx', f); }, []);
  const h = data?.current;
  if (!h) return null;
  const storm = !!h.weather; // la pluie et le vent ne s'affichent que si la météo est grave
  if (storm) return on ? <Weather /> : null; // alerte météo : seul le bandeau rouge s'affiche
  const toggle = () => { setOn(!on); localStorage.setItem('weather', on ? 'off' : 'on'); };
  return (
    <>
      <div className="holiday-banner" role="status">
        <strong>{h.weather ? <><CloudLightning size={16} /> Cours suspendus</> : <><PartyPopper size={16} /> Bonnes vacances !</>}</strong>
        <span>{h.name} · reprise le {dayAfter(h.to)}</span>
        {storm && <button className="btn ghost sm" onClick={toggle} aria-pressed={on}>{on ? 'Arrêter le vent et la pluie' : 'Vent et pluie'}</button>}
      </div>
      {storm && on && <Weather />}
    </>
  );
}

// ---------- the hero: "what is happening now" ----------
export function NowCard({ user, go, onChange }) {
  const toast = useToast();
  const { data, reload } = useNow();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [boom, setBoom] = useState(0);
  const isProf = user.role === 'prof';
  if (!data) return <section className="hero"><p>Lecture de votre emploi du temps…</p></section>;
  const { slot, session, next, holiday } = data;

  if (holiday) {
    return (
      <section className="hero holiday">
        <div className="hero-top"><span className="onair"><i />Jour libre</span><span className="clock">{fmtTime(data.now)}</span></div>
        <h2>{holiday.weather ? 'Cours suspendus' : 'Bonnes vacances !'}</h2>
        <p className="hero-meta">{holiday.name} · du {longDate(holiday.from)} au {longDate(holiday.to)}</p>
        <p>Ni séance ni pointage. Reprise des cours le {dayAfter(holiday.to)}. {holiday.weather ? 'Restez à l’abri.' : 'Reposez-vous bien.'}</p>
      </section>
    );
  }
  const subject = session?.subject || slot?.subject;
  const range = session ? { start: session.startAt, end: session.endAt } : slot ? slotRange(slot, data.now) : null;

  const checkIn = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api('/api/attendance/checkin', { method: 'POST', body: { sessionId: session.id, code } });
      setBoom(Date.now()); setCode('');
      toast(r.status === 'late' ? 'Présence enregistrée – en retard.' : 'Présence enregistrée. Bonne séance !');
      reload(); onChange?.();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  let body;
  if (session && !isProf) {
    const done = session.myStatus && session.myStatus !== 'absent';
    body = done ? (
      <div className="hero-done"><span className="stamp">{session.myStatus === 'late' ? 'En retard' : 'Présent'}</span><p>Vous avez pointé à <strong>{fmtTime(session.myTime)}</strong>. À la prochaine séance.</p></div>
    ) : !session.canCheckIn ? (
      <p>Cette séance commence à <strong>{fmtTime(session.startAt)}</strong>. Le pointage ouvre à <strong>{fmtTime(session.opensAt)}</strong>.</p>
    ) : (
      <div className="hero-action">
        <p>Votre enseignant a ouvert l’appel. Êtes-vous dans la salle ?</p>
        {session.requireCode && <input className="code-input" inputMode="numeric" maxLength="6" placeholder="Code" aria-label="Code à 6 chiffres affiché au tableau" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}
        <button className="btn hl big ctx-checkin" onClick={checkIn} disabled={busy || (session.requireCode && code.length !== 6)}>{busy ? 'Pointage…' : 'Je suis là'}</button>
        {err && <p className="hero-err" role="alert">{err}</p>}
      </div>
    );
  } else if (session && isProf) {
    body = (
      <div className="hero-action">
        <p><strong>{session.counts.present + session.counts.late}</strong> étudiants présents sur {session.total}.</p>
        <button className="btn hl big" onClick={() => go('attendance')}>Ouvrir la classe en direct</button>
      </div>
    );
  } else if (slot) {
    body = isProf ? (
      <div className="hero-action"><p>Cette séance est en cours, mais l’appel n’a pas commencé.</p><button className="btn hl big" onClick={() => go('attendance')}>Faire l’appel</button></div>
    ) : <p>Cette séance est en cours. Le pointage s’ouvre quand votre enseignant lance l’appel. Cette carte se met à jour toute seule.</p>;
  } else {
    body = <p>Pas de séance pour le moment.{next ? ` Prochaine : ${next.subject.name}, ${next.inDays === 0 ? 'aujourd’hui' : next.inDays === 1 ? 'demain' : ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][next.day]} à ${next.start}, salle ${next.room}.` : ''}</p>;
  }

  return (
    <section className={'hero' + (session || slot ? ' live' : '')}>
      <Confetti fire={boom} />
      <div className="hero-top">
        <span className="onair"><i />{session ? 'Appel ouvert' : slot ? 'En séance' : 'Temps libre'}</span>
        <span className="clock">{fmtTime(data.now)}</span>
      </div>
      {subject ? (
        <>
          <h2>{subject.name}</h2>
          <p className="hero-meta">{range && `${fmtTime(range.start)}–${fmtTime(range.end)}`}{slot ? ` · ${slot.type} · salle ${slot.room}` : session?.room ? ` · salle ${session.room}` : ''}{slot?.change?.kind === 'room' && <b className="moved"> · salle changée (au lieu de {slot.originalRoom})</b>}</p>
          {range && <Progress start={range.start} end={range.end} now={data.now} />}
        </>
      ) : <h2>Aucun cours en salle</h2>}
      {body}
    </section>
  );
}

// ---------- teacher: classroom seat map ----------
export function SeatMap({ session, students, picked }) {
  return (
    <div className="seatmap" role="list" aria-label="Salle de classe">
      {students.map((st) => {
        const status = session.records[st.id], t = session.times?.[st.id];
        return (
          <div key={st.id} role="listitem" className={`desk ${status}${picked === st.id ? ' pick' : ''}`}>
            <Avatar user={st} size={34} />
            <strong>{first(st.name)}</strong>
            <small>{status === 'absent' ? 'Absent' : `${status === 'late' ? 'Retard' : 'Là'} ${t ? fmtTime(t) : ''}`}</small>
          </div>
        );
      })}
    </div>
  );
}

export function PresentList({ session, students }) {
  const here = students.filter((s) => session.records[s.id] !== 'absent').sort((a, b) => (session.times?.[a.id] || '').localeCompare(session.times?.[b.id] || ''));
  const away = students.filter((s) => session.records[s.id] === 'absent');
  return (
    <div>
      <h3>Présents ({here.length})</h3>
      {here.length === 0 ? <p className="muted">Personne pour l’instant. Les noms apparaissent au fur et à mesure des pointages.</p> : (
        <ol className="plain arrivals">{here.map((s) => <li key={s.id}><Avatar user={s} size={28} /><span>{s.name}</span><small>{session.times?.[s.id] ? fmtTime(session.times[s.id]) : '–'}{session.records[s.id] === 'late' ? ' · en retard' : ''}</small></li>)}</ol>
      )}
      {away.length > 0 && <p className="muted away">Manquent encore : {away.map((s) => first(s.name)).join(', ')}</p>}
    </div>
  );
}

// ---------- teacher: random student picker + random teams ----------
const shuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

export function RandomTools({ pool, onPick }) {
  const [display, setDisplay] = useState(null);
  const [result, setResult] = useState(null);
  const [done, setDone] = useState([]);
  const [spin, setSpin] = useState(false);
  const [size, setSize] = useState(2);
  const [teams, setTeams] = useState(null);
  const timer = useRef();
  useEffect(() => () => clearInterval(timer.current), []);

  const pick = () => {
    let cand = pool.filter((s) => !done.includes(s.id));
    if (!cand.length) { cand = pool; setDone([]); }
    if (!cand.length) return;
    const winner = cand[Math.floor(Math.random() * cand.length)];
    setSpin(true); setResult(null);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let n = 0;
    timer.current = setInterval(() => {
      const s = pool[Math.floor(Math.random() * pool.length)];
      setDisplay(s); onPick(s.id);
      if (++n > (reduce ? 1 : 18)) { clearInterval(timer.current); setDisplay(winner); setResult(winner); setSpin(false); setDone((d) => [...d, winner.id]); onPick(winner.id); }
    }, 90);
  };
  const makeTeams = () => {
    const sh = shuffle(pool), count = Math.max(1, Math.ceil(sh.length / size)), out = Array.from({ length: count }, () => []);
    sh.forEach((s, i) => out[i % count].push(s));
    setTeams(out);
  };
  const left = pool.filter((s) => !done.includes(s.id)).length;

  return (
    <div className="stack random">
      <div>
        <h3>Étudiant au hasard</h3>
        <div className={'wheel' + (spin ? ' spin' : '') + (result ? ' won' : '')} aria-live="polite">{display ? display.name : 'Qui sera-ce ?'}</div>
        <div className="row wrap">
          <button className="btn primary" onClick={pick} disabled={spin || pool.length === 0}>{result ? 'Tirer un autre' : 'Tirer un étudiant'}</button>
          {done.length > 0 && <button className="btn ghost sm" onClick={() => { setDone([]); setResult(null); setDisplay(null); onPick(null); }}>Recommencer</button>}
        </div>
        <small>{pool.length === 0 ? 'Seuls les étudiants présents peuvent être tirés.' : `Tirage parmi les présents, personne deux fois avant que tout le monde soit passé (${left} restants).`}</small>
      </div>
      <div>
        <h3>Équipes au hasard</h3>
        <div className="row">
          <label className="field inline"><span>Étudiants par équipe</span><select value={size} onChange={(e) => setSize(+e.target.value)}>{[2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label>
          <button className="btn ghost" onClick={makeTeams} disabled={pool.length < 2}>{teams ? 'Mélanger à nouveau' : 'Former les équipes'}</button>
        </div>
        {teams && <div className="teams">{teams.map((t, i) => <div key={i} className="team"><strong>Équipe {i + 1}</strong>{t.map((s) => <span key={s.id}>{s.name}</span>)}</div>)}</div>}
      </div>
    </div>
  );
}

// ---------- arrival timeline (minutes after the session started) ----------
export function ArrivalChart({ session }) {
  const buckets = Array.from({ length: 6 }, () => 0);
  Object.entries(session.times || {}).forEach(([id, t]) => {
    if (session.records[id] === 'absent') return;
    const m = Math.max(0, Math.floor((new Date(t) - new Date(session.startAt || session.createdAt)) / 60000));
    buckets[Math.min(5, Math.floor(m / 2))]++;
  });
  const max = Math.max(1, ...buckets);
  return (
    <div>
      <h3>Arrivées</h3>
      <div className="bars" role="img" aria-label={'Arrivées par tranche de 2 minutes : ' + buckets.join(', ')}>
        {buckets.map((b, i) => <div key={i}><i style={{ height: (b / max) * 100 + '%' }} /><b>{b}</b><small>{i * 2}–{i * 2 + 2}′{i === 5 ? '+' : ''}</small></div>)}
      </div>
    </div>
  );
}

// ---------- statistics tab ----------
export function Stats() {
  const { data, loading } = useFetch('/api/attendance/stats');
  if (loading && !data) return <p className="muted">Calcul des statistiques…</p>;
  if (!data || data.sessions === 0) return <div className="empty"><strong>Pas encore de données</strong><p>Les statistiques apparaissent après votre première séance fermée.</p></div>;
  const worst = data.perStudent.filter((p) => p.sessions > 0);
  return (
    <div className="grid two">
      <section className="card">
        <h2>Présence globale</h2>
        <div className="donut-wrap">
          <div className="donut" style={{ '--p': data.overall }} role="img" aria-label={`${data.overall} % de présence globale`}><strong>{data.overall} %</strong></div>
          <p className="muted">sur {data.sessions} séances fermées</p>
        </div>
        <h3>Par matière</h3>
        <ul className="plain">{data.perSubject.map((p) => (
          <li key={p.subject.id} className="rate-row"><SubjectTag subject={p.subject} /><div className="meter"><i className={p.rate !== null && p.rate < 75 ? 'low' : ''} style={{ width: (p.rate ?? 0) + '%' }} /></div><strong>{p.rate ?? '–'}{p.rate !== null && '%'}</strong></li>
        ))}</ul>
      </section>
      <section className="card">
        <h2>Dernières séances</h2>
        <div className="bars tall">{data.trend.map((t) => <div key={t.id}><i style={{ height: t.rate + '%', background: t.subject.color }} /><b>{t.rate}%</b><small>{new Date(t.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</small></div>)}</div>
        <h3>Étudiants à suivre</h3>
        <table className="table"><thead><tr><th>Étudiant</th><th>Absences</th><th>Retards</th><th>Taux</th></tr></thead>
          <tbody>{worst.map((p) => <tr key={p.student.id}><td>{p.student.name}</td><td>{p.absent}</td><td>{p.late}</td><td className={p.rate < 75 ? 'warn-text' : ''}>{p.rate}%{p.rate < 75 && <> <TriangleAlert size={14} aria-label="Taux faible" /></>}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}
