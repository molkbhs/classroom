const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db, save, uid } = require('./db');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const PORT = process.env.PORT || 4000;
const CODE_MINUTES = 10;   // how long a check-in code stays valid
const LATE_AFTER_MIN = 5;  // checking in more than 5 min after the séance start => "late"
const EARLY_MIN = 10;      // check-in opens 10 min before the séance start

const app = express();
app.use(cors());
app.use(express.json());

const UP = path.join(__dirname, 'uploads');
fs.mkdirSync(UP, { recursive: true });
app.use('/uploads', express.static(UP));
const upload = multer({
  storage: multer.diskStorage({ destination: UP, filename: (_r, f, cb) => cb(null, uid() + path.extname(f.originalname)) }),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// ---------- helpers ----------
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, color: u.color });
const fail = (res, code, error) => res.status(code).json({ error });
const students = () => db.users.filter((u) => u.role === 'student');
const ownsSubject = (user, subjectId) => db.subjects.some((s) => s.id === subjectId && s.profId === user.id);
const subjectOf = (id) => db.subjects.find((s) => s.id === id);
const pad = (n) => String(n).padStart(2, '0');
const withSubject = (slot) => slot && { ...slot, subject: subjectOf(slot.subjectId) };
const liveSession = (s) => s.open && new Date(s.expiresAt) > new Date();
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const holidayOn = (date = localDate()) => db.holidays.find((h) => h.from <= date && date <= h.to) || null;
// the séance running at this very minute (per timetable)
function slotNow(filter = () => true) {
  if (holidayOn()) return null; // holidays: nothing is highlighted
  const d = new Date(), hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return withSubject(db.schedule.filter(filter).find((s) => s.day === d.getDay() && s.start <= hhmm && hhmm < s.end) || null);
}
function slotNext(filter = () => true) {
  if (holidayOn()) return null;
  const d = new Date(), hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  for (let k = 0; k < 7; k++) {
    const day = (d.getDay() + k) % 7;
    const c = db.schedule.filter(filter).filter((s) => s.day === day && (k > 0 || s.start > hhmm)).sort((a, b) => a.start.localeCompare(b.start));
    if (c.length) return { ...withSubject(c[0]), inDays: k };
  }
  return null;
}

function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const payload = jwt.verify(token, SECRET);
    const user = db.users.find((u) => u.id === payload.id);
    if (!user) throw new Error('no user');
    req.user = user;
    next();
  } catch {
    fail(res, 401, 'Votre session a expiré. Reconnectez-vous.');
  }
}
const only = (role) => (req, res, next) => (req.user.role === role ? next() : fail(res, 403, role === 'prof' ? 'Action réservée aux enseignants.' : 'Action réservée aux étudiants.'));

// ---------- notifications : chaque action d'un enseignant ou d'un étudiant est notée ----------
// to : 'all' | 'students' | 'profs' | [userIds]
function notify({ kind, title, text = '', tab = 'home', actor = null, to = 'all', ref = null }) {
  db.notifications.push({ id: uid(), at: new Date().toISOString(), kind, title, text, tab, actorId: actor?.id || null, to, ...(ref ? { ref } : {}) });
  if (db.notifications.length > 500) db.notifications.splice(0, db.notifications.length - 500);
  save();
}
const profOf = (subjectId) => subjectOf(subjectId)?.profId;
const visibleTo = (n, u) => n.actorId === u.id || n.to === 'all' || (n.to === 'students' && u.role === 'student') || (n.to === 'profs' && u.role === 'prof') || (Array.isArray(n.to) && n.to.includes(u.id));
const hmFr = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const DAYS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// ---------- auth ----------
app.post('/api/auth/login', (req, res) => {
  const { email = '', password = '' } = req.body || {};
  const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.passHash)) return fail(res, 401, 'E-mail ou mot de passe incorrect.');
  const token = jwt.sign({ id: user.id }, SECRET, { expiresIn: '12h' });
  res.json({ token, user: publicUser(user) });
});
app.get('/api/me', auth, (req, res) => res.json(publicUser(req.user)));

