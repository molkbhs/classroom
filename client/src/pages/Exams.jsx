import { useState } from 'react';
import { api, useFetch } from '../api.js';
import { Confirm, Empty, ErrorBox, Field, Loading, Modal, SubjectTag, fmtDate, inDays, useToast, weightedAvg } from '../ui.jsx';

const KINDS = { exam: 'Examen', quiz: 'Quiz', lab: 'TP noté', report: 'Rapport de projet' };

function NewExam({ subjects, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ subjectId: subjects[0]?.id, title: '', kind: 'exam', date: '', time: '08:30', room: '', duration: 60, coef: 1 });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try { await api('/api/exams', { method: 'POST', body: f }); toast('Examen programmé. Les étudiants sont notifiés.'); onSaved(); onClose(); } catch (x) { setErr(x.message); }
  };
  return (
    <Modal title="Programmer un examen" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Titre"><input value={f.title} onChange={set('title')} placeholder="Examen de mi-semestre" /></Field>
        <div className="row wrap">
          <Field label="Matière"><select value={f.subjectId} onChange={set('subjectId')}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Type"><select value={f.kind} onChange={set('kind')}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
        <div className="row wrap">
          <Field label="Date"><input type="date" value={f.date} onChange={set('date')} required /></Field>
          <Field label="Heure"><input type="time" value={f.time} onChange={set('time')} /></Field>
          <Field label="Salle"><input value={f.room} onChange={set('room')} /></Field>
        </div>
        <div className="row wrap">
          <Field label="Durée (min)"><input type="number" min="10" step="5" value={f.duration} onChange={set('duration')} /></Field>
          <Field label="Coefficient"><input type="number" min="0.5" step="0.5" value={f.coef} onChange={set('coef')} /></Field>
        </div>
        {err && <p className="inline-error" role="alert">{err}</p>}
        <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn primary">Programmer</button></div>
      </form>
    </Modal>
  );
}

