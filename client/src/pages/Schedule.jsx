import { useState } from 'react';
import { CloudLightning, PartyPopper, TreePalm } from 'lucide-react';
import { api, useFetch } from '../api.js';
import { Confirm, DAYS, Empty, ErrorBox, Field, Loading, Modal, dayAfter, holidayFor, longDate, useToast, weekDates, ymd } from '../ui.jsx';

const TYPES = ['Cours', 'TD', 'TP'];
const pad = (n) => String(n).padStart(2, '0');

// Export the week as a recurring .ics file (Google / Apple / Outlook calendar)
function exportIcs(slots) {
  const code = ['', 'MO', 'TU', 'WE', 'TH', 'FR'];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Smart Classroom//EN'];
  slots.forEach((s) => {
    const d = new Date(); d.setDate(d.getDate() + ((s.day - d.getDay() + 7) % 7));
    const ymd = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    lines.push('BEGIN:VEVENT', `UID:${s.id}@smart-classroom`, `DTSTART:${ymd}T${s.start.replace(':', '')}00`, `DTEND:${ymd}T${s.end.replace(':', '')}00`,
      `RRULE:FREQ=WEEKLY;BYDAY=${code[s.day]}`, `SUMMARY:${s.subject.name} (${s.type})`, `LOCATION:Salle ${s.room}`, 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  a.download = 'timetable.ics'; a.click();
}

function AddSlot({ subjects, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ subjectId: subjects[0]?.id, day: 1, start: '08:30', end: '10:00', room: '', type: 'Cours' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try { await api('/api/schedule', { method: 'POST', body: f }); toast('Cours ajouté. Les étudiants sont notifiés.'); onSaved(); onClose(); } catch (x) { setErr(x.message); }
  };
  return (
    <Modal title="Ajouter un cours" onClose={onClose}>
      <form onSubmit={save} className="stack">
        <Field label="Matière"><select value={f.subjectId} onChange={set('subjectId')}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <div className="row wrap">
          <Field label="Jour"><select value={f.day} onChange={set('day')}>{[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}</select></Field>
          <Field label="Type"><select value={f.type} onChange={set('type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        </div>
        <div className="row wrap">
          <Field label="Début"><input type="time" value={f.start} onChange={set('start')} required /></Field>
          <Field label="Fin"><input type="time" value={f.end} onChange={set('end')} required /></Field>
          <Field label="Salle"><input value={f.room} onChange={set('room')} placeholder="B12" required /></Field>
        </div>
        {err && <p className="inline-error" role="alert">{err}</p>}
        <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn primary">Ajouter le cours</button></div>
      </form>
    </Modal>
  );
}

function AddHoliday({ onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ name: '', from: '', to: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try { await api('/api/holidays', { method: 'POST', body: f }); toast('Jours libres ajoutés.'); onSaved(); onClose(); } catch (x) { setErr(x.message); }
  };
  return (
    <Modal title="Ajouter des jours libres / vacances" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Nom"><input value={f.name} onChange={set('name')} placeholder="Vacances d’hiver, jour férié…" required /></Field>
        <div className="row wrap">
          <Field label="Premier jour"><input type="date" value={f.from} onChange={set('from')} required /></Field>
          <Field label="Dernier jour"><input type="date" value={f.to} onChange={set('to')} required /></Field>
        </div>
        {err && <p className="inline-error" role="alert">{err}</p>}
        <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn primary">Ajouter</button></div>
      </form>
    </Modal>
  );
}

export default function Schedule({ user }) {
  const toast = useToast();
  const isProf = user.role === 'prof';
  const sched = useFetch('/api/schedule');
  const subjects = useFetch('/api/subjects');
  const [adding, setAdding] = useState(false);
  const [del, setDel] = useState(null);
  const [only, setOnly] = useState(isProf);
  const [week, setWeek] = useState(0);
  const hol = useFetch('/api/holidays');
  const ssim = useFetch('/api/session-sim', { poll: 30000 });
  const [addingH, setAddingH] = useState(false);
  if (sched.loading && !sched.data) return <Loading />;
  if (sched.error) return <ErrorBox message={sched.error} onRetry={sched.reload} />;

  const mine = (subjects.data || []).filter((s) => s.profId === user.id);
  const slots = sched.data.filter((s) => !only || mine.some((m) => m.id === s.subjectId));
  const now = new Date(); const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const current = hol.data?.current;
  const dates = weekDates(week);
  const todayStr = ymd(now);
  const fmt = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const removeH = async (h) => { await api('/api/holidays/' + h.id, { method: 'DELETE' }); hol.reload(); toast('Jours libres retirés.'); };
  const remove = async (s) => { await api('/api/schedule/' + s.id, { method: 'DELETE' }); sched.reload(); toast('Cours retiré.'); };
  const freeDays = dates.filter((d) => holidayFor(hol.data?.list, ymd(d))).length;

  return (
    <div className="stack">
      <div className="toolbar">
        <div className="row week-nav">
          <button className="btn ghost sm" onClick={() => setWeek(week - 1)} aria-label="Semaine précédente">◀</button>
          <strong>Semaine du {fmt(dates[0])} au {fmt(dates[4])}</strong>
          <button className="btn ghost sm" onClick={() => setWeek(week + 1)} aria-label="Semaine suivante">▶</button>
          {week !== 0 && <button className="btn ghost sm" onClick={() => setWeek(0)}>Cette semaine</button>}
        </div>
        {isProf && <label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Seulement mes cours</label>}
        <span className="spacer" />
        <button className="btn ghost" onClick={() => exportIcs(slots)} disabled={!slots.length}>Ajouter à mon agenda (.ics)</button>
        {isProf && <button className="btn ghost" onClick={() => setAddingH(true)}>Ajouter des jours libres</button>}
        {isProf && <button className="btn primary" onClick={() => setAdding(true)}>Ajouter un cours</button>}
      </div>
      {current && !current.weather && week === 0 && <div className="card holiday-card"><strong><PartyPopper size={16} /> Bonnes vacances !</strong> {current.name}. Reprise des cours le {dayAfter(current.to)}.</div>}
      {freeDays > 0 && !(current && week === 0) && <p className="muted">{freeDays === 5 ? 'Toute la semaine est libre.' : `${freeDays} jour${freeDays > 1 ? 's' : ''} libre${freeDays > 1 ? 's' : ''} cette semaine.`}</p>}
      {slots.length === 0 ? <Empty title="Aucun cours">{isProf ? 'Utilisez « Ajouter un cours » pour construire l’emploi du temps.' : 'Votre emploi du temps apparaîtra quand les enseignants auront ajouté des cours.'}</Empty> : (
        <div className="week">
          {dates.map((date, i) => {
            const d = i + 1, ds = ymd(date), off = holidayFor(hol.data?.list, ds), isToday = ds === todayStr && !off;
            return (
              <section key={d} className={'day' + (isToday ? ' today' : '') + (off ? ' off' : '')} aria-label={`${DAYS[d]} ${fmt(date)}${off ? ', jour libre' : ''}`}>
                <h2>{DAYS[d]} <small>{fmt(date)}</small>{isToday && <span className="today-badge">Aujourd’hui</span>}</h2>
                {off ? (
                  <div className="free-day"><span aria-hidden="true">{off.weather ? <CloudLightning size={28} strokeWidth={1.5} /> : <TreePalm size={28} strokeWidth={1.5} />}</span><strong>Jour libre</strong><small>{off.name}</small></div>
                ) : (
                  <>
                    {slots.filter((s) => s.day === d).sort((a, b) => a.start.localeCompare(b.start)).map((s) => {
                      const absent = ssim.data?.mode === 'absent' && ssim.data.slotId === s.id && ssim.data.date === ds;
                      const live = isToday && !absent && s.start <= hhmm && hhmm < s.end;
                      return (
                        <div key={s.id} className={'slot' + (live ? ' live' : '') + (absent ? ' is-absent' : '')} style={{ '--c': s.subject.color }}>
                          <strong>{s.start}–{s.end}</strong>
                          <span>{s.subject.name}</span>
                          <small>{s.type} · salle {s.room}{live && ' · en cours'}</small>
                          {absent && <b className="absent-tag">Enseignant absent</b>}
                          {isProf && mine.some((m) => m.id === s.subjectId) && <button className="link danger-text" onClick={() => setDel(s)}>Retirer</button>}
                        </div>
                      );
                    })}
                    {!slots.some((s) => s.day === d) && <p className="muted">Aucun cours</p>}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
      <section className="card">
        <h2>Vacances et jours libres</h2>
        {(hol.data?.list || []).length === 0 ? <p className="muted">Aucun jour libre prévu.</p> : (
          <ul className="plain">{hol.data.list.map((h) => (
            <li key={h.id} className="row between"><span><strong>{h.name}</strong><small>du {longDate(h.from)} au {longDate(h.to)}{current?.id === h.id ? ' · en cours' : ''}</small></span>{isProf && <button className="btn ghost sm danger-text" onClick={() => removeH(h)}>Retirer</button>}</li>
          ))}</ul>
        )}
      </section>
      {addingH && <AddHoliday onClose={() => setAddingH(false)} onSaved={hol.reload} />}
      {adding && <AddSlot subjects={mine} onClose={() => setAdding(false)} onSaved={sched.reload} />}
      {del && <Confirm title="Retirer ce cours ?" message={`${del.subject.name}, ${DAYS[del.day].toLowerCase()} ${del.start}–${del.end}. Les étudiants ne le verront plus.`} confirmLabel="Retirer le cours" onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
    </div>
  );
}