// ---------- reference data ----------
app.get('/api/subjects', auth, (_req, res) => {
  res.json(db.subjects.map((s) => ({ ...s, profName: db.users.find((u) => u.id === s.profId)?.name })));
});
app.get('/api/students', auth, only('prof'), (_req, res) => res.json(students().map(publicUser)));

// ---------- uploads ----------
app.post('/api/upload', auth, upload.single('file'), (req, res) => {
  if (!req.file) return fail(res, 400, 'Aucun fichier reçu.');
  res.json({ name: req.file.originalname, url: '/uploads/' + req.file.filename });
});

// ---------- posts (courses, announcements, reports, free posts) ----------
const KIND_FR = { course: 'Cours', announcement: 'Annonce', report: 'Compte rendu', free: 'Publication libre' };
const decoratePost = (p) => ({
  ...p,
  author: publicUser(db.users.find((u) => u.id === p.authorId)),
  subject: subjectOf(p.subjectId) || null,
  commentCount: db.comments.filter((c) => c.postId === p.id).length,
});

app.get('/api/posts', auth, (req, res) => {
  const { subject, kind, q } = req.query;
  let list = db.posts.filter((p) => (!subject || p.subjectId === subject) && (!kind || p.kind === kind));
  if (q) {
    const needle = String(q).toLowerCase();
    list = list.filter((p) => (p.title + ' ' + p.body).toLowerCase().includes(needle));
  }
  list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
  res.json(list.map(decoratePost));
});

app.post('/api/posts', auth, only('prof'), (req, res) => {
  const { subjectId, kind = 'course', title, body = '', attachment = null, pinned = false } = req.body || {};
  if (!title?.trim()) return fail(res, 400, 'Ajoutez un titre avant de publier.');
  if (subjectId && !ownsSubject(req.user, subjectId)) return fail(res, 403, 'Vous ne pouvez publier que dans vos matières.');
  const post = { id: uid(), authorId: req.user.id, subjectId: subjectId || null, kind, title: title.trim(), body, attachment, pinned: !!pinned, createdAt: new Date().toISOString() };
  db.posts.push(post);
  save();
  notify({ kind: 'post', title: `${req.user.name} a publié : ${post.title}`, text: `${KIND_FR[kind] || 'Publication'}${subjectOf(post.subjectId) ? ' · ' + subjectOf(post.subjectId).name : ''}`, tab: 'posts', actor: req.user });
  res.status(201).json(decoratePost(post));
});

app.patch('/api/posts/:id/pin', auth, only('prof'), (req, res) => {
  const p = db.posts.find((x) => x.id === req.params.id && x.authorId === req.user.id);
  if (!p) return fail(res, 404, 'Publication introuvable.');
  p.pinned = !p.pinned;
  save();
  res.json(decoratePost(p));
});

app.delete('/api/posts/:id', auth, only('prof'), (req, res) => {
  const i = db.posts.findIndex((x) => x.id === req.params.id && x.authorId === req.user.id);
  if (i < 0) return fail(res, 404, 'Publication introuvable.');
  const [removed] = db.posts.splice(i, 1);
  save();
  notify({ kind: 'post', title: `${req.user.name} a supprimé la publication « ${removed.title} »`, tab: 'posts', actor: req.user });
  res.json(removed); // returned so the client can offer "Undo"
});
app.post('/api/posts/restore', auth, only('prof'), (req, res) => {
  const p = req.body;
  if (!p?.id || p.authorId !== req.user.id) return fail(res, 400, 'Rien à restaurer.');
  db.posts.push({ id: p.id, authorId: p.authorId, subjectId: p.subjectId, kind: p.kind, title: p.title, body: p.body, attachment: p.attachment, pinned: p.pinned, createdAt: p.createdAt });
  save();
  res.json({ ok: true });
});

