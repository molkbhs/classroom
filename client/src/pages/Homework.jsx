import { useEffect, useState } from 'react';
import { AlarmClock, FlaskConical, Paperclip, RotateCcw } from 'lucide-react';
import { api, useFetch } from '../api.js';
import { Avatar, Confirm, Empty, ErrorBox, Field, Loading, Modal, SubjectTag, ago, dueIn, fmtDateTime, useToast } from '../ui.jsx';

const LEVEL = { late: 'Échéance dépassée', urgent: 'Moins de 2 h', soon: 'Moins de 24 h', ok: '' };
const upload = async (file) => { if (!file) return null; const form = new FormData(); form.append('file', file); return api('/api/upload', { method: 'POST', form }); };

// Rafraîchit le compte à rebours chaque minute.
function useTick(ms = 30000) { const [, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]); }

export function DueBadge({ dueAt, done }) {
  const d = dueIn(dueAt);
  if (done) return <span className="due ok">Rendu</span>;
  return <span className={'due ' + d.level} title={LEVEL[d.level]}>{d.level === 'urgent' && <AlarmClock size={13} />}{d.level === 'urgent' && ' '}{d.text}</span>;
}

// ================= enseignant =================
function NewHomework({ subjects, onClose, onSaved }) {
  const toast = useToast();
  const tomorrow = new Date(Date.now() + 86400e3);
  const [f, setF] = useState({ subjectId: subjects[0]?.id, title: '', body: '', date: tomorrow.toISOString().slice(0, 10), time: '23:59' });
  const [file, setFile] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const attachment = await upload(file);
      await api('/api/homework', { method: 'POST', body: { subjectId: f.subjectId, title: f.title, body: f.body, attachment, dueAt: new Date(`${f.date}T${f.time}`).toISOString() } });
      toast('Devoir publié. Les étudiants sont notifiés.'); onSaved(); onClose();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <Modal title="Publier un devoir" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Matière"><select value={f.subjectId} onChange={set('subjectId')}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Titre"><input value={f.title} onChange={set('title')} placeholder="Ex. Exercices 1 à 5, chapitre 3" required /></Field>
        <Field label="Consignes"><textarea rows="4" value={f.body} onChange={set('body')} placeholder="Ce que les étudiants doivent faire et rendre" /></Field>
        <div className="row wrap">
          <Field label="Date limite"><input type="date" value={f.date} onChange={set('date')} required /></Field>
          <Field label="Heure"><input type="time" value={f.time} onChange={set('time')} required /></Field>
        </div>
        <Field label="Pièce jointe (facultatif)" hint="Énoncé, PDF… 10 Mo max"><input type="file" onChange={(e) => setFile(e.target.files[0])} /></Field>
        <p className="muted">Les étudiants recevront un rappel 2 h puis 10 min avant la date limite s’ils n’ont pas rendu.</p>
        {err && <p className="inline-error" role="alert">{err}</p>}
        <div className="row end"><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn primary" disabled={busy}>{busy ? 'Publication…' : 'Publier le devoir'}</button></div>
      </form>
    </Modal>
  );
}

function GradeRow({ hw, row, reload }) {
  const toast = useToast();
  const s = row.submission;
  const [grade, setGrade] = useState(s?.grade ?? '');
  const [feedback, setFeedback] = useState(s?.feedback ?? '');
  const save = async () => {
    try { await api(`/api/homework/${hw.id}/submissions/${row.student.id}`, { method: 'PUT', body: { grade, feedback } }); toast('Correction envoyée à l’étudiant.'); reload(); }
    catch (x) { toast(x.message, { type: 'err' }); }
  };
  return (
    <tr>
      <td><span className="row"><Avatar user={row.student} size={26} />{row.student.name}</span></td>
      <td>{!s ? <span className="status s-absent">Non rendu</span> : <span className={'status ' + (s.late ? 's-late' : 's-present')}>{s.late ? 'En retard' : 'À l’heure'}</span>}{s && <small className="muted"> {fmtDateTime(s.submittedAt)}</small>}</td>
      <td className="sub-content">{s ? <>{s.text && <p>{s.text}</p>}{s.attachment && <a className="attach" href={s.attachment.url} target="_blank" rel="noreferrer"><Paperclip size={14} /> {s.attachment.name}</a>}</> : '–'}</td>
      <td>{s ? <div className="row wrap"><input type="number" min="0" max="20" step="0.25" className="grade-in" aria-label={`Note de ${row.student.name}`} value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="/20" />
        <input aria-label={`Commentaire pour ${row.student.name}`} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Commentaire" />
        <button className="btn ghost sm" onClick={save}>Enregistrer</button></div> : null}</td>
    </tr>
  );
}

