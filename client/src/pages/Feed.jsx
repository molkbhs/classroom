import { useEffect, useRef, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { api, useFetch } from '../api.js';
import { Avatar, Empty, ErrorBox, Field, Loading, SubjectTag, ago, useToast } from '../ui.jsx';

const KINDS = { course: 'Cours', announcement: 'Annonce', report: 'Compte rendu', free: 'Publication libre' };

function Composer({ subjects, onPosted }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ kind: 'course', subjectId: subjects[0]?.id || '', title: '', body: '', pinned: false });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      let attachment = null;
      if (file) { const form = new FormData(); form.append('file', file); attachment = await api('/api/upload', { method: 'POST', form }); }
      await api('/api/posts', { method: 'POST', body: { ...f, subjectId: f.subjectId || null, attachment } });
      toast('Publié. Tout le monde est notifié.');
      setF({ ...f, title: '', body: '', pinned: false }); setFile(null); setOpen(false); onPosted();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  if (!open) return <button className="btn primary" onClick={() => setOpen(true)}>Nouvelle publication</button>;
  return (
    <form className="card composer" onSubmit={submit}>
      <div className="row wrap">
        <Field label="Type"><select value={f.kind} onChange={set('kind')}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Matière"><select value={f.subjectId} onChange={set('subjectId')}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="">Général (sans matière)</option></select></Field>
      </div>
      <Field label="Titre"><input value={f.title} onChange={set('title')} placeholder="Ex. Chapitre 5 – API REST" autoFocus /></Field>
      <Field label="Message"><textarea rows="4" value={f.body} onChange={set('body')} placeholder="Que doivent savoir ou faire les étudiants ?" /></Field>
      <div className="row wrap">
        <Field label="Pièce jointe" hint="PDF, diapositives, images… 10 Mo max"><input type="file" onChange={(e) => setFile(e.target.files[0])} /></Field>
        <label className="check"><input type="checkbox" checked={f.pinned} onChange={set('pinned')} /> Épingler en haut</label>
      </div>
      {err && <p className="inline-error" role="alert">{err}</p>}
      <div className="row end">
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Annuler</button>
        <button className="btn primary" disabled={busy}>{busy ? 'Publication…' : 'Publier'}</button>
      </div>
    </form>
  );
}

function Comments({ post, user }) {
  const toast = useToast();
  const { data, loading, setData } = useFetch(`/api/posts/${post.id}/comments`);
  const [text, setText] = useState('');
  const send = async (e) => {
    e.preventDefault();
    try { const c = await api(`/api/posts/${post.id}/comments`, { method: 'POST', body: { text } }); setData((d) => [...d, c]); setText(''); }
    catch (x) { toast(x.message, { type: 'err' }); }
  };
  return (
    <div className="comments">
      {loading ? <small>Chargement…</small> : (data || []).map((c) => (
        <div key={c.id} className="comment"><Avatar user={c.author} size={26} /><div><strong>{c.author.name}</strong> <small>{ago(c.createdAt)}</small><p>{c.text}</p></div></div>
      ))}
      <form className="row" onSubmit={send}>
        <input aria-label="Écrire un commentaire" value={text} onChange={(e) => setText(e.target.value)} placeholder="Posez une question ou répondez…" />
        <button className="btn ghost sm" disabled={!text.trim()}>Envoyer</button>
      </form>
    </div>
  );
}

function Post({ p, user, reload }) {
  const toast = useToast();
  const [showC, setShowC] = useState(false);
  const mine = user.role === 'prof' && p.authorId === user.id;
  const remove = async () => {
    try {
      const removed = await api(`/api/posts/${p.id}`, { method: 'DELETE' });
      reload();
      toast('Publication supprimée.', { action: { label: 'Annuler', run: async () => { await api('/api/posts/restore', { method: 'POST', body: removed }); reload(); toast('Publication restaurée.'); } } });
    } catch (x) { toast(x.message, { type: 'err' }); }
  };
  const pin = async () => { await api(`/api/posts/${p.id}/pin`, { method: 'PATCH' }); reload(); toast(p.pinned ? 'Désépinglée.' : 'Épinglée en haut.'); };
  return (
    <article className="card post">
      <header>
        <Avatar user={p.author} />
        <div><strong>{p.author.name}</strong><small>{ago(p.createdAt)}</small></div>
        <span className={'kind k-' + p.kind}>{KINDS[p.kind]}</span>
        {p.pinned && <span className="kind pinned">Épinglée</span>}
      </header>
      <h3>{p.title}</h3>
      <SubjectTag subject={p.subject} />
      {p.body && <p className="body">{p.body}</p>}
      {p.attachment && <a className="attach" href={p.attachment.url} target="_blank" rel="noreferrer"><Paperclip size={14} /> {p.attachment.name}</a>}
      <footer className="row">
        <button className="btn ghost sm" onClick={() => setShowC(!showC)} aria-expanded={showC}>{p.commentCount} commentaire{p.commentCount > 1 ? 's' : ''}</button>
        {mine && <><button className="btn ghost sm" onClick={pin}>{p.pinned ? 'Désépingler' : 'Épingler'}</button><button className="btn ghost sm danger-text" onClick={remove}>Supprimer</button></>}
      </footer>
      {showC && <Comments post={p} user={user} />}
    </article>
  );
}

export default function Feed({ user }) {
  const isProf = user.role === 'prof';
  const [subject, setSubject] = useState('');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const search = useRef();
  const subjects = useFetch('/api/subjects');
  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  // Shortcut for frequent users: "/" jumps to search.
  useEffect(() => {
    const k = (e) => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); search.current?.focus(); } };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);
  const params = new URLSearchParams({ ...(subject && { subject }), ...(kind && { kind }), ...(dq && { q: dq }) });
  const posts = useFetch('/api/posts?' + params);
  const mySubjects = (subjects.data || []).filter((s) => s.profId === user.id);

  return (
    <div className="stack">
      <div className="toolbar">
        <input ref={search} type="search" aria-label="Rechercher" placeholder="Rechercher   ( / )" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Filtrer par matière" value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="">Toutes les matières</option>{(subjects.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <div className="chips" role="group" aria-label="Filtrer par type">
          <button className={'chip' + (!kind ? ' on' : '')} onClick={() => setKind('')}>Tout</button>
          {Object.entries(KINDS).map(([k, v]) => <button key={k} className={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)} aria-pressed={kind === k}>{v}</button>)}
        </div>
        {isProf && subjects.data && <Composer subjects={mySubjects} onPosted={posts.reload} />}
      </div>
      {posts.error && <ErrorBox message={posts.error} onRetry={posts.reload} />}
      {posts.loading && !posts.data ? <Loading /> : posts.data?.length === 0 ? (
        <Empty title="Aucune publication trouvée">{isProf ? 'Publiez votre premier cours ou annonce avec « Nouvelle publication ».' : 'Essayez un autre filtre ou revenez plus tard.'}</Empty>
      ) : (posts.data || []).map((p) => <Post key={p.id} p={p} user={user} reload={posts.reload} />)}
    </div>
  );
}
