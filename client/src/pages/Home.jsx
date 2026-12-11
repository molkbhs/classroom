import { useEffect, useState } from 'react';
import { BellRing, Hourglass, UserX, CalendarClock, CircleCheck, CloudOff, RotateCcw, Umbrella, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, PartyPopper, Snowflake, Sun, Thermometer, TriangleAlert } from 'lucide-react';
import { api, useFetch } from '../api.js';
import { DAYS, Empty, Loading, SubjectTag, ago, dayAfter, fmtDateTime, inDays, longDate, useToast, weightedAvg, ymd } from '../ui.jsx';
import { NowCard, useHoliday } from '../live.jsx';
import { Eye, EyeOff, Battery, BatteryCharging, BatteryFull, BatteryLow, BatteryMedium, BatteryWarning, Leaf, Pause, Plug, TrendingDown } from 'lucide-react';
import { battery, useBattery } from '../context/battery.js';
import { Wifi, WifiLow, WifiOff, Gauge } from 'lucide-react';
import { network, useNetwork, LATENCY } from '../context/network.js';
import { Volume, Volume1, Volume2, VolumeX, Mic, MicOff, Shuffle, MessageSquareWarning } from 'lucide-react';
import { noise, useNoise } from '../context/noise.js';
import { useApplied } from '../context/AdaptContext.js';
import { DueBadge } from './Homework.jsx';