function ProfHomework({ hw, reload, onDelete }) {
  const [open, setOpen] = useState(false);
  const done = hw.submissions.filter((r) => r.submission).length;
  return (
    <article className="card hw">
      <header className="row between wrap">
        <div><h3>{hw.title}</h3><div className="row wrap"><SubjectTag subject={hw.subject} /><small className="muted">Publié {ago(hw.createdAt)} · à rendre le {fmtDateTime(hw.dueAt)}</small></div></div>
        <div className="row"><DueBadge dueAt={hw.dueAt} /><span className="pill">{done}/{hw.total} rendus</span></div>
      </header>
      {hw.body && <p className="body">{hw.body}</p>}
      {hw.attachment && <a className="attach" href={hw.attachment.url} target="_blank" rel="noreferrer"><Paperclip size={14} /> {hw.attachment.name}</a>}
      <div className="meter" role="img" aria-label={`${done} rendus sur ${hw.total}`}><i style={{ width: (done / hw.total) * 100 + '%' }} /></div>
      <footer className="row">
        <button className="btn ghost sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Masquer les rendus' : 'Voir les rendus et corriger'}</button>
        <button className="btn ghost sm danger-text" onClick={() => onDelete(hw)}>Supprimer</button>
      </footer>
      {open && (
        <table className="table"><thead><tr><th>Étudiant</th><th>Statut</th><th>Rendu</th><th>Correction</th></tr></thead>
          <tbody>{hw.submissions.map((r) => <GradeRow key={r.student.id} hw={hw} row={r} reload={reload} />)}</tbody></table>
      )}
    </article>
  );
}

// ================= étudiant =================
function SubmitForm({ hw, onDone, onSimSubmit }) {
  const toast = useToast();
  const [text, setText] = useState(hw.mySubmission?.text || '');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (hw.demo) { // devoir de démonstration : rien n'est envoyé au serveur
        const late = new Date(hw.dueAt) < Date.now();
        onSimSubmit({ text, attachment: file ? { name: file.name, url: '#' } : hw.mySubmission?.attachment || null, submittedAt: new Date().toISOString(), late });
        toast(late ? 'Simulation : devoir rendu (en retard).' : 'Simulation : devoir rendu.'); onDone(); setBusy(false); return;
      }
      const attachment = (await upload(file)) || hw.mySubmission?.attachment || null;
      const r = await api(`/api/homework/${hw.id}/submit`, { method: 'POST', body: { text, attachment } });
      toast(r.late ? 'Devoir rendu (en retard).' : 'Devoir rendu. Votre enseignant est notifié.'); onDone();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <form className="stack submit-form" onSubmit={send}>
      <Field label="Votre réponse ou un lien"><textarea rows="3" value={text} onChange={(e) => setText(e.target.value)} placeholder="Texte, lien vers votre dépôt…" /></Field>
      <Field label="Fichier" hint={hw.mySubmission?.attachment ? `Fichier actuel : ${hw.mySubmission.attachment.name}` : 'PDF, image, .zip… 10 Mo max'}><input type="file" onChange={(e) => setFile(e.target.files[0])} /></Field>
      {err && <p className="inline-error" role="alert">{err}</p>}
      <div className="row end"><button className={'btn primary' + (!hw.mySubmission && dueIn(hw.dueAt).level === 'urgent' ? ' blink' : '')} disabled={busy || (!text.trim() && !file && !hw.mySubmission?.attachment)}>{busy ? 'Envoi…' : hw.mySubmission ? 'Mettre à jour mon rendu' : 'Rendre le devoir'}</button></div>
    </form>
  );
}

