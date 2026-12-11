// Petite base de données dans un fichier JSON : aucune installation. Remplaçable plus tard par MongoDB/PostgreSQL.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const FILE = path.join(__dirname, 'db.json');
const uid = () => crypto.randomUUID();
const daysAgo = (n, h = 9) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const daysAhead = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const at = (days, hhmm) => { const d = new Date(); d.setDate(d.getDate() + days); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0); return d.toISOString(); };

function seed() {
  const hash = bcrypt.hashSync('demo1234', 8);
  const profs = [
    { id: 'p1', name: 'Pr. Salma Ben Ali', email: 'prof@demo.com', role: 'prof', color: '#0F6B6B' },
    { id: 'p2', name: 'Pr. Karim Trabelsi', email: 'prof2@demo.com', role: 'prof', color: '#9A4D1F' },
  ];
  const names = ['Nour Hamdi', 'Yassine Gharbi', 'Ines Mejri', 'Amine Saidi', 'Rim Jlassi', 'Omar Khelifi'];
  const colors = ['#5B4BC4', '#B23A6B', '#2F7D4F', '#1F6FB2', '#A0701A', '#7A3FA0'];
  const students = names.map((n, i) => ({ id: 's' + (i + 1), name: n, email: `student${i + 1}@demo.com`, role: 'student', color: colors[i] }));
  const users = [...profs, ...students].map((u) => ({ ...u, passHash: hash }));

  const subjects = [
    { id: 'web', name: 'Développement Web', profId: 'p1', color: '#0F6B6B' },
    { id: 'db', name: 'Bases de données', profId: 'p1', color: '#1F6FB2' },
    { id: 'ai', name: 'Intelligence artificielle', profId: 'p2', color: '#9A4D1F' },
  ];
  const slot = (subjectId, day, start, end, room, type) => ({ id: uid(), subjectId, day, start, end, room, type });
  const schedule = [
    slot('web', 1, '08:30', '10:00', 'B12', 'Cours'), slot('ai', 1, '10:15', '11:45', 'Amphi A', 'Cours'),
    slot('db', 2, '08:30', '10:00', 'B14', 'TD'), slot('web', 2, '14:00', '17:00', 'Lab 3', 'TP'),
    slot('ai', 3, '10:15', '11:45', 'B12', 'TD'), slot('db', 4, '08:30', '10:00', 'Amphi A', 'Cours'),
    slot('ai', 4, '14:00', '17:00', 'Lab 1', 'TP'), slot('web', 5, '10:15', '11:45', 'B14', 'TD'),
  ];
  const posts = [
    { id: uid(), authorId: 'p1', subjectId: 'web', kind: 'course', ...FR_POSTS['Chapter 4 – React state & effects'], attachment: null, pinned: true, createdAt: daysAgo(1) },
    { id: uid(), authorId: 'p2', subjectId: 'ai', kind: 'announcement', ...FR_POSTS['Lab 2 moved to Lab 1'], attachment: null, pinned: false, createdAt: daysAgo(2) },
    { id: uid(), authorId: 'p1', subjectId: 'db', kind: 'report', ...FR_POSTS['Session report – normalization'], attachment: null, pinned: false, createdAt: daysAgo(4) },
    { id: uid(), authorId: 'p2', subjectId: 'ai', kind: 'free', ...FR_POSTS['Good reads for the weekend'], attachment: null, pinned: false, createdAt: daysAgo(6) },
  ];
  const exams = [
    { id: uid(), subjectId: 'db', title: 'Quiz 1 – Jointures SQL', kind: 'quiz', date: daysAgo(10).slice(0, 10), time: '09:00', room: 'B14', duration: 30, coef: 1, published: true,
      results: { s1: 16, s2: 12.5, s3: 14, s4: 9, s5: 17.5, s6: 11 } },
    { id: uid(), subjectId: 'web', title: 'Examen de mi-semestre', kind: 'exam', date: daysAhead(9), time: '08:30', room: 'Amphi A', duration: 90, coef: 2, published: false, results: {} },
    { id: uid(), subjectId: 'ai', title: 'TP noté – arbres de décision', kind: 'lab', date: daysAhead(15), time: '14:00', room: 'Lab 1', duration: 120, coef: 1, published: false, results: {} },
  ];
  const mkSession = (subjectId, n, absent = []) => {
    const records = {};
    students.forEach((s) => { records[s.id] = absent.includes(s.id) ? 'absent' : 'present'; });
    return { id: uid(), subjectId, createdAt: daysAgo(n), code: null, expiresAt: null, open: false, requireCode: false, times: {}, records };
  };
  const sessions = [mkSession('web', 14, ['s2']), mkSession('ai', 13, ['s1', 's4']), mkSession('db', 12), mkSession('web', 7, ['s4']), mkSession('db', 5, ['s1'])];
  const holidays = [{ id: uid(), name: 'Vacances d’hiver', from: daysAhead(28), to: daysAhead(42) }];
  return { users, subjects, schedule, posts, comments: [], exams, sessions, holidays, lang: 'fr' };
}