app.get('/api/posts/:id/comments', auth, (req, res) => {
  res.json(db.comments.filter((c) => c.postId === req.params.id).map((c) => ({ ...c, author: publicUser(db.users.find((u) => u.id === c.authorId)) })));
});
app.post('/api/posts/:id/comments', auth, (req, res) => {
  const text = (req.body?.text || '').trim();
  if (!text) return fail(res, 400, 'Écrivez d’abord un commentaire.');
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) return fail(res, 404, 'Publication introuvable.');
  const c = { id: uid(), postId: req.params.id, authorId: req.user.id, text, createdAt: new Date().toISOString() };
  db.comments.push(c);
  save();
  notify({ kind: 'comment', title: `${req.user.name} a commenté « ${post.title} »`, text: text.slice(0, 120), tab: 'posts', actor: req.user });
  res.status(201).json({ ...c, author: publicUser(req.user) });
});

// ---------- timetable ----------
app.get('/api/schedule', auth, (_req, res) => res.json(db.schedule.map((s) => ({ ...s, subject: subjectOf(s.subjectId) }))));
app.post('/api/schedule', auth, only('prof'), (req, res) => {
  const { subjectId, day, start, end, room, type = 'Cours' } = req.body || {};
  if (!ownsSubject(req.user, subjectId)) return fail(res, 403, 'Choisissez une de vos matières.');
  if (!day || !start || !end || !room) return fail(res, 400, 'Indiquez le jour, le début, la fin et la salle.');
  if (start >= end) return fail(res, 400, 'L’heure de fin doit être après l’heure de début.');
  const clash = db.schedule.find((s) => s.day === Number(day) && s.room === room && s.start < end && start < s.end);
  if (clash) return fail(res, 409, `La salle ${room} est déjà réservée de ${clash.start} à ${clash.end} ce jour-là.`);
  const slot = { id: uid(), subjectId, day: Number(day), start, end, room, type };
  db.schedule.push(slot);
  save();
  notify({ kind: 'schedule', title: `Emploi du temps : ${subjectOf(subjectId).name} ajouté`, text: `${type} le ${DAYS_FR[slot.day]} de ${start} à ${end}, salle ${room}`, tab: 'timetable', actor: req.user });
  res.status(201).json({ ...slot, subject: subjectOf(subjectId) });
});
app.delete('/api/schedule/:id', auth, only('prof'), (req, res) => {
  const i = db.schedule.findIndex((s) => s.id === req.params.id && ownsSubject(req.user, s.subjectId));
  if (i < 0) return fail(res, 404, 'Créneau introuvable.');
  const [gone] = db.schedule.splice(i, 1);
  save();
  notify({ kind: 'schedule', title: `Emploi du temps : ${subjectOf(gone.subjectId)?.name} retiré`, text: `Le ${DAYS_FR[gone.day]} de ${gone.start} à ${gone.end}, salle ${gone.room}`, tab: 'timetable', actor: req.user });
  res.json({ ok: true });
});

