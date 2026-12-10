// Contexte réel : météo (Open-Meteo) et salles déclarées par les personnes.
const { db, save, uid } = require('./db');
const URL_METEO = 'https://api.open-meteo.com/v1/forecast?latitude=36.8189&longitude=10.1658'
  + '&current=temperature_2m,weather_code,wind_speed_10m,precipitation'
  + '&daily=precipitation_sum,wind_gusts_10m_max,temperature_2m_max,temperature_2m_min,weather_code&timezone=Africa%2FTunis&forecast_days=1';
// Seuils choisis pour le projet (pas des seuils officiels).
const ALERT = { rain: 50, gust: 90 };       // alerte : les cours sont suspendus (jour libre)
const WATCH = { rain: 20, gust: 60 };       // vigilance : simple avertissement
const STORM_CODES = [65, 67, 75, 82, 86, 95, 96, 99]; // fortes pluies, neige, averses violentes, orages
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date());
// Scénarios simulables (bouton « Tester l'adaptation météo ») : grave, normale, pluie légère, service indisponible.
const DEMO = {
  alerte: { rain: 80, gust: 95, code: 95, temp: 11 },    // météo grave : cours suspendus, jour libre
  vigilance: { rain: 25, gust: 65, code: 63, temp: 13 },
  normale: { rain: 0, gust: 22, code: 1, temp: 19 },     // beau temps : aucune alerte
  pluie: { rain: 4, gust: 35, code: 61, temp: 15 },      // pluie légère : penser au parapluie
  panne: null,                                           // service météo injoignable
};
const RAIN_CODES = [51, 53, 55, 56, 57, 61, 63, 66, 80, 81];
let status = { ok: false, checkedAt: null };
let demoMode = process.env.WEATHER_DEMO ? 'alerte' : null;
let run = 0; // seule la lecture la plus récente compte (une lecture réseau lente n'écrase pas une simulation)

const describe = (code) => code === 0 ? 'Ciel dégagé' : code <= 2 ? 'Peu nuageux' : code === 3 ? 'Couvert' : code <= 48 ? 'Brouillard'
  : code <= 57 ? 'Bruine' : code <= 67 ? 'Pluie' : code <= 77 ? 'Neige' : code <= 82 ? 'Averses' : code <= 86 ? 'Averses de neige' : 'Orage';

module.exports = (app, auth, only, { notify }) => {
  async function checkWeather() {
    const me = ++run;
    try {
      let w;
      if (demoMode === 'panne') throw new Error('service injoignable');
      if (demoMode) { const d = DEMO[demoMode]; w = { rain: d.rain, gust: d.gust, code: d.code, temp: d.temp, tmin: d.temp - 3, tmax: d.temp + 2, wind: d.gust - 30 }; }
      else {
        const res = await fetch(URL_METEO, { signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const { daily, current } = await res.json();
        w = { rain: daily.precipitation_sum[0], gust: daily.wind_gusts_10m_max[0], code: daily.weather_code[0], tmin: daily.temperature_2m_min[0], tmax: daily.temperature_2m_max[0],
          temp: current?.temperature_2m ?? null, wind: current?.wind_speed_10m ?? null };
      }
      if (me !== run) return;
      if (typeof w.rain !== 'number' || typeof w.gust !== 'number') throw new Error('valeur manquante');
      const level = w.rain >= ALERT.rain || w.gust >= ALERT.gust ? 'alerte'
        : w.rain >= WATCH.rain || w.gust >= WATCH.gust || STORM_CODES.includes(w.code) ? 'vigilance'
        : w.rain >= 0.5 || RAIN_CODES.includes(w.code) ? 'pluie' : 'ok';
      const advice = level === 'alerte' ? 'Conditions dangereuses : les cours du jour sont suspendus. Restez chez vous si possible.'
        : level === 'vigilance' ? 'Prévoyez un parapluie et un peu d’avance pour venir en cours.'
        : level === 'pluie' ? 'N’oubliez pas votre parapluie. Les cours ont lieu normalement.' : 'Beau temps, aucune alerte : les cours ont lieu normalement.';
      status = { ok: true, ...w, label: describe(w.code), level, advice, checkedAt: new Date().toISOString(), demo: !!demoMode };
      const day = today();
      const key = `meteo:${day}:${level}`;
      if (level !== 'ok' && !db.reminders.includes(key)) {
        db.reminders.push(key);
        // textes simples, sans chiffres techniques ni mention de test
        const MSG = {
          alerte: ['Alerte météo : orage violent aujourd’hui', 'Les cours d’aujourd’hui sont suspendus. Restez à l’abri et ne vous déplacez pas.'],
          vigilance: ['Météo difficile aujourd’hui', 'Prenez un parapluie et partez un peu plus tôt pour arriver à l’heure.'],
          pluie: ['Un peu de pluie aujourd’hui', 'Pensez à prendre un parapluie. Les cours ont lieu normalement.'],
        }[level];
        notify({ kind: 'weather', title: MSG[0], text: MSG[1], tab: 'home' });
      }
      const covered = db.holidays.some((h) => h.from <= day && day <= h.to);
      if (level === 'alerte' && !covered && db.weatherDismissed !== day) {
        db.holidays.push({ id: uid(), weather: true, test: !!demoMode, from: day, to: day,
          name: 'Alerte météo : orage violent' });
        save();
      }
    } catch (e) { if (me === run) status = { ok: false, error: e.message, checkedAt: new Date().toISOString(), demo: demoMode === 'panne' }; } // panne = aucune décision
  }

  checkWeather(); setInterval(checkWeather, 15 * 60000);
  app.get('/api/weather', auth, (_req, res) => res.json(status));
  // Démonstration : l'enseignant simule une météo difficile pour tester l'adaptation au contexte.
  // ouvert à tous (enseignants et étudiants) pour tester l'adaptation météo
  app.post('/api/weather/demo', auth, async (req, res) => {
    const mode = req.body?.mode;
    if (mode !== null && !(mode in DEMO)) return res.status(400).json({ error: 'Mode inconnu.' });
    demoMode = mode;
    // chaque nouveau scénario repart de zéro : on retire le jour libre et les rappels de test précédents
    { db.holidays = db.holidays.filter((h) => !h.test); db.reminders = db.reminders.filter((k) => !k.startsWith('meteo:')); save(); }
    await checkWeather();
    res.json(status);
  });

  const ROOMS = require('../client/src/context/campus.json').rooms.map((r) => r.name);
  const positions = new Map(); // en mémoire, expire après 15 min
  app.post('/api/positions', auth, (req, res) => {
    const room = req.body?.room;
    if (room !== null && !ROOMS.includes(room)) return res.status(400).json({ error: 'Salle inconnue.' });
    if (room) positions.set(req.user.id, { student: req.user.role === 'prof' ? req.user.name : req.user.name.split(' ')[0], role: req.user.role, room, at: Date.now() });
    else positions.delete(req.user.id);
    res.json({ ok: true });
  });
  app.get('/api/positions', auth, (req, res) =>
    res.json([...positions].filter(([, p]) => Date.now() - p.at < 15 * 60000).map(([id, p]) => ({ ...p, mine: id === req.user.id }))));
};
