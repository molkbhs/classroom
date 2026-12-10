import { useState } from 'react';
import { BellRing, Hourglass, UserX, CalendarClock, CircleCheck, CloudOff, RotateCcw, Umbrella, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, PartyPopper, Snowflake, Sun, Thermometer, TriangleAlert } from 'lucide-react';
import { api, useFetch } from '../api.js';
import { DAYS, Empty, Loading, SubjectTag, ago, dayAfter, fmtDateTime, inDays, longDate, useToast, weightedAvg, ymd } from '../ui.jsx';
import { NowCard, useHoliday } from '../live.jsx';
import { useApplied } from '../context/AdaptContext.js';
import { DueBadge } from './Homework.jsx';

const todayIdx = () => { const d = new Date().getDay(); return d >= 1 && d <= 5 ? d : 0; };
const SOON_DAYS = 7; // « devoirs proches » = échéance dans les 7 prochains jours
const WX = (code) => code == null ? Thermometer : code === 0 ? Sun : code <= 2 ? CloudSun : code === 3 ? Cloud : code <= 48 ? CloudFog : code <= 57 ? CloudDrizzle : code <= 67 ? CloudRain : code <= 77 ? Snowflake : code <= 82 ? CloudRain : code <= 86 ? CloudSnow : CloudLightning;
const WxIcon = ({ code, size = 44 }) => { const I = WX(code); return <I size={size} strokeWidth={1.75} />; };

// Scénarios météo simulables d'un clic (enseignant) : chacun montre comment l'application s'adapte.
const WX_SCENARIOS = [
  { mode: 'alerte', Icon: CloudLightning, tone: 'alerte', label: 'Météo grave', help: 'Orage violent : cours suspendus, jour libre dans l’emploi du temps, « bonnes vacances » sur l’aperçu.' },
  { mode: 'normale', Icon: Sun, tone: 'ok', label: 'Météo normale', help: 'Beau temps : aucune alerte, les cours ont lieu normalement.' },
  { mode: 'pluie', Icon: Umbrella, tone: 'pluie', label: 'Pluie légère', help: 'Quelques gouttes : rappel de prendre un parapluie, les cours sont maintenus.' },
  { mode: 'panne', Icon: CloudOff, tone: 'na', label: 'Service indisponible', help: 'Le service météo ne répond pas : aucune décision automatique n’est prise.' },
];

// Météo du jour, sensible au contexte : conseil adapté et alerte si les conditions sont mauvaises.
export function WeatherCard({ user, weather }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const w = weather?.data;
  const simulate = async (mode) => {
    setBusy(true);
    try { await api('/api/weather/demo', { method: 'POST', body: { mode } }); window.dispatchEvent(new Event('app-refresh')); toast(mode ? `Simulation : ${WX_SCENARIOS.find((s) => s.mode === mode)?.label.toLowerCase()}.` : 'Retour à la météo réelle.'); }
    catch (x) { toast(x.message, { type: 'err' }); }
    setBusy(false);
  };
  return (
    <section className={'card weather-card lvl-' + (w?.level || 'na')}>
      <div className="row between"><h2>Météo à Tunis</h2>{w?.demo && user.role === 'prof' && <span className="pill">Simulation</span>}</div>
      {!w ? <p className="muted">Lecture de la météo…</p> : !w.ok ? (
        <div className="wx-now wx-down"><span className="wx-icon" aria-hidden="true"><CloudOff size={44} strokeWidth={1.75} /></span><div><strong>Service météo indisponible</strong><span className="muted">Nous ne pouvons pas connaître la météo pour le moment. Les cours ont lieu normalement.</span></div></div>
      ) : (
        <>
          <div className="wx-now">
            <span className="wx-icon" aria-hidden="true"><WxIcon code={w.code} /></span>
            <div><strong className="wx-temp">{w.temp != null ? Math.round(w.temp) + ' °C' : '–'}</strong><span>{w.label} · min {Math.round(w.tmin)}° / max {Math.round(w.tmax)}°</span></div>
          </div>
          <ul className="plain wx-stats"><li>Pluie prévue <b>{w.rain} mm</b></li><li>Rafales <b>{w.gust} km/h</b></li></ul>
          <p className={'wx-advice ' + w.level}>{w.level === 'alerte' ? <CloudLightning size={16} /> : w.level === 'vigilance' ? <TriangleAlert size={16} /> : w.level === 'pluie' ? <Umbrella size={16} /> : <CircleCheck size={16} />} {w.advice}</p>
        </>
      )}
      {user.role === 'prof' && (
        <details className="wx-sim"><summary>Tester l’adaptation météo</summary>
          <div className="wx-scenarios">
            {WX_SCENARIOS.map(({ mode, Icon, tone, label, help }) => {
              const on = w?.demo && (mode === 'panne' ? !w.ok : w.ok && (mode === 'normale' ? w.level === 'ok' : w.level === tone));
              return (
                <button key={mode} className={'wx-scn t-' + tone + (on ? ' on' : '')} aria-pressed={!!on} disabled={busy} onClick={() => simulate(mode)} title={help}>
                  <Icon size={22} aria-hidden="true" /><strong>{label}</strong>
                </button>
              );
            })}
          </div>
          <button className="btn ghost sm" disabled={busy || !w?.demo} onClick={() => simulate(null)}><RotateCcw size={14} /> Revenir à la météo réelle</button>
        </details>
      )}
    </section>
  );
}