// ---------- exams & results ----------
app.get('/api/exams', auth, (req, res) => {
  const isProf = req.user.role === 'prof';
  const list = db.exams
    .filter((e) => !isProf || ownsSubject(req.user, e.subjectId))
    .map((e) => {
      const base = { ...e, subject: subjectOf(e.subjectId) };
      if (isProf) return base;
      const { results, ...rest } = base; // students never receive other students' grades
      const graded = e.published && results[req.user.id] !== undefined;
      const values = Object.values(results);
      return { ...rest, grade: graded ? results[req.user.id] : null, classAverage: e.published && values.length ? +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(2) : null };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  res.json(list);
});
app.post('/api/exams', auth, only('prof'), (req, res) => {
  const { subjectId, title, kind = 'exam', date, time = '08:30', room = '', duration = 60, coef = 1 } = req.body || {};
  if (!ownsSubject(req.user, subjectId)) return fail(res, 403, 'Choisissez une de vos matières.');
  if (!title?.trim() || !date) return fail(res, 400, 'Un titre et une date sont obligatoires.');
  const e = { id: uid(), subjectId, title: title.trim(), kind, date, time, room, duration: Number(duration), coef: Number(coef), published: false, results: {} };
  db.exams.push(e);
  save();
  notify({ kind: 'exam', title: `Nouvel examen : ${e.title}`, text: `${subjectOf(subjectId).name} · le ${new Date(date + 'T00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${time}${room ? ', salle ' + room : ''}`, tab: 'exams', actor: req.user });
  res.status(201).json({ ...e, subject: subjectOf(subjectId) });
});
app.put('/api/exams/:id/results', auth, only('prof'), (req, res) => {
  const e = db.exams.find((x) => x.id === req.params.id && ownsSubject(req.user, x.subjectId));
  if (!e) return fail(res, 404, 'Examen introuvable.');
  const { results = {}, published } = req.body || {};
  const clean = {};
  for (const [sid, v] of Object.entries(results)) {
    if (v === '' || v === null) continue;
    const n = Number(v);
    if (Number.isNaN(n) || n < 0 || n > 20) return fail(res, 400, 'Les notes doivent être comprises entre 0 et 20.');
    clean[sid] = n;
  }
  e.results = clean;
  const wasPublished = e.published;
  if (typeof published === 'boolean') e.published = published;
  save();
  if (e.published && !wasPublished) notify({ kind: 'exam', title: `Notes publiées : ${e.title}`, text: subjectOf(e.subjectId).name, tab: 'exams', actor: req.user });
  res.json({ ...e, subject: subjectOf(e.subjectId) });
});
app.delete('/api/exams/:id', auth, only('prof'), (req, res) => {
  const i = db.exams.findIndex((x) => x.id === req.params.id && ownsSubject(req.user, x.subjectId));
  if (i < 0) return fail(res, 404, 'Examen introuvable.');
  const [gone] = db.exams.splice(i, 1);
  save();
  notify({ kind: 'exam', title: `Examen annulé : ${gone.title}`, text: subjectOf(gone.subjectId)?.name, tab: 'exams', actor: req.user });
  res.json({ ok: true });
});

// ---------- attendance ----------
const sessionView = (s) => {
  const open = s.open && new Date(s.expiresAt) > new Date();
  const counts = { present: 0, late: 0, absent: 0 };
  Object.values(s.records).forEach((v) => counts[v]++);
  return { ...s, open, subject: subjectOf(s.subjectId), counts };
};

app.get('/api/attendance/sessions', auth, only('prof'), (req, res) => {
  const list = db.sessions.filter((s) => ownsSubject(req.user, s.subjectId)).map(sessionView);
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(list);
});
app.post('/api/attendance/sessions', auth, only('prof'), (req, res) => {
  const { subjectId, requireCode = false, start, end } = req.body || {};
  if (!ownsSubject(req.user, subjectId)) return fail(res, 403, 'Choisissez une de vos matières.');
  const hol = holidayOn();
  if (hol) return fail(res, 409, `C’est un jour libre (${hol.name}) : aucune séance ne peut commencer.`);
  if (db.sessions.some((x) => liveSession(x) && ownsSubject(req.user, x.subjectId))) return fail(res, 409, 'Une séance est déjà en cours. Fermez-la avant d’en ouvrir une autre.');
  const hm = /^\d{2}:\d{2}$/;
  if ((start && !hm.test(start)) || (end && !hm.test(end))) return fail(res, 400, 'Utilisez le format HH:MM pour le début et la fin.');
  const at = (t) => { const d = new Date(); const [h, m] = t.split(':').map(Number); d.setHours(h, m, 0, 0); return d; };
  const now = new Date();
  const startAt = start ? at(start) : now;
  const endAt = end ? at(end) : new Date(startAt.getTime() + 90 * 60000);
  if (endAt <= startAt) return fail(res, 400, 'La séance doit se terminer après son début.');
  if (endAt <= now) return fail(res, 400, 'Cette heure de fin est déjà passée.');
  const records = {};
  students().forEach((st) => { records[st.id] = 'absent'; });
  const s = {
    id: uid(), subjectId, createdAt: now.toISOString(), startAt: startAt.toISOString(), endAt: endAt.toISOString(),
    code: String(Math.floor(100000 + Math.random() * 900000)),
    expiresAt: endAt.toISOString(), open: true, requireCode: !!requireCode, times: {}, records,
  };
  db.sessions.push(s);
  save();
  notify({ kind: 'attendance', title: `Pointage ouvert : ${subjectOf(subjectId).name}`, text: `${req.user.name} a ouvert l’appel, de ${hmFr(s.startAt)} à ${hmFr(s.endAt)}.`, tab: 'attendance', actor: req.user, to: 'students' });
  res.status(201).json(sessionView(s));
});
app.post('/api/attendance/sessions/:id/extend', auth, only('prof'), (req, res) => {
  const s = db.sessions.find((x) => x.id === req.params.id && ownsSubject(req.user, x.subjectId) && liveSession(x));
  if (!s) return fail(res, 404, 'Aucune séance en cours à prolonger.');
  const minutes = Math.min(60, Math.max(5, Number(req.body?.minutes) || 10));
  s.endAt = new Date(new Date(s.endAt || s.expiresAt).getTime() + minutes * 60000).toISOString();
  s.expiresAt = s.endAt;
  save();
  res.json(sessionView(s));
});
app.put('/api/attendance/sessions/:id/records', auth, only('prof'), (req, res) => {
  const s = db.sessions.find((x) => x.id === req.params.id && ownsSubject(req.user, x.subjectId));
  if (!s) return fail(res, 404, 'Séance introuvable.');
  const { studentId, status } = req.body || {};
  if (!s.records[studentId] || !['present', 'late', 'absent'].includes(status)) return fail(res, 400, 'Statut invalide.');
  s.records[studentId] = status;
  s.times = s.times || {};
  if (status === 'absent') delete s.times[studentId]; else if (!s.times[studentId]) s.times[studentId] = new Date().toISOString();
  save();
  notify({ kind: 'attendance', title: `Présence corrigée : ${subjectOf(s.subjectId).name}`, text: `Vous êtes maintenant noté(e) « ${{ present: 'présent', late: 'en retard', absent: 'absent' }[status]} ».`, tab: 'attendance', actor: req.user, to: [studentId] });
  res.json(sessionView(s));
});
app.post('/api/attendance/sessions/:id/close', auth, only('prof'), (req, res) => {
  const s = db.sessions.find((x) => x.id === req.params.id && ownsSubject(req.user, x.subjectId));
  if (!s) return fail(res, 404, 'Séance introuvable.');
  s.open = false;
  save();
  const n = Object.values(s.records).filter((v) => v !== 'absent').length;
  notify({ kind: 'attendance', title: `Pointage fermé : ${subjectOf(s.subjectId).name}`, text: `${n}/${Object.keys(s.records).length} étudiants présents.`, tab: 'attendance', actor: req.user, to: [req.user.id] });
  res.json(sessionView(s));
});

app.post('/api/attendance/checkin', auth, only('student'), (req, res) => {
  const code = String(req.body?.code || '').trim();
  const { sessionId } = req.body || {};
  let s;
  if (sessionId) {
    s = db.sessions.find((x) => x.id === sessionId && liveSession(x));
    if (s && s.requireCode && code !== s.code) return fail(res, 403, 'Votre enseignant demande le code affiché au tableau.');
  } else s = db.sessions.find((x) => liveSession(x) && x.code === code);
  if (!s) return fail(res, 404, 'Cette séance est fermée ou le code est faux. Demandez à votre enseignant.');
  const startAt = new Date(s.startAt || s.createdAt);
  if (Date.now() < startAt.getTime() - EARLY_MIN * 60000) return fail(res, 409, `Le pointage ouvre à ${pad(new Date(startAt.getTime() - EARLY_MIN * 60000).getHours())}:${pad(new Date(startAt.getTime() - EARLY_MIN * 60000).getMinutes())}.`);
  if (s.records[req.user.id] !== 'absent') return fail(res, 409, 'Vous êtes déjà pointé(e) pour cette séance.');
  const minutes = (Date.now() - startAt) / 60000;
  s.records[req.user.id] = minutes > LATE_AFTER_MIN ? 'late' : 'present';
  s.times = s.times || {};
  s.times[req.user.id] = new Date().toISOString();
  save();
  notify({ kind: 'attendance', title: `${req.user.name} a pointé : ${subjectOf(s.subjectId).name}`, text: s.records[req.user.id] === 'late' ? 'Arrivé(e) en retard.' : 'Présent(e) à l’heure.', tab: 'attendance', actor: req.user, to: [profOf(s.subjectId)] });
  res.json({ status: s.records[req.user.id], at: s.times[req.user.id], subject: subjectOf(s.subjectId) });
});

// What is happening right now? (current séance from the timetable + live attendance session + holidays)
app.get('/api/attendance/now', auth, (req, res) => {
  const isProf = req.user.role === 'prof';
  const mine = (slot) => !isProf || ownsSubject(req.user, slot.subjectId);
  const holiday = holidayOn();
  const open = holiday ? null : db.sessions.filter((x) => liveSession(x) && (!isProf || ownsSubject(req.user, x.subjectId))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  let session = null;
  if (open) {
    const startAt = open.startAt || open.createdAt, endAt = open.endAt || open.expiresAt;
    const opensAt = new Date(new Date(startAt).getTime() - EARLY_MIN * 60000).toISOString();
    const base = { id: open.id, subject: subjectOf(open.subjectId), createdAt: open.createdAt, startAt, endAt, expiresAt: open.expiresAt, opensAt, canCheckIn: Date.now() >= new Date(opensAt), requireCode: !!open.requireCode, total: Object.keys(open.records).length };
    session = isProf ? { ...base, ...sessionView(open), startAt, endAt, opensAt, canCheckIn: base.canCheckIn } : { ...base, myStatus: open.records[req.user.id], myTime: (open.times || {})[req.user.id] || null }; // students never see the code or other students
  }
  res.json({ now: new Date().toISOString(), holiday, slot: slotNow(mine), next: slotNext(mine), session });
});

// ---------- holidays ----------
app.get('/api/holidays', auth, (_req, res) => {
  const today = localDate();
  const list = [...db.holidays].sort((a, b) => a.from.localeCompare(b.from));
  res.json({ list, current: holidayOn(today), next: list.find((h) => h.from > today) || null });
});
app.post('/api/holidays', auth, only('prof'), (req, res) => {
  const { name, from, to } = req.body || {};
  if (!name?.trim() || !from || !to) return fail(res, 400, 'Donnez un nom, un premier et un dernier jour.');
  if (to < from) return fail(res, 400, 'Le dernier jour ne peut pas être avant le premier.');
  const h = { id: uid(), name: name.trim(), from, to };
  db.holidays.push(h);
  save();
  notify({ kind: 'holiday', title: `Jours libres ajoutés : ${h.name}`, text: `Du ${new Date(from + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} au ${new Date(to + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} : aucun cours.`, tab: 'timetable', actor: req.user });
  res.status(201).json(h);
});
app.delete('/api/holidays/:id', auth, only('prof'), (req, res) => {
  const i = db.holidays.findIndex((h) => h.id === req.params.id);
  if (i < 0) return fail(res, 404, 'Période introuvable.');
  const [gone] = db.holidays.splice(i, 1);
  if (gone.weather) db.weatherDismissed = gone.from; // annulation respectée ce jour-là
  save();
  notify({ kind: 'holiday', title: `Jours libres retirés : ${gone.name}`, text: 'Les cours reprennent normalement ces jours-là.', tab: 'timetable', actor: req.user });
  res.json({ ok: true });
});

// Statistics for the teacher
app.get('/api/attendance/stats', auth, only('prof'), (req, res) => {
  const mineSubjects = db.subjects.filter((s) => s.profId === req.user.id);
  const sess = db.sessions.filter((s) => ownsSubject(req.user, s.subjectId) && !liveSession(s)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const rateOf = (list) => { const tot = list.reduce((a, s) => a + Object.keys(s.records).length, 0); const att = list.reduce((a, s) => a + Object.values(s.records).filter((v) => v !== 'absent').length, 0); return tot ? Math.round((att / tot) * 100) : null; };
  const perSubject = mineSubjects.map((sub) => ({ subject: sub, sessions: sess.filter((s) => s.subjectId === sub.id).length, rate: rateOf(sess.filter((s) => s.subjectId === sub.id)) }));
  const perStudent = students().map((st) => {
    const rows = sess.filter((s) => s.records[st.id]).map((s) => s.records[st.id]);
    const absent = rows.filter((v) => v === 'absent').length, late = rows.filter((v) => v === 'late').length;
    return { student: publicUser(st), sessions: rows.length, absent, late, rate: rows.length ? Math.round(((rows.length - absent) / rows.length) * 100) : null };
  }).sort((a, b) => b.absent - a.absent || a.student.name.localeCompare(b.student.name));
  const trend = sess.slice(-8).map((s) => ({ id: s.id, createdAt: s.createdAt, subject: subjectOf(s.subjectId), rate: rateOf([s]) }));
  res.json({ overall: rateOf(sess), sessions: sess.length, perSubject, perStudent, trend });
});

app.get('/api/attendance/me', auth, only('student'), (req, res) => {
  const mine = db.sessions.filter((s) => s.records[req.user.id]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const history = mine.map((s) => ({ id: s.id, createdAt: s.createdAt, subject: subjectOf(s.subjectId), status: s.open && new Date(s.expiresAt) > new Date() && s.records[req.user.id] === 'absent' ? 'pending' : s.records[req.user.id] }));
  const perSubject = db.subjects.map((sub) => {
    const rows = history.filter((h) => h.subject.id === sub.id && h.status !== 'pending');
    const attended = rows.filter((r) => r.status !== 'absent').length;
    return { subject: sub, total: rows.length, attended, late: rows.filter((r) => r.status === 'late').length, rate: rows.length ? Math.round((attended / rows.length) * 100) : null };
  });
  res.json({ history, perSubject });
});

require('./homework')(app, auth, only, { notify, subjectOf, ownsSubject, students, publicUser, fail, profOf });
require('./live-context')(app, auth, only, { notify });
require('./session-sim')(app, auth, only, { notify, subjectOf, students, fail });

// ---------- notifications ----------
app.get('/api/notifications', auth, (req, res) => {
  const lastRead = db.notifRead[req.user.id] || '';
  const seen = new Set(db.notifSeen[req.user.id] || []);
  const list = db.notifications.filter((n) => visibleTo(n, req.user)).slice(-200).reverse()
    .map((n) => ({ ...n, mine: n.actorId === req.user.id, unread: n.actorId !== req.user.id && n.at > lastRead && !seen.has(n.id), actor: n.actorId ? publicUser(db.users.find((u) => u.id === n.actorId) || { id: '', name: '?', email: '', role: '', color: '#888' }) : null }));
  res.json({ list, unread: list.filter((n) => n.unread).length, lastRead });
});
app.post('/api/notifications/read', auth, (req, res) => { db.notifRead[req.user.id] = new Date().toISOString(); db.notifSeen[req.user.id] = []; save(); res.json({ ok: true }); });
// une seule notification lue (ouverte ou « Voir ») : les autres restent non lues
app.post('/api/notifications/:id/read', auth, (req, res) => {
  const ids = db.notifSeen[req.user.id] || (db.notifSeen[req.user.id] = []);
  if (!ids.includes(req.params.id)) ids.push(req.params.id);
  if (ids.length > 500) ids.splice(0, ids.length - 500);
  save(); res.json({ ok: true });
});
app.use((_req, res) => fail(res, 404, 'Introuvable.'));
app.listen(PORT, () => console.log(`Smart Classroom API on http://localhost:${PORT}`));