// ---------- traduction des données de démonstration (bases créées avant la version française) ----------
const FR_SUBJECTS = { 'Web Development': 'Développement Web', Databases: 'Bases de données', 'Artificial Intelligence': 'Intelligence artificielle' };
const FR_TYPES = { Lecture: 'Cours', Tutorial: 'TD', Lab: 'TP' };
const FR_POSTS = {
  'Chapter 4 – React state & effects': { title: 'Chapitre 4 – État et effets en React', body: 'Les diapositives et le dépôt du live-coding sont joints. Lisez la partie sur le nettoyage de useEffect avant mardi.' },
  'Lab 2 moved to Lab 1': { title: 'Le TP 2 passe au Lab 1', body: 'Le TP de jeudi aura lieu au Lab 1 à cause de travaux de maintenance au Lab 3.' },
  'Session report – normalization': { title: 'Compte rendu de séance – normalisation', body: 'Nous avons vu de la 1FN à la FNBC. Devoir : normaliser le schéma de la bibliothèque et l’apporter au prochain TD.' },
  'Good reads for the weekend': { title: 'Lectures pour le week-end', body: 'Pour aller plus loin que le programme : essayez un petit projet avec scikit-learn sur vos propres données.' },
};
const FR_EXAMS = { 'Quiz 1 – SQL joins': 'Quiz 1 – Jointures SQL', 'Mid-term exam': 'Examen de mi-semestre', 'Lab test – decision trees': 'TP noté – arbres de décision' };
function toFrench(d) {
  d.subjects.forEach((s) => { s.name = FR_SUBJECTS[s.name] || s.name; });
  d.schedule.forEach((s) => { s.type = FR_TYPES[s.type] || s.type; });
  d.posts.forEach((p) => { const t = FR_POSTS[p.title]; if (t) Object.assign(p, t); });
  d.exams.forEach((e) => { e.title = FR_EXAMS[e.title] || e.title; });
  d.holidays.forEach((h) => { if (/^winter holidays$/i.test(h.name)) h.name = 'Vacances d’hiver'; });
  d.lang = 'fr';
}

let db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : seed();
db.holidays = db.holidays || [];
if (db.lang !== 'fr') toFrench(db);
db.notifications = db.notifications || [];   // journal de tout ce qui se passe (enseignants et étudiants)
db.notifRead = db.notifRead || {};           // userId -> date de dernière lecture (« tout marquer comme lu »)
db.notifSeen = db.notifSeen || {};           // userId -> ids des notifications lues une par une
db.reminders = db.reminders || [];           // clés des rappels déjà envoyés (2 h / 10 min)
if (!db.homeworks) {                         // devoirs + rendus
  db.homeworks = [
    { id: uid(), subjectId: 'web', authorId: 'p1', title: 'Mini-projet : liste de tâches en React', body: 'Réalisez une liste de tâches avec ajout, suppression et filtre. Rendez le lien du dépôt ou une archive .zip.', attachment: null, dueAt: at(2, '23:59'), createdAt: daysAgo(1, 10) },
    { id: uid(), subjectId: 'db', authorId: 'p1', title: 'Normaliser le schéma de la bibliothèque', body: 'Passez le schéma fourni en FNBC et justifiez chaque étape.', attachment: null, dueAt: at(0, '23:30'), createdAt: daysAgo(3, 11) },
    { id: uid(), subjectId: 'ai', authorId: 'p2', title: 'Exercices sur les arbres de décision', body: 'Exercices 1 à 4 de la feuille de TD. Une photo lisible ou un PDF suffit.', attachment: null, dueAt: at(6, '18:00'), createdAt: daysAgo(2, 15) },
  ];
}
db.submissions = db.submissions || [];
const save = () => fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
save();
module.exports = { db, save, uid };