// Scénarios de séance simulables d'un clic (enseignant), sur le modèle de la météo.
const SESSION_SCENARIOS = [
  { mode: 'debut', Icon: BellRing, tone: 'start', label: 'La séance va commencer', help: 'Votre cours commence dans 5 minutes : les étudiants sont prévenus et peuvent pointer.' },
  { mode: 'fin', Icon: Hourglass, tone: 'end', label: 'La séance se termine', help: 'Votre cours se termine dans 5 minutes : rappel de pointer pour ceux qui ne l’ont pas fait.' },
  { mode: 'absent', Icon: UserX, tone: 'absent', label: 'Enseignant absent', help: 'Vous ne pouvez pas assurer votre cours : il est annulé et tout le monde est prévenu.' },
];
export function SessionCard({ sim }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const s = sim.data;
  const run = async (mode) => {
    setBusy(true);
    try { await api('/api/session-sim', { method: 'POST', body: { mode } }); window.dispatchEvent(new Event('app-refresh')); toast(mode ? `Simulation : ${SESSION_SCENARIOS.find((x) => x.mode === mode).label.toLowerCase()}.` : 'Retour à la normale.'); }
    catch (x) { toast(x.message, { type: 'err' }); }
    setBusy(false);
  };
  const cur = SESSION_SCENARIOS.find((x) => x.mode === s?.mode);
  return (
    <section className={'card weather-card session-card' + (cur ? ' t-' + cur.tone : '')}>
      <div className="row between"><h2>Séance</h2>{cur && <span className="pill">Simulation</span>}</div>
      <div className="wx-now">
        <span className="wx-icon" aria-hidden="true">{cur ? <cur.Icon size={44} strokeWidth={1.75} /> : <CalendarClock size={44} strokeWidth={1.75} />}</span>
        <div><strong>{cur ? s.title : 'Aucune situation particulière'}</strong><span className="muted">{cur ? s.text : 'Les cours se déroulent comme prévu dans l’emploi du temps.'}</span></div>
      </div>
      <details className="wx-sim"><summary>Tester l’adaptation séance</summary>
        <div className="wx-scenarios one">
          {SESSION_SCENARIOS.map(({ mode, Icon, tone, label, help }) => (
            <button key={mode} className={'wx-scn t-' + tone + (s?.mode === mode ? ' on' : '')} aria-pressed={s?.mode === mode} disabled={busy} onClick={() => run(mode)} title={help}>
              <Icon size={22} aria-hidden="true" /><strong>{label}</strong>
            </button>
          ))}
        </div>
        <button className="btn ghost sm" disabled={busy || !cur} onClick={() => run(null)}><RotateCcw size={14} /> Revenir à la normale</button>
      </details>
    </section>
  );
}