function StudentHomework({ hw, reload, onSimSubmit }) {
  const s = hw.mySubmission;
  const urgent = !s && dueIn(hw.dueAt).level === 'urgent'; // échéance dans moins de 2 h : le bouton clignote
  const [open, setOpen] = useState(false);
  const graded = s && s.grade != null;
  return (
    <article className={'card hw' + (urgent ? ' urgent' : '')}>
      <header className="row between wrap">
        <div><h3>{hw.title}{hw.demo && <span className="pill"> Démo</span>}{hw.simulated && <span className="pill"> Échéance simulée</span>}</h3><div className="row wrap"><SubjectTag subject={hw.subject} /><small className="muted">{hw.author.name} · à rendre le {fmtDateTime(hw.dueAt)}</small></div></div>
        <DueBadge dueAt={hw.dueAt} done={!!s} />
      </header>
      {hw.body && <p className="body">{hw.body}</p>}
      {hw.attachment && <a className="attach" href={hw.attachment.url} target="_blank" rel="noreferrer"><Paperclip size={14} /> {hw.attachment.name}</a>}
      {s && <p className="muted">Rendu {s.late ? 'en retard ' : ''}le {fmtDateTime(s.submittedAt)}{s.attachment && <> · <Paperclip size={13} /> {s.attachment.name}</>}</p>}
      {graded && <div className="graded"><strong>{s.grade}/20</strong>{s.feedback && <span>« {s.feedback} »</span>}</div>}
      {!graded && (
        <>
          <footer className="row"><button className={'btn sm ' + (s ? 'ghost' : 'primary') + (urgent && !open ? ' blink' : '')} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Fermer' : s ? 'Modifier mon rendu' : 'Rendre ce devoir'}</button></footer>
          {open && <SubmitForm hw={hw} onSimSubmit={onSimSubmit} onDone={() => { setOpen(false); reload(); }} />}
        </>
      )}
    </article>
  );
}

// Échéances simulées (décalage par rapport à maintenant), pour tester rappels et bouton qui clignote.
const DUE_SIMS = [
  { label: 'Dans 3 jours', ms: 3 * 86400e3 },
  { label: 'Dans 20 h', ms: 20 * 3600e3 },
  { label: 'Dans 1 h 30', ms: 90 * 60e3 },
  { label: 'Dans 10 min', ms: 10 * 60e3 },
  { label: 'Dépassée', ms: -30 * 60e3 },
];
const DEMO_HW = () => ({ id: 'demo', demo: true, title: 'Devoir de démonstration', body: 'Devoir fictif pour tester la simulation : rien n’est envoyé au serveur.',
  subject: null, author: { name: 'Simulation' }, dueAt: new Date(Date.now() + 90 * 60e3).toISOString(), mySubmission: null });