function Grades({ exam, students, onClose, onSaved }) {
  const toast = useToast();
  const [vals, setVals] = useState(() => Object.fromEntries(students.map((s) => [s.id, exam.results[s.id] ?? ''])));
  const [publish, setPublish] = useState(exam.published);
  const [err, setErr] = useState('');
  const filled = Object.values(vals).filter((v) => v !== '').map(Number);
  const mean = filled.length ? (filled.reduce((a, b) => a + b, 0) / filled.length).toFixed(2) : '–';
  const save = async () => {
    try {
      await api(`/api/exams/${exam.id}/results`, { method: 'PUT', body: { results: vals, published: publish } });
      toast(publish ? 'Notes enregistrées et visibles par les étudiants.' : 'Notes enregistrées en brouillon.'); onSaved(); onClose();
    } catch (x) { setErr(x.message); }
  };
  return (
    <Modal title={`Notes – ${exam.title}`} onClose={onClose} wide>
      <table className="table">
        <thead><tr><th>Étudiant</th><th>Note / 20</th></tr></thead>
        <tbody>
          {students.map((s) => (
            <tr key={s.id}><td>{s.name}</td><td><input type="number" min="0" max="20" step="0.25" aria-label={`Note de ${s.name}`} value={vals[s.id]} onChange={(e) => setVals({ ...vals, [s.id]: e.target.value })} /></td></tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{filled.length}/{students.length} notés · moyenne de la classe {mean}</p>
      <label className="check"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Publier aux étudiants (chacun ne voit que sa propre note)</label>
      {err && <p className="inline-error" role="alert">{err}</p>}
      <div className="row end"><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn primary" onClick={save}>Enregistrer les notes</button></div>
    </Modal>
  );
}

export default function Exams({ user }) {
  const toast = useToast();
  const isProf = user.role === 'prof';
  const exams = useFetch('/api/exams');
  const subjects = useFetch('/api/subjects');
  const students = useFetch(isProf ? '/api/students' : '/api/subjects');
  const [creating, setCreating] = useState(false);
  const [grading, setGrading] = useState(null);
  const [del, setDel] = useState(null);
  if (exams.loading && !exams.data) return <Loading />;
  if (exams.error) return <ErrorBox message={exams.error} onRetry={exams.reload} />;

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = exams.data.filter((e) => e.date >= today);
  const past = exams.data.filter((e) => e.date < today).reverse();
  const mine = (subjects.data || []).filter((s) => s.profId === user.id);
  const avg = weightedAvg(exams.data);
  const remove = async (e) => { await api('/api/exams/' + e.id, { method: 'DELETE' }); exams.reload(); toast('Examen supprimé.'); };

  return (
    <div className="stack">
      <div className="toolbar">
        {!isProf && <div className="pill">Moyenne pondérée : <strong>{avg ?? 'pas encore de notes'}</strong>{avg !== null && ' / 20'}</div>}
        <span className="spacer" />
        {isProf && <button className="btn primary" onClick={() => setCreating(true)}>Programmer un examen</button>}
      </div>

      <section className="card">
        <h2>À venir</h2>
        {upcoming.length === 0 ? <Empty title="Rien de prévu">{isProf ? 'Programmez un examen pour que les étudiants s’organisent.' : 'Aucun examen n’est prévu pour l’instant.'}</Empty> : (
          <ul className="plain">{upcoming.map((e) => (
            <li key={e.id} className="exam-row">
              <div><strong>{e.title}</strong><small>{KINDS[e.kind]} · {fmtDate(e.date)} à {e.time} · {e.room || 'salle à définir'} · {e.duration} min · coef {e.coef}</small></div>
              <SubjectTag subject={e.subject} /><span className="pill">{inDays(e.date)}</span>
              {isProf && <button className="btn ghost sm danger-text" onClick={() => setDel(e)}>Supprimer</button>}
            </li>))}</ul>
        )}
      </section>

      <section className="card">
        <h2>{isProf ? 'Résultats' : 'Mes résultats'}</h2>
        {past.length === 0 ? <Empty title="Aucun examen passé">Les résultats apparaîtront ici après la date de l’examen.</Empty> : (
          <ul className="plain">{past.map((e) => (
            <li key={e.id} className="exam-row">
              <div><strong>{e.title}</strong><small>{KINDS[e.kind]} · {fmtDate(e.date)} · coef {e.coef}</small></div>
              <SubjectTag subject={e.subject} />
              {isProf ? (
                <>
                  <span className={'pill' + (e.published ? ' ok' : '')}>{e.published ? 'Publié' : 'Brouillon'}</span>
                  <button className="btn ghost sm" onClick={() => setGrading(e)}>Saisir les notes</button>
                  <button className="btn ghost sm danger-text" onClick={() => setDel(e)}>Supprimer</button>
                </>
              ) : e.grade !== null ? (
                <div className="gradebar" aria-label={`Votre note ${e.grade} sur 20, moyenne de la classe ${e.classAverage}`}>
                  <div className="track"><i style={{ width: (e.grade / 20) * 100 + '%' }} /><b style={{ left: (e.classAverage / 20) * 100 + '%' }} title="Moyenne de la classe" /></div>
                  <strong>{e.grade}/20</strong><small>moy. classe {e.classAverage}</small>
                </div>
              ) : <span className="pill">Pas encore publié</span>}
            </li>))}</ul>
        )}
      </section>

      {creating && <NewExam subjects={mine} onClose={() => setCreating(false)} onSaved={exams.reload} />}
      {grading && students.data && <Grades exam={grading} students={students.data} onClose={() => setGrading(null)} onSaved={exams.reload} />}
      {del && <Confirm title="Supprimer cet examen ?" message={`« ${del.title} » et toutes ses notes seront définitivement supprimés.`} confirmLabel="Supprimer l’examen" onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
    </div>
  );
}