// Devoirs dont l'échéance est proche (non rendus pour l'étudiant, en cours pour l'enseignant).
function SoonHomework({ user, hw, go, title = 'Devoirs à rendre bientôt' }) {
  const isProf = user.role === 'prof';
  const limit = Date.now() + SOON_DAYS * 86400e3;
  const list = (hw.data || []).filter((h) => new Date(h.dueAt) > Date.now() && new Date(h.dueAt) <= limit && (isProf || !h.mySubmission));
  return (
    <section className="card span2">
      <div className="row between"><h2>{title}</h2><button className="btn ghost sm" onClick={() => go('homework')}>Tous les devoirs</button></div>
      {list.length === 0 ? <Empty title={isProf ? 'Aucun devoir en cours' : 'Rien à rendre cette semaine'}>{isProf ? 'Publiez un devoir depuis l’onglet Devoirs.' : 'Profitez-en !'}</Empty> : (
        <ul className="plain">
          {list.map((h) => (
            <li key={h.id} className="hw-row">
              <div><strong>{h.title}</strong><small><SubjectTag subject={h.subject} /> à rendre le {fmtDateTime(h.dueAt)}</small></div>
              {isProf ? <span className="pill">{h.submissions.filter((r) => r.submission).length}/{h.total} rendus</span> : <DueBadge dueAt={h.dueAt} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Home({ user, go, weather }) {
  const isProf = user.role === 'prof';
  const sched = useFetch('/api/schedule');
  const posts = useFetch('/api/posts');
  const exams = useFetch('/api/exams');
  const hw = useFetch('/api/homework', { poll: 60000 });
  const att = useFetch(isProf ? '/api/subjects' : '/api/attendance/me');
  const hol = useHoliday();
  const ssim = useFetch('/api/session-sim', { poll: 15000 });
  const applied = useApplied(), closed = applied.has('weatherClosure');
  if ([sched, posts, exams, att, hw].some((x) => x.loading && !x.data)) return <Loading />;

  const holiday = hol.data?.current;
  // ---------- jour libre / vacances : félicitations + seulement les devoirs proches ----------
  if (holiday) {
    return (
      <div className="grid home">
        <section className={'card span3 holiday-hero' + (holiday.weather ? ' storm' : '')}>
          <span className="hh-emoji" aria-hidden="true">{holiday.weather ? <CloudLightning size={56} strokeWidth={1.5} /> : <PartyPopper size={56} strokeWidth={1.5} />}</span>
          <div>
            <h2>{holiday.weather ? 'Cours suspendus aujourd’hui' : `Félicitations ${user.name.replace(/^Pr\.\s*/, '').split(' ')[0]}, et bonnes vacances !`}</h2>
            <p>{holiday.weather ? 'Alerte météo : restez à l’abri, aucun cours ni pointage aujourd’hui.' : 'Vous avez bien mérité cette pause. Reposez-vous et profitez-en.'}</p>
            <p className="muted">{holiday.name} · du {longDate(holiday.from)} au {longDate(holiday.to)} · reprise le {dayAfter(holiday.to)}</p>
          </div>
        </section>
        <SoonHomework user={user} hw={hw} go={go} title={isProf ? 'Devoirs en cours' : 'Seuls devoirs à ne pas oublier'} />
        <WeatherCard user={user} weather={weather} />
      </div>
    );
  }

  const today = todayIdx();
  const mySubjects = isProf ? (att.data || []).filter((s) => s.profId === user.id).map((s) => s.id) : null;
  const todays = (sched.data || []).filter((s) => s.day === today && (!isProf || mySubjects.includes(s.subjectId))).sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = (exams.data || []).filter((e) => e.date >= new Date().toISOString().slice(0, 10));
  const toGrade = isProf ? (exams.data || []).filter((e) => e.date < new Date().toISOString().slice(0, 10) && !e.published) : [];
  const avg = !isProf ? weightedAvg(exams.data || []) : null;
  const rates = !isProf ? (att.data?.perSubject || []).filter((p) => p.rate !== null) : [];
  const overall = rates.length ? Math.round(rates.reduce((a, p) => a + p.rate, 0) / rates.length) : null;
  const todo = !isProf ? (hw.data || []).filter((h) => !h.mySubmission && new Date(h.dueAt) > Date.now()).length : null;

  return (
    <div className="grid home">
      <div className="span2"><NowCard user={user} go={go} /></div>
      {isProf ? (
        <div className="side-stack">{/* simulations côte à côte : météo et séance */}
          <WeatherCard user={user} weather={weather} />
          <SessionCard sim={ssim} />
        </div>
      ) : <WeatherCard user={user} weather={weather} />}
      <section className="card span2">
        <h2>{closed ? 'Cours suspendus' : today ? `Cours du ${DAYS[today].toLowerCase()}` : 'Pas de cours aujourd’hui'}</h2>
        {closed ? <Empty title="Cours suspendus">Alerte météo : tous les cours du jour sont suspendus.</Empty> : todays.length === 0 ? <Empty title="Rien de prévu">Journée libre : consultez l’emploi du temps de la semaine.</Empty> : (
          <ul className="plain">
            {todays.map((s) => { const absent = ssim.data?.mode === 'absent' && ssim.data.slotId === s.id && ssim.data.date === ymd(new Date()); return (
              <li key={s.id} className={'slot-row' + (absent ? ' is-absent' : '')}>
                <strong>{s.start}–{s.end}</strong>
                <span><SubjectTag subject={s.subject} /> {s.type} · salle {s.room}{absent && <b className="absent-tag"> Enseignant absent</b>}</span>
                {!absent && <button className="btn ghost sm ctx-checkin" onClick={() => go('attendance')}>{isProf ? 'Faire l’appel' : applied.has('confirmRoom') ? 'Pointer (code)' : 'Pointer'}</button>}
              </li>
            ); })}
          </ul>
        )}
      </section>

      <section className="card stats">
        {isProf ? (
          <>
            <div><span className="big">{todays.length}</span><small>cours aujourd’hui</small></div>
            <div><span className="big">{toGrade.length}</span><small>examens à corriger</small></div>
          </>
        ) : (
          <>
            <div><span className="big">{avg ?? '–'}</span><small>moyenne / 20</small></div>
            <div><span className={'big' + (overall !== null && overall < 75 ? ' warn' : '')}>{overall !== null ? overall + ' %' : '–'}</span><small>présence</small></div>
            <div><span className={'big' + (todo ? ' warn' : '')}>{todo}</span><small>devoirs à rendre</small></div>
          </>
        )}
      </section>

      <SoonHomework user={user} hw={hw} go={go} />

      <section className="card">
        <h2>Examens à venir</h2>
        {upcoming.length === 0 ? <Empty title="Aucun examen prévu">Les examens apparaissent ici dès qu’ils sont programmés.</Empty> : (
          <ul className="plain">
            {upcoming.slice(0, 4).map((e) => (
              <li key={e.id}><strong>{e.title}</strong><small>{inDays(e.date)} · {e.time} · {e.room || 'salle à définir'}</small></li>
            ))}
          </ul>
        )}
      </section>

      <section className="card span3">
        <div className="row between"><h2>Dernières publications</h2><button className="btn ghost sm" onClick={() => go('posts')}>Toutes les publications</button></div>
        {(posts.data || []).length === 0 ? <Empty title="Aucune publication">Les cours et annonces des enseignants apparaîtront ici.</Empty> : (
          <ul className="plain">
            {posts.data.slice(0, 3).map((p) => (
              <li key={p.id}><strong>{p.title}</strong><small>{p.author.name} · {ago(p.createdAt)}</small></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