const todayIdx = () => { const d = new Date().getDay(); return d >= 1 && d <= 5 ? d : 0; };
const SOON_DAYS = 7; // « devoirs proches » = échéance dans les 7 prochains jours
const WX = (code) => code == null ? Thermometer : code === 0 ? Sun : code <= 2 ? CloudSun : code === 3 ? Cloud : code <= 48 ? CloudFog : code <= 57 ? CloudDrizzle : code <= 67 ? CloudRain : code <= 77 ? Snowflake : code <= 82 ? CloudRain : code <= 86 ? CloudSnow : CloudLightning;
// Afficher / masquer les boutons de simulation (météo, séance, batterie) : seules les informations restent.
// Choix mémorisé dans le navigateur et partagé par toutes les cartes.
export function useShowSims() {
  const [on, setOn] = useState(() => localStorage.getItem('showSims') !== 'off');
  useEffect(() => { const f = () => setOn(localStorage.getItem('showSims') !== 'off'); window.addEventListener('sims-toggle', f); return () => window.removeEventListener('sims-toggle', f); }, []);
  const toggle = () => { localStorage.setItem('showSims', on ? 'off' : 'on'); window.dispatchEvent(new Event('sims-toggle')); };
  return [on, toggle];
}
export function SimToggle() {
  const [on, toggle] = useShowSims();
  return <button className="btn ghost sm sim-toggle" aria-pressed={!on} onClick={toggle}>{on ? <><EyeOff size={14} /> Masquer les simulations</> : <><Eye size={14} /> Afficher les simulations</>}</button>;
}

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
  const [showSims] = useShowSims();
  const simulate = async (mode) => {
    setBusy(true);
    try { await api('/api/weather/demo', { method: 'POST', body: { mode } }); window.dispatchEvent(new Event('app-refresh')); toast(mode ? `Simulation : ${WX_SCENARIOS.find((s) => s.mode === mode)?.label.toLowerCase()}.` : 'Retour à la météo réelle.'); }
    catch (x) { toast(x.message, { type: 'err' }); }
    setBusy(false);
  };
  return (
    <section className={'card weather-card lvl-' + (w?.level || 'na')}>
      <div className="row between"><h2>Météo à Tunis</h2>{w?.demo && <span className="pill">Simulation</span>}</div>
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
      {showSims && (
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
  const [showSims] = useShowSims();
  const run = async (mode) => {
    setBusy(true);
    try { await api('/api/session-sim', { method: 'POST', body: { mode } }); window.dispatchEvent(new Event('app-refresh')); toast(mode ? `Simulation : ${SESSION_SCENARIOS.find((x) => x.mode === mode).label.toLowerCase()}.` : 'Retour à la normale.'); }
    catch (x) { toast(x.message, { type: 'err' }); }
    setBusy(false);
  };
  const cur = SESSION_SCENARIOS.find((x) => x.mode === s?.mode);
  if (!showSims) return null; // simulations masquées : la carte Séance disparaît
  return (
    <section className={'card weather-card session-card' + (cur ? ' t-' + cur.tone : '')}>
      <div className="row between"><h2>Séance</h2>{cur && <span className="pill">Simulation</span>}</div>
      <div className="wx-now">
        <span className="wx-icon" aria-hidden="true">{cur ? <cur.Icon size={44} strokeWidth={1.75} /> : <CalendarClock size={44} strokeWidth={1.75} />}</span>
        <div><strong>{cur ? s.title : 'Aucune situation particulière'}</strong><span className="muted">{cur ? s.text : 'Les cours se déroulent comme prévu dans l’emploi du temps.'}</span></div>
      </div>
      {showSims && <details className="wx-sim"><summary>Tester l’adaptation séance</summary>
        <div className="wx-scenarios one">
          {SESSION_SCENARIOS.map(({ mode, Icon, tone, label, help }) => (
            <button key={mode} className={'wx-scn t-' + tone + (s?.mode === mode ? ' on' : '')} aria-pressed={s?.mode === mode} disabled={busy} onClick={() => run(mode)} title={help}>
              <Icon size={22} aria-hidden="true" /><strong>{label}</strong>
            </button>
          ))}
        </div>
        <button className="btn ghost sm" disabled={busy || !cur} onClick={() => run(null)}><RotateCcw size={14} /> Revenir à la normale</button>
      </details>}
    </section>
  );
}

// Batterie : niveau réel ou simulé. Sous 10 %, le mode économie s'active tout seul (désactivable).
const ECO = 10;
const BAT_PRESETS = [100, 50, 15, 9, 5];
export function BatteryCard() {
  const b = useBattery();
  const [showSims] = useShowSims();
  const applied = useApplied(), eco = applied.has('economy');
  const lvl = b.level === null ? null : Math.round(b.level);
  const Icon = b.charging ? BatteryCharging : lvl === null ? Battery : lvl < ECO ? BatteryWarning : lvl < 30 ? BatteryLow : lvl < 70 ? BatteryMedium : BatteryFull;
  const tone = lvl === null ? 'na' : lvl < ECO ? 'low' : lvl < 30 ? 'mid' : 'ok';
  if (!showSims) return null; // simulations masquées : la carte Batterie disparaît
  return (
    <section className={'card weather-card battery-card t-' + tone}>
      <div className="row between"><h2>Batterie</h2>{b.mode === 'sim' && <span className="pill">Simulation</span>}</div>
      <div className="wx-now">
        <span className="wx-icon" aria-hidden="true"><Icon size={44} strokeWidth={1.75} /></span>
        <div><strong className="wx-temp">{lvl === null ? '–' : lvl + ' %'}</strong>
          <span className="muted">{lvl === null ? 'Niveau inconnu (navigateur sans accès à la batterie) : utilisez la simulation.' : b.charging ? 'En charge' : b.speed < 0 ? 'Décharge en cours…' : b.mode === 'sim' ? 'Niveau simulé' : 'Niveau réel de l’appareil'}</span></div>
      </div>
      {lvl !== null && <div className="meter bat-meter" role="img" aria-label={`Batterie ${lvl} %`}><i className={lvl < ECO ? 'low' : ''} style={{ width: lvl + '%' }} /><b style={{ left: ECO + '%' }} title="Seuil du mode économie" /></div>}
      <p className={'wx-advice ' + (eco ? 'eco-on' : 'ok')}><Leaf size={16} /> {eco ? 'Mode économie actif : thème sombre, animations coupées, actualisation 10 fois plus lente.' : `Le mode économie s’active automatiquement sous ${ECO} %.`}</p>
      {showSims && <details className="wx-sim"><summary>Simuler la batterie</summary>
        <label className="field"><span>Niveau : {lvl ?? '–'} %</span><input type="range" min="0" max="100" value={lvl ?? 100} onChange={(e) => battery.set(+e.target.value)} /></label>
        <div className="row wrap">
          {BAT_PRESETS.map((v) => <button key={v} className={'btn sm ' + (v < ECO ? 'primary' : 'ghost')} aria-pressed={b.mode === 'sim' && lvl === v} onClick={() => battery.set(v)}>{v} %</button>)}
        </div>
        <div className="row wrap">
          {b.speed < 0 ? <button className="btn ghost sm" onClick={battery.stop}><Pause size={14} /> Arrêter la décharge</button>
            : <button className="btn ghost sm" onClick={() => battery.drain(-1)}><TrendingDown size={14} /> Décharger (−1 %/s)</button>}
          {b.speed > 0 ? <button className="btn ghost sm" onClick={battery.stop}><Pause size={14} /> Débrancher</button>
            : <button className="btn ghost sm" onClick={() => battery.drain(2)}><Plug size={14} /> Brancher le chargeur</button>}
          <button className="btn ghost sm" disabled={b.mode === 'real'} onClick={battery.useReal}><RotateCcw size={14} /> {b.realAvailable ? 'Revenir à la batterie réelle' : 'Arrêter la simulation'}</button>
        </div>
      </details>}
    </section>
  );
}

// Réseau : état réel ou simulé. Faible ou coupé → règle « Contenu allégé » (photos et pièces jointes masquées).
const NET = [
  { v: 'good', label: 'Bon', Icon: Wifi },
  { v: 'weak', label: 'Faible', Icon: WifiLow },
  { v: 'offline', label: 'Coupé', Icon: WifiOff },
];
export function NetworkCard() {
  const n = useNetwork();
  const [showSims] = useShowSims();
  const light = useApplied().has('lightContent');
  if (!showSims) return null; // simulations masquées : la carte Réseau disparaît
  const cur = NET.find((x) => x.v === n.value) || NET[0];
  const tone = n.value === 'good' ? 'ok' : n.value === 'weak' ? 'mid' : 'low';
  const text = n.value === 'offline' ? 'Aucune connexion : les requêtes échouent, les données affichées peuvent être anciennes.'
    : n.value === 'weak' ? `Connexion lente : chaque requête prend ${LATENCY.weak / 1000} s de plus.` : 'Connexion normale.';
  return (
    <section className={'card weather-card battery-card network-card t-' + tone}>
      <div className="row between"><h2>Réseau</h2>{n.mode === 'sim' && <span className="pill">Simulation</span>}</div>
      <div className="wx-now">
        <span className="wx-icon" aria-hidden="true"><cur.Icon size={44} strokeWidth={1.75} /></span>
        <div><strong className="wx-temp">{cur.label}</strong>
          <span className="muted">{text}{n.mode === 'real' && n.detail ? ` (${n.detail})` : ''}</span>
          {n.pending > 0 && <span className="muted net-pending"><Gauge size={14} /> {n.pending} requête{n.pending > 1 ? 's' : ''} en attente…</span>}</div>
      </div>
      <p className={'wx-advice ' + (light ? 'eco-on' : 'ok')}><WifiLow size={16} /> {light ? 'Contenu allégé actif : photos de profil et pièces jointes masquées.' : 'Le contenu s’allège automatiquement si le réseau devient faible ou coupé.'}</p>
      <details className="wx-sim"><summary>Simuler le réseau</summary>
        <div className="row wrap" role="group" aria-label="État du réseau simulé">
          {NET.map(({ v, label, Icon }) => <button key={v} className={'btn sm ' + (v === 'good' ? 'ghost' : 'primary')} aria-pressed={n.mode === 'sim' && n.value === v} onClick={() => network.set(v)}><Icon size={14} /> {label}</button>)}
        </div>
        <div className="row wrap">
          <button className="btn ghost sm" disabled={n.mode === 'real'} onClick={network.useReal}><RotateCcw size={14} /> Revenir au réseau réel</button>
        </div>
      </details>
    </section>
  );
}

// Bruit : microphone (estimation) ou simulation. Au-dessus de 75 dB → « Alertes visuelles » (sortie à 65 dB).
const LOUD = 75;
const NOISE_PRESETS = [
  { v: 35, label: 'Calme' },
  { v: 55, label: 'Conversation' },
  { v: 70, label: 'Cours animé' },
  { v: 82, label: 'Bruyant' },
  { v: 95, label: 'Très bruyant' },
];
export function NoiseCard() {
  const n = useNoise();
  const [showSims] = useShowSims();
  const toast = useToast();
  const visual = useApplied().has('visualAlerts');
  if (!showSims) return null; // simulations masquées : la carte Bruit disparaît
  const lvl = n.level === null ? null : Math.round(n.level);
  const Icon = lvl === null ? VolumeX : lvl > LOUD ? Volume2 : lvl > 50 ? Volume1 : Volume;
  const tone = lvl === null ? 'na' : lvl > LOUD ? 'low' : lvl > 60 ? 'mid' : 'ok';
  const label = lvl === null ? '' : NOISE_PRESETS.reduce((a, p) => (Math.abs(p.v - lvl) < Math.abs(a.v - lvl) ? p : a)).label;
  return (
    <section className={'card weather-card battery-card noise-card t-' + tone}>
      <div className="row between"><h2>Bruit ambiant</h2>{n.mode === 'sim' ? <span className="pill">Simulation</span> : n.mode === 'mic' && <span className="pill">Micro</span>}</div>
      <div className="wx-now">
        <span className="wx-icon" aria-hidden="true"><Icon size={44} strokeWidth={1.75} /></span>
        <div><strong className="wx-temp">{lvl === null ? '–' : lvl + ' dB'}</strong>
          <span className="muted">{lvl === null ? 'Aucune mesure : activez le micro ou simulez un niveau.' : `${label}${n.mode === 'mic' ? ' · estimation au microphone' : n.wander ? ' · niveau qui varie' : ' · niveau simulé'}`}</span></div>
      </div>
      {lvl !== null && <div className="meter bat-meter" role="img" aria-label={`Bruit ${lvl} dB`}><i className={lvl > LOUD ? 'low' : ''} style={{ width: Math.min(100, (lvl - 20)) + '%' }} /><b style={{ left: (LOUD - 20) + '%' }} title="Seuil des alertes visuelles" /></div>}
      <p className={'wx-advice ' + (visual ? 'eco-on' : 'ok')}><MessageSquareWarning size={16} /> {visual ? 'Alertes visuelles actives : les notifications deviennent de grands bandeaux en haut de l’écran.' : `Au-dessus de ${LOUD} dB, les notifications passent en grands bandeaux visuels.`}</p>
      {n.error && <p className="muted" role="alert">{n.error}</p>}
      <details className="wx-sim"><summary>Simuler le bruit</summary>
        <label className="field"><span>Niveau : {lvl ?? '–'} dB</span><input type="range" min="20" max="110" value={lvl ?? 50} onChange={(e) => noise.set(+e.target.value)} /></label>
        <div className="row wrap">
          {NOISE_PRESETS.map((p) => <button key={p.v} className={'btn sm ' + (p.v > LOUD ? 'primary' : 'ghost')} aria-pressed={n.mode === 'sim' && lvl === p.v && !n.wander} onClick={() => noise.set(p.v)}>{p.label} · {p.v} dB</button>)}
        </div>
        <div className="row wrap">
          <button className="btn ghost sm" aria-pressed={n.wander} onClick={() => noise.wander(!n.wander)}><Shuffle size={14} /> {n.wander ? 'Figer le niveau' : 'Faire varier'}</button>
          {n.mode === 'mic' ? <button className="btn ghost sm" onClick={noise.off}><MicOff size={14} /> Couper le micro</button>
            : <button className="btn ghost sm" onClick={noise.useMic}><Mic size={14} /> Mesurer au micro</button>}
          <button className="btn ghost sm" disabled={n.mode === 'off'} onClick={noise.off}><RotateCcw size={14} /> Arrêter la mesure</button>
          <button className="btn ghost sm" onClick={() => toast('Notification de test : la séance commence dans 5 minutes.', { type: 'warn' })}><BellRing size={14} /> Tester une notification</button>
        </div>
      </details>
    </section>
  );
}

// Bloc compact des cartes de simulation (2 × 2) ; une carte dont on ouvre les réglages prend toute la largeur.
function SimGrid({ children }) { return <div className="sim-grid" aria-label="Simulations">{children}</div>; }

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
  const [showSims] = useShowSims();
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
        <div className="side-stack"><SimToggle /><WeatherCard user={user} weather={weather} />{showSims && <SimGrid><BatteryCard /><NetworkCard /><NoiseCard /></SimGrid>}</div>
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
      <div className="side-stack"><SimToggle /><WeatherCard user={user} weather={weather} /></div>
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
      {showSims && <SimGrid>{/* bloc de 4 simulations compactes, à côté des cours (enseignant et étudiant) */}
        <SessionCard sim={ssim} /><BatteryCard /><NetworkCard /><NoiseCard />
      </SimGrid>}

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