function HomeworkSim({ todo, sim, setSim, hasDemo, addDemo, reset }) {
  const [target, setTarget] = useState('all');
  const apply = (ms) => {
    const ids = target === 'all' ? todo.map((h) => h.id) : [target];
    const due = new Date(Date.now() + ms).toISOString();
    setSim({ ...sim, ...Object.fromEntries(ids.map((id) => [id, due])) });
  };
  return (
    <details className="card sim-card" open={Object.keys(sim).length > 0 || hasDemo}>
      <summary><FlaskConical size={16} /> Simuler une échéance</summary>
      <p className="muted">Changez la date limite d’un devoir (sur votre écran uniquement). À moins de 2 h, le devoir passe en rouge et le bouton « Rendre ce devoir » clignote.</p>
      <div className="row wrap">
        <label className="field"><span>Devoir</span><select value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="all">Tous les devoirs à faire ({todo.length})</option>
          {todo.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
        </select></label>
      </div>
      <div className="row wrap">
        {DUE_SIMS.map((d) => <button key={d.label} className={'btn sm ' + (d.ms > 0 && d.ms <= 2 * 3600e3 ? 'primary' : 'ghost')} disabled={!todo.length} onClick={() => apply(d.ms)}>{d.label}</button>)}
      </div>
      <div className="row wrap">
        {!hasDemo && <button className="btn ghost sm" onClick={addDemo}>Ajouter un devoir de démonstration</button>}
        <button className="btn ghost sm" disabled={!Object.keys(sim).length && !hasDemo} onClick={reset}><RotateCcw size={14} /> Revenir aux vraies échéances</button>
      </div>
    </details>
  );
}

export default function Homework({ user }) {
  const toast = useToast();
  const isProf = user.role === 'prof';
  const hw = useFetch('/api/homework', { poll: 20000 });
  const subjects = useFetch('/api/subjects');
  const [creating, setCreating] = useState(false);
  const [del, setDel] = useState(null);
  const [simDue, setSimDue] = useState({}); // id du devoir → date limite simulée
  const [demo, setDemo] = useState(null); // devoir fictif, local
  useTick(5000);
  if (hw.loading && !hw.data) return <Loading />;
  if (hw.error && !hw.data) return <ErrorBox message={hw.error} onRetry={hw.reload} />;
  const mine = (subjects.data || []).filter((s) => s.profId === user.id);
  const list = hw.data || [];
  const remove = async (h) => { await api('/api/homework/' + h.id, { method: 'DELETE' }); hw.reload(); toast('Devoir supprimé.'); };

  if (isProf) {
    const open = list.filter((h) => new Date(h.dueAt) > Date.now()), closed = list.filter((h) => new Date(h.dueAt) <= Date.now()).reverse();
    return (
      <div className="stack">
        <div className="toolbar"><p className="muted">Publiez un devoir : les étudiants sont notifiés et reçoivent un rappel avant l’échéance.</p><span className="spacer" /><button className="btn primary" onClick={() => setCreating(true)} disabled={!mine.length}>Publier un devoir</button></div>
        <h2>En cours ({open.length})</h2>
        {open.length === 0 ? <Empty title="Aucun devoir en cours">Utilisez « Publier un devoir » pour en créer un.</Empty> : open.map((h) => <ProfHomework key={h.id} hw={h} reload={hw.reload} onDelete={setDel} />)}
        {closed.length > 0 && <><h2>Échéance passée ({closed.length})</h2>{closed.map((h) => <ProfHomework key={h.id} hw={h} reload={hw.reload} onDelete={setDel} />)}</>}
        {creating && <NewHomework subjects={mine} onClose={() => setCreating(false)} onSaved={hw.reload} />}
        {del && <Confirm title="Supprimer ce devoir ?" message={`« ${del.title} » et tous les rendus des étudiants seront supprimés.`} confirmLabel="Supprimer" onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
      </div>
    );
  }
  const all = (demo ? [demo, ...list] : list).map((h) => (simDue[h.id] ? { ...h, dueAt: simDue[h.id], simulated: !h.demo } : h));
  const todo = all.filter((h) => !h.mySubmission), done = all.filter((h) => h.mySubmission).reverse();
  const card = (h) => <StudentHomework key={h.id} hw={h} reload={hw.reload} onSimSubmit={(sub) => setDemo({ ...demo, mySubmission: sub })} />;
  return (
    <div className="stack">
      <HomeworkSim todo={todo} sim={simDue} setSim={setSimDue} hasDemo={!!demo} addDemo={() => setDemo(DEMO_HW())} reset={() => { setSimDue({}); setDemo(null); }} />
      <h2>À faire ({todo.length})</h2>
      {todo.length === 0 ? <Empty title="Rien à rendre">Bravo, vous êtes à jour !</Empty> : todo.map(card)}
      <h2>Rendus ({done.length})</h2>
      {done.length === 0 ? <p className="muted">Vos devoirs rendus apparaîtront ici, avec la note et le commentaire de l’enseignant.</p> : done.map(card)}
    </div>
  );
}
