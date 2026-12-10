// Simulation de situations de séance (comme la simulation météo) :
// la séance va commencer, la séance se termine, l'enseignant est absent.
// L'enseignant déclenche un scénario d'un clic ; tout le monde reçoit une alerte simple.
const { db, save, uid } = require('./db');

const pad = (n) => String(n).padStart(2, '0');
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// « de Développement Web », « d’Intelligence artificielle »
const de = (name) => (/^[aeiouyàâéèêîïôûhAEIOUYÀÂÉÈÊÎÏÔÛH]/.test(name) ? 'd’' : 'de ') + name;
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

module.exports = (app, auth, only, { notify, subjectOf, students, fail }) => {
  // Retire tout ce qu'une simulation précédente a créé (les vraies séances ne sont jamais touchées).
  db.sessionSims = db.sessionSims || {};
  delete db.sessionSim;
  function clear(user) {
    const mine = new Set(db.subjects.filter((x) => x.profId === user.id).map((x) => x.id));
    db.sessions = db.sessions.filter((s) => !(s.sim && (s.simBy === user.id || mine.has(s.subjectId))));
    delete db.sessionSims[user.id];
    save();
  }

  // Le cours de l'enseignant le plus proche : celui en cours, sinon le prochain aujourd'hui, sinon sa première matière.
  // Pour un étudiant : n'importe quel cours de l'emploi du temps.
  function pickClass(user) {
    const mine = db.subjects.filter((s) => user.role !== 'prof' || s.profId === user.id).map((s) => s.id);
    const now = hm(new Date());
    for (let k = 0; k < 60; k++) { // 60 jours : on saute les vacances
      const d = new Date(); d.setDate(d.getDate() + k);
      const ds = localDate(d);
      if (db.holidays.some((h) => h.from <= ds && ds <= h.to)) continue;
      const slot = db.schedule.filter((s) => mine.includes(s.subjectId) && s.day === d.getDay() && (k > 0 || now < s.end)).sort((a, b) => a.start.localeCompare(b.start))[0];
      if (slot) return { slot, subjectId: slot.subjectId, room: slot.room, date: ds, inDays: k };
    }
    return { slot: null, subjectId: mine[0], room: 'B12', date: localDate(), inDays: null };
  }
  const whenFr = (date, k) => k === null ? 'prévu' : k === 0 ? 'd’aujourd’hui' : k === 1 ? 'de demain' : 'du ' + new Date(date + 'T00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  function makeSession(subjectId, room, startAt, endAt, by) {
    const records = {};
    students().forEach((st) => { records[st.id] = 'absent'; });
    const s = { id: uid(), sim: true, simBy: by, subjectId, room, createdAt: new Date().toISOString(), startAt: startAt.toISOString(), endAt: endAt.toISOString(),
      code: String(Math.floor(100000 + Math.random() * 900000)), expiresAt: endAt.toISOString(), open: true, requireCode: false, times: {}, records };
    db.sessions.push(s);
    return s;
  }

  // Ce que chacun voit (un seul bandeau, en langage simple).
  // étudiant : la simulation la plus récente encore valable ; enseignant : la sienne
  function view(user) {
    const all = Object.values(db.sessionSims).sort((a, b) => b.at.localeCompare(a.at));
    // enseignant : sa simulation, sinon celle qu'un étudiant a lancée sur un de ses cours
    const cands = user.role === 'prof' ? [db.sessionSims[user.id], ...all.filter((x) => subjectOf(x.subjectId)?.profId === user.id)] : all;
    for (const sim of cands) { const v = sim && viewOne(user, sim); if (v?.mode) return v; }
    return { mode: null };
  }
  function viewOne(user, sim) {
    if ((sim.mode === 'absent' ? sim.date : sim.on) < localDate()) return null; // expirée
    const sub = de(subjectOf(sim.subjectId)?.name || 'votre cours');
    const s = sim.sessionId && db.sessions.find((x) => x.id === sim.sessionId);
    if (sim.mode !== 'absent' && (!s || new Date(s.endAt) <= new Date())) return null; // séance finie : plus d'alerte
    const isStudent = user.role === 'student';
    const pointed = isStudent && s && s.records[user.id] && s.records[user.id] !== 'absent';
    const min = s ? Math.max(0, Math.round(((sim.mode === 'debut' ? new Date(s.startAt) : new Date(s.endAt)) - Date.now()) / 60000)) : 0;
    const base = { mode: sim.mode, subject: sub, room: sim.room, slotId: sim.slotId || null, date: sim.date, start: sim.start, end: sim.end };
    if (sim.mode === 'debut') return { ...base, title: min > 0 ? `Le cours ${sub} commence dans ${min} min` : `Le cours ${sub} commence maintenant`,
      text: isStudent ? (pointed ? `Salle ${sim.room}. Votre présence est enregistrée.` : `Rendez-vous en salle ${sim.room} et pensez à pointer votre présence.`) : `Salle ${sim.room}. Le pointage est ouvert pour les étudiants.`,
      action: isStudent && !pointed ? 'Je pointe' : null };
    if (sim.mode === 'fin') return { ...base, title: min > 0 ? `Le cours ${sub} se termine dans ${min} min` : `Le cours ${sub} se termine`,
      text: isStudent ? (pointed ? 'Votre présence est bien enregistrée.' : 'Vous n’avez pas encore pointé : faites-le avant la fin du cours.') : 'Pensez à vérifier la liste de présence avant de fermer l’appel.',
      action: isStudent && !pointed ? 'Je pointe' : null };
    return { ...base, title: `Cours ${sub} annulé : enseignant absent`, text: sim.absentText, action: null };
  }

  app.get('/api/session-sim', auth, (req, res) => res.json(view(req.user)));

  // ouvert aux étudiants aussi : chacun peut tester l'adaptation séance
  app.post('/api/session-sim', auth, (req, res) => {
    const mode = req.body?.mode ?? null;
    if (![null, 'debut', 'fin', 'absent'].includes(mode)) return fail(res, 400, 'Scénario inconnu.');
    clear(req.user);
    if (!mode) return res.json(view(req.user));
    const { slot, subjectId, room, date, inDays } = pickClass(req.user);
    if (!subjectId) return fail(res, 400, 'Vous n’avez aucune matière.');
    const sub = de(subjectOf(subjectId).name), now = Date.now();
    const sim = { mode, subjectId, room, by: req.user.id, at: new Date().toISOString(), on: localDate(), date: mode === 'absent' ? date : localDate(), slotId: slot?.id || null, start: slot?.start || null, end: slot?.end || null, profName: req.user.name };
    if (mode === 'debut') {
      const s = makeSession(subjectId, room, new Date(now + 5 * 60000), new Date(now + 95 * 60000), req.user.id);
      sim.sessionId = s.id;
      notify({ kind: 'attendance', title: `Le cours ${sub} commence dans 5 minutes`, text: `Rendez-vous en salle ${room}. Pensez à pointer votre présence.`, tab: 'home', actor: req.user });
    } else if (mode === 'fin') {
      const s = makeSession(subjectId, room, new Date(now - 85 * 60000), new Date(now + 5 * 60000), req.user.id);
      sim.sessionId = s.id;
      notify({ kind: 'attendance', title: `Le cours ${sub} se termine dans 5 minutes`, text: 'Si vous n’avez pas encore pointé, faites-le maintenant.', tab: 'home', actor: req.user });
    } else {
      const prof = req.user.role === 'prof' ? req.user : db.users.find((u) => u.id === subjectOf(subjectId)?.profId);
      sim.absentText = `${prof?.name || 'L’enseignant'} ne peut pas assurer le cours ${whenFr(date, inDays)}${slot ? ` de ${slot.start} à ${slot.end} (salle ${slot.room})` : ''}. Il n’aura pas lieu.`;
      notify({ kind: 'schedule', title: `Cours ${sub} annulé : enseignant absent`, text: sim.absentText, tab: 'timetable', actor: req.user });
    }
    db.sessionSims[req.user.id] = sim;
    save();
    res.status(201).json(view(req.user));
  });
};
