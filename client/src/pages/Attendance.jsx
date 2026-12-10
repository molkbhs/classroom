import { useEffect, useState } from 'react';
import { FlaskConical, KeyRound, Play, RotateCcw, Clock } from 'lucide-react';
import { SessionCard } from './Home.jsx';
import { api, useFetch } from '../api.js';
import { Empty, ErrorBox, Field, Loading, SubjectTag, fmtDate, fmtTime, useToast } from '../ui.jsx';
import { ArrivalChart, NowCard, PresentList, RandomTools, SeatMap, Stats, useNow } from '../live.jsx';

const LABEL = { present: 'Présent', late: 'En retard', absent: 'Absent', pending: 'En cours' };

function useCountdown(iso) {
  const [left, setLeft] = useState(() => Math.max(0, new Date(iso) - Date.now()));
  useEffect(() => { const id = setInterval(() => setLeft(Math.max(0, new Date(iso) - Date.now())), 1000); return () => clearInterval(id); }, [iso]);
  const s = Math.floor(left / 1000);
  return { left, text: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` };
}

// ================= simulation (étudiant) =================
// Séance fictive, sur cet écran uniquement : rien n'est enregistré sur le serveur.
const newCode = () => String(Math.floor(100000 + Math.random() * 900000));
function makeSim(subject, { requireCode, late }) {
  const now = Date.now(), startAt = new Date(now - (late ? 8 : 1) * 60000);
  return { subject: subject || { name: 'Cours simulé', color: '#5A6B7A' }, requireCode, code: newCode(), startAt: startAt.toISOString(), endAt: new Date(startAt.getTime() + 90 * 60000).toISOString(), status: null, time: null };
}
// pointage simulé : en retard au-delà de 5 min après le début (même règle que le serveur)
const simCheck = (sim) => ({ ...sim, status: Date.now() - new Date(sim.startAt) > 5 * 60000 ? 'late' : 'present', time: new Date().toISOString() });

function SimSession({ sim, setSim, toast }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const check = (e) => {
    e?.preventDefault(); setErr('');
    if (sim.requireCode && code !== sim.code) { setErr('Code incorrect. Vérifiez le code affiché au tableau.'); return; }
    const next = simCheck(sim); setSim(next); setCode('');
    toast(next.status === 'late' ? 'Simulation : présence enregistrée – en retard.' : 'Simulation : présence enregistrée.');
  };
  return (
    <section className="hero live sim-hero" aria-label="Séance simulée">
      <div className="hero-top"><span className="onair"><i />Séance simulée</span><span className="clock">{fmtTime(sim.startAt)}–{fmtTime(sim.endAt)}</span></div>
      <h2>{sim.subject.name}</h2>
      {sim.status ? (
        <div className="hero-done"><span className="stamp">{sim.status === 'late' ? 'En retard' : 'Présent'}</span><p>Vous avez pointé à <strong>{fmtTime(sim.time)}</strong> (simulation).</p></div>
      ) : (
        <form className="hero-action" onSubmit={check}>
          <p>Votre enseignant a ouvert l’appel{sim.requireCode ? ' avec un code' : ''}. Êtes-vous dans la salle ?</p>
          {sim.requireCode && <>
            <p className="sim-board">Code affiché au tableau : <strong>{sim.code}</strong></p>
            <input className="code-input" inputMode="numeric" maxLength="6" placeholder="Code" aria-label="Code à 6 chiffres affiché au tableau" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </>}
          <button className="btn hl big" disabled={sim.requireCode && code.length !== 6}>{sim.requireCode ? 'Pointer' : 'Je suis là'}</button>
          {err && <p className="hero-err" role="alert">{err}</p>}
        </form>
      )}
    </section>
  );
}

function StudentSimPanel({ subjects, sim, setSim }) {
  const [late, setLate] = useState(false);
  const subject = subjects?.[0]?.subject;
  const start = (requireCode) => setSim(makeSim(subject, { requireCode, late }));
  return (
    <details className="card sim-card" open={!!sim}>
      <summary><FlaskConical size={16} /> Simuler une séance</summary>
      <p className="muted">Testez le pointage sans vraie séance : rien n’est enregistré sur le serveur.</p>
      <div className="row wrap">
        <button className="btn primary sm" onClick={() => start(false)}><Play size={14} /> L’enseignant commence la séance</button>
        <button className="btn ghost sm" onClick={() => start(true)}><KeyRound size={14} /> Séance avec code à entrer</button>
        <label className="check"><input type="checkbox" checked={late} onChange={(e) => setLate(e.target.checked)} /> <Clock size={14} /> J’arrive en retard (séance commencée il y a 8 min)</label>
      </div>
      {sim && <button className="btn ghost sm" onClick={() => setSim(null)}><RotateCcw size={14} /> Arrêter la simulation</button>}
    </details>
  );
}

// ================= student =================
function StudentView({ user, go }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch('/api/attendance/me');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState(null);
  const [sim, setSim] = useState(null); // séance simulée
  const manual = async (e) => {
    e.preventDefault(); setMsg(null);
    if (sim && !sim.status && code === sim.code) { // le code de la séance simulée est accepté ici aussi
      const next = simCheck(sim); setSim(next); setCode('');
      setMsg({ ok: true, text: `Simulation : pointé « ${LABEL[next.status]} » en ${sim.subject.name}.` }); return;
    }
    try { const r = await api('/api/attendance/checkin', { method: 'POST', body: { code } }); setMsg({ ok: true, text: `Pointé « ${LABEL[r.status]} » en ${r.subject.name}.` }); toast('Présence enregistrée.'); setCode(''); reload(); }
    catch (x) { setMsg({ ok: false, text: x.message }); }
  };
  const done = (data?.history || []).filter((h) => h.status !== 'pending');
  let streak = 0; for (const h of done) { if (h.status === 'absent') break; streak++; }

  return (
    <div className="stack">
      {sim ? <SimSession sim={sim} setSim={setSim} toast={toast} /> : <NowCard user={user} go={go} onChange={reload} />}
      <StudentSimPanel subjects={data?.perSubject} sim={sim} setSim={setSim} />
      <details className="card fallback">
        <summary>Mon enseignant m’a donné un code</summary>
        <form className="row wrap" onSubmit={manual}>
          <Field label="Code à 6 chiffres"><input inputMode="numeric" maxLength="6" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
          <button className="btn primary ctx-checkin" disabled={code.length !== 6}>Pointer</button>
        </form>
        {msg && <p className={msg.ok ? 'ok-text' : 'inline-error'} role="status">{msg.text}</p>}
      </details>

      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data ? <Loading /> : data && (
        <div className="grid two">
          <section className="card">
            <div className="row between"><h2>Présence par matière</h2><span className="pill streak">{streak} d’affilée</span></div>
            <ul className="plain">
              {data.perSubject.map((p) => (
                <li key={p.subject.id} className="rate-row">
                  <SubjectTag subject={p.subject} />
                  <div className="meter" role="img" aria-label={p.rate === null ? 'Aucune séance' : `${p.rate} % de présence`}><i className={p.rate !== null && p.rate < 75 ? 'low' : ''} style={{ width: (p.rate ?? 0) + '%' }} /></div>
                  <strong>{p.rate === null ? '–' : p.rate + '%'}</strong>
                  <small>{p.attended}/{p.total} séances{p.late ? ` · ${p.late} en retard` : ''}</small>
                  {p.rate !== null && p.rate < 75 && <small className="warn-text">Moins de 75 % : parlez-en à votre enseignant</small>}
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <h2>Historique</h2>
            {data.history.length === 0 ? <Empty title="Aucune séance">Vos pointages apparaîtront ici.</Empty> : (
              <ul className="plain">{data.history.map((h) => (
                <li key={h.id} className="hist-row"><SubjectTag subject={h.subject} /><span>{fmtDate(h.createdAt)}, {fmtTime(h.createdAt)}</span><span className={'status s-' + h.status}>{LABEL[h.status]}</span></li>
              ))}</ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

// ================= teacher =================
function Board({ s, onClose, onExtend }) {
  const { left, text } = useCountdown(s.expiresAt);
  const startsIn = new Date(s.startAt) - Date.now();
  return (
    <section className="slate board" aria-label="Pointage en direct">
      <p>{s.subject.name} · {fmtTime(s.startAt)}–{fmtTime(s.endAt)}</p>
      {s.requireCode ? (
        <div className="code" aria-label={'Code ' + s.code.split('').join(' ')}>{s.code.split('').map((c, i) => <span key={i}>{c}</span>)}</div>
      ) : <p className="big-msg">Les étudiants appuient sur « Je suis là » sur leur écran</p>}
      <p className="timer">{left <= 0 ? 'Séance terminée' : startsIn > 0 ? `La séance commence à ${fmtTime(s.startAt)} · pointage ouvert 10 min avant` : `Fin de la séance dans ${text}`} · {s.counts.present + s.counts.late}/{Object.keys(s.records).length} présents</p>
      <div className="row wrap"><button className="btn hl" onClick={onClose}>Fermer la séance</button><button className="btn ghost" onClick={onExtend}>+10 min</button></div>
    </section>
  );
}

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function StartCard({ subjects, slot, holiday, onStart }) {
  const [subjectId, setSubjectId] = useState('');
  const [requireCode, setRequireCode] = useState(false);
  const [start, setStart] = useState(hhmm(new Date()));
  const [end, setEnd] = useState(hhmm(new Date(Date.now() + 90 * 60000)));
  useEffect(() => {
    setSubjectId(slot?.subjectId || subjects[0]?.id || '');
    if (slot) { setStart(slot.start); setEnd(slot.end); } // defaults come from the timetable, but you can change them
  }, [slot?.id, subjects.length]);
  if (holiday) return <Empty title="Jour libre">{holiday.name} : aucune séance ne peut commencer.</Empty>;
  const invalid = !(end > start);
  return (
    <section className="card start">
      <h2>{slot ? `Séance en cours : ${slot.subject.name}` : 'Démarrer une séance'}</h2>
      <p className="muted">{slot ? `Prévu de ${slot.start} à ${slot.end} · ${slot.type} · salle ${slot.room}.` : 'Rien n’est prévu à cette heure. Vous pouvez quand même ouvrir l’appel pour une de vos matières.'} Indiquez le début et la fin réels : les étudiants peuvent pointer 10 minutes avant le début et jusqu’à la fin ; au-delà de 5 minutes, ils sont notés en retard.</p>
      <div className="row wrap">
        <Field label="Matière"><select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Début"><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Fin"><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={requireCode} onChange={(e) => setRequireCode(e.target.checked)} /> Exiger aussi un code (empêche de pointer hors de la salle)</label>
      {invalid && <p className="inline-error" role="alert">L’heure de fin doit être après l’heure de début.</p>}
      <button className="btn primary big ctx-start" onClick={() => onStart(subjectId, requireCode, start, end)} disabled={!subjectId || invalid}>Ouvrir l’appel</button>
    </section>
  );
}

function Roster({ s, students, reload }) {
  const toast = useToast();
  const set = async (studentId, status) => { try { await api(`/api/attendance/sessions/${s.id}/records`, { method: 'PUT', body: { studentId, status } }); reload(); } catch (x) { toast(x.message, { type: 'err' }); } };
  const csv = () => {
    const rows = [['Étudiant', 'Statut', 'Heure'], ...students.map((st) => [st.name, LABEL[s.records[st.id]], s.times?.[st.id] ? fmtTime(s.times[st.id]) : ''])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }));
    a.download = `presence-${s.subject.name.replace(/\s+/g, '-')}-${s.createdAt.slice(0, 10)}.csv`; a.click();
  };
  return (
    <div>
      <ul className="plain roster">{students.map((st) => (
        <li key={st.id}><span>{st.name}</span>
          <div className="seg" role="group" aria-label={`Statut de ${st.name}`}>
            {['present', 'late', 'absent'].map((v) => <button key={v} className={s.records[st.id] === v ? 'on ' + v : ''} aria-pressed={s.records[st.id] === v} onClick={() => set(st.id, v)}>{LABEL[v]}</button>)}
          </div></li>
      ))}</ul>
      <div className="row end"><button className="btn ghost sm" onClick={csv}>Exporter en CSV</button></div>
    </div>
  );
}

function ProfView({ user, go }) {
  const toast = useToast();
  const [tab, setTab] = useState('live');
  const [picked, setPicked] = useState(null);
  const [sel, setSel] = useState(null);
  const sessions = useFetch('/api/attendance/sessions', { poll: 3000 }); // live: updates as students check in
  const subjects = useFetch('/api/subjects');
  const students = useFetch('/api/students');
  const now = useNow();
  const ssim = useFetch('/api/session-sim', { poll: 15000 });
  if (sessions.loading && !sessions.data) return <Loading />;
  if (sessions.error && !sessions.data) return <ErrorBox message={sessions.error} onRetry={sessions.reload} />;

  const list = sessions.data || [];
  const mine = (subjects.data || []).filter((s) => s.profId === user.id);
  const open = list.find((s) => s.open);
  const shown = list.find((s) => s.id === sel) || list[0];
  const sts = students.data || [];

  const start = async (subjectId, requireCode, start, end) => {
    try { await api('/api/attendance/sessions', { method: 'POST', body: { subjectId, requireCode, start, end } }); sessions.reload(); now.reload(); toast('L’appel est ouvert. Les étudiants peuvent pointer.'); }
    catch (x) { toast(x.message, { type: 'err' }); }
  };
  const close = async (s) => { await api(`/api/attendance/sessions/${s.id}/close`, { method: 'POST' }); sessions.reload(); now.reload(); setPicked(null); toast('Séance fermée.'); };
  const pool = open ? sts.filter((s) => open.records[s.id] !== 'absent') : [];

  return (
    <div className="stack">
      <div className="tabs" role="tablist">
        {[['live', 'Classe en direct'], ['stats', 'Statistiques'], ['history', 'Séances et corrections']].map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}
      </div>

      {tab === 'live' && (open ? (
        <>
          <Board s={open} onClose={() => close(open)} onExtend={async () => { await api(`/api/attendance/sessions/${open.id}/extend`, { method: 'POST', body: { minutes: 10 } }); sessions.reload(); toast('Séance prolongée de 10 minutes.'); }} />
          <div className="grid two">
            <section className="card"><h2>Salle de classe</h2><SeatMap session={open} students={sts} picked={picked} /><ArrivalChart session={open} /></section>
            <section className="card stack"><PresentList session={open} students={sts} /><RandomTools pool={pool} onPick={setPicked} /></section>
          </div>
        </>
      ) : <StartCard subjects={mine} slot={now.data?.slot} holiday={now.data?.holiday} onStart={start} />)}
      {tab === 'live' && <SessionCard sim={ssim} />}

      {tab === 'stats' && <Stats />}

      {tab === 'history' && (
        <div className="grid two">
          <section className="card">
            <h2>Séances</h2>
            {list.length === 0 ? <Empty title="Aucune séance">Démarrez une séance pour faire l’appel.</Empty> : (
              <ul className="plain">{list.map((s) => (
                <li key={s.id}><button className={'listbtn' + (shown?.id === s.id ? ' on' : '')} onClick={() => setSel(s.id)} aria-pressed={shown?.id === s.id}>
                  <strong>{s.subject.name}</strong><small>{fmtDate(s.createdAt)}, {fmtTime(s.createdAt)} · {s.counts.present + s.counts.late}/{Object.keys(s.records).length} présents{s.open ? ' · en cours' : ''}</small>
                </button></li>
              ))}</ul>
            )}
          </section>
          <section className="card">
            <h2>{shown ? `${shown.subject.name} · ${fmtDate(shown.createdAt)}` : 'Liste d’appel'}</h2>
            {shown && sts.length ? <Roster s={shown} students={sts} reload={sessions.reload} /> : <Empty title="Choisissez une séance">Sélectionnez une séance pour vérifier ou corriger les présences.</Empty>}
          </section>
        </div>
      )}
    </div>
  );
}

export default function Attendance({ user, go }) {
  return user.role === 'prof' ? <ProfView user={user} go={go} /> : <StudentView user={user} go={go} />;
}
