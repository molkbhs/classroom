// Devoirs : l'enseignant publie, l'étudiant rend, l'enseignant note. + rappels 2 h et 10 min avant chaque échéance.
const { db, save, uid } = require('./db');

const hm = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const dayFr = (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

module.exports = (app, auth, only, { notify, subjectOf, ownsSubject, students, publicUser, fail, profOf }) => {
  const subOf = (hwId, studentId) => db.submissions.find((s) => s.homeworkId === hwId && s.studentId === studentId);
  const view = (h, user) => {
    const base = { ...h, subject: subjectOf(h.subjectId), author: publicUser(db.users.find((u) => u.id === h.authorId)) };
    if (user.role === 'prof') {
      const subs = db.submissions.filter((s) => s.homeworkId === h.id);
      return { ...base, mine: h.authorId === user.id || ownsSubject(user, h.subjectId), total: students().length,
        submissions: students().map((st) => ({ student: publicUser(st), submission: subs.find((s) => s.studentId === st.id) || null })) };
    }
    return { ...base, mySubmission: subOf(h.id, user.id) || null };
  };

  app.get('/api/homework', auth, (req, res) => {
    const list = db.homeworks.filter((h) => req.user.role === 'student' || ownsSubject(req.user, h.subjectId)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    res.json(list.map((h) => view(h, req.user)));
  });

  app.post('/api/homework', auth, only('prof'), (req, res) => {
    const { subjectId, title, body = '', dueAt, attachment = null } = req.body || {};
    if (!ownsSubject(req.user, subjectId)) return fail(res, 403, 'Choisissez une de vos matières.');
    if (!title?.trim() || !dueAt || Number.isNaN(Date.parse(dueAt))) return fail(res, 400, 'Un titre et une date limite sont obligatoires.');
    if (new Date(dueAt) <= new Date()) return fail(res, 400, 'La date limite doit être dans le futur.');
    const h = { id: uid(), subjectId, authorId: req.user.id, title: title.trim(), body, attachment, dueAt: new Date(dueAt).toISOString(), createdAt: new Date().toISOString() };
    db.homeworks.push(h);
    save();
    notify({ kind: 'homework', title: `Nouveau devoir : ${h.title}`, text: `${subjectOf(subjectId).name} · à rendre avant le ${dayFr(h.dueAt)} à ${hm(h.dueAt)}`, tab: 'homework', actor: req.user, ref: h.id });
    res.status(201).json(view(h, req.user));
  });

  app.delete('/api/homework/:id', auth, only('prof'), (req, res) => {
    const i = db.homeworks.findIndex((h) => h.id === req.params.id && ownsSubject(req.user, h.subjectId));
    if (i < 0) return fail(res, 404, 'Devoir introuvable.');
    const [gone] = db.homeworks.splice(i, 1);
    db.submissions = db.submissions.filter((s) => s.homeworkId !== gone.id);
    save();
    notify({ kind: 'homework', title: `Devoir supprimé : ${gone.title}`, text: subjectOf(gone.subjectId)?.name, tab: 'homework', actor: req.user });
    res.json({ ok: true });
  });

  app.post('/api/homework/:id/submit', auth, only('student'), (req, res) => {
    const h = db.homeworks.find((x) => x.id === req.params.id);
    if (!h) return fail(res, 404, 'Devoir introuvable.');
    const { text = '', attachment = null } = req.body || {};
    if (!text.trim() && !attachment) return fail(res, 400, 'Ajoutez un texte ou un fichier avant de rendre.');
    const now = new Date().toISOString(), late = now > h.dueAt;
    let s = subOf(h.id, req.user.id);
    if (s?.grade != null) return fail(res, 409, 'Ce devoir est déjà noté : vous ne pouvez plus le modifier.');
    const again = !!s;
    if (!s) { s = { id: uid(), homeworkId: h.id, studentId: req.user.id }; db.submissions.push(s); }
    Object.assign(s, { text: text.trim(), attachment, submittedAt: now, late });
    save();
    notify({ kind: 'submission', title: `${req.user.name} a ${again ? 'mis à jour son rendu' : 'rendu'} : ${h.title}`, text: `${subjectOf(h.subjectId).name}${late ? ' · en retard' : ' · à l’heure'}`, tab: 'homework', actor: req.user, to: [profOf(h.subjectId)] });
    res.json(s);
  });

  app.put('/api/homework/:id/submissions/:studentId', auth, only('prof'), (req, res) => {
    const h = db.homeworks.find((x) => x.id === req.params.id && ownsSubject(req.user, x.subjectId));
    const s = h && subOf(h.id, req.params.studentId);
    if (!s) return fail(res, 404, 'Rendu introuvable.');
    const { grade, feedback = '' } = req.body || {};
    const g = grade === '' || grade == null ? null : Number(grade);
    if (g !== null && (Number.isNaN(g) || g < 0 || g > 20)) return fail(res, 400, 'La note doit être comprise entre 0 et 20.');
    Object.assign(s, { grade: g, feedback: String(feedback).trim(), gradedAt: new Date().toISOString() });
    save();
    notify({ kind: 'homework', title: `Devoir corrigé : ${h.title}`, text: g !== null ? `Note : ${g}/20${s.feedback ? ' · « ' + s.feedback.slice(0, 80) + ' »' : ''}` : s.feedback, tab: 'homework', actor: req.user, to: [s.studentId] });
    res.json(s);
  });

  // ---------- rappels : 2 h et 10 min avant chaque devoir non rendu et chaque examen ----------
  const STEPS = [{ key: '2h', ms: 2 * 3600e3, label: 'dans 2 heures' }, { key: '10m', ms: 10 * 60e3, label: 'dans 10 minutes' }];
  function remind() {
    const now = Date.now();
    const once = (key, fn) => { if (db.reminders.includes(key)) return; db.reminders.push(key); fn(); };
    const step = (due) => { const left = due - now; if (left <= 0) return null; return left <= STEPS[1].ms ? STEPS[1] : left <= STEPS[0].ms ? STEPS[0] : null; };
    db.homeworks.forEach((h) => {
      const st = step(new Date(h.dueAt).getTime());
      if (!st) return;
      students().filter((u) => !subOf(h.id, u.id)).forEach((u) => once(`hw:${h.id}:${u.id}:${st.key}`, () =>
        notify({ kind: 'reminder', title: `Rappel : « ${h.title} » est à rendre ${st.label}`, text: `${subjectOf(h.subjectId)?.name} · date limite ${hm(h.dueAt)}. Vous ne l’avez pas encore rendu.`, tab: 'homework', to: [u.id], ref: h.id })));
    });
    db.exams.forEach((e) => {
      const st = step(new Date(`${e.date}T${e.time || '08:00'}`).getTime());
      if (!st) return;
      once(`ex:${e.id}:${st.key}`, () => notify({ kind: 'reminder', title: `Rappel : l’examen « ${e.title} » commence ${st.label}`, text: `${subjectOf(e.subjectId)?.name} · ${e.time}${e.room ? ', salle ' + e.room : ''}`, tab: 'exams', to: [...students().map((u) => u.id), profOf(e.subjectId)] }));
    });
    if (db.reminders.length > 2000) db.reminders.splice(0, 1000);
  }
  remind();
  setInterval(remind, 30 * 1000);
};
