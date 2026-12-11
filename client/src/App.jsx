import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { WifiOff, Wifi, BellRing, Hourglass, UserX, CloudOff, Umbrella, AlarmClock, Bell, CalendarDays, ClipboardCheck, CloudLightning, CloudRain, LayoutDashboard, MapPin, NotebookPen, PenLine, Play, UserCheck } from 'lucide-react';
import { api, setToken, setPollFactor, useFetch } from './api.js';
import { Avatar, Field, dueIn, useToast } from './ui.jsx';
import Home from './pages/Home.jsx';
import Feed from './pages/Feed.jsx';
import Schedule from './pages/Schedule.jsx';
import Exams from './pages/Exams.jsx';
import Attendance from './pages/Attendance.jsx';
import Homework from './pages/Homework.jsx';
import Notifications from './pages/Notifications.jsx';
import { HolidayLayer } from './live.jsx';
import { manager } from './context/manager.js';
import './context/battery.js'; // batterie réelle ou simulée → contexte (mode économie sous 10 %)
import './context/noise.js'; // bruit (micro ou simulé) → contexte (alertes visuelles au-dessus de 75 dB)
import { useNetwork } from './context/network.js'; // réseau réel ou simulé → contexte (contenu allégé)
import { useAdaptation } from './context/useAdaptation.js';
import Simulator from './context/Simulator.jsx';
import Positions from './pages/Positions.jsx';
// Démo charge three.js + read-excel-file : chargée à la demande.
const Demo = lazy(() => import('./pages/Demo.jsx'));
import AdaptationCards from './context/AdaptationCard.jsx';
import { AdaptContext } from './context/AdaptContext.js';
import { useDemo } from './context/useDemo.js';
import ContextNotes from './context/ContextNotes.jsx';
import DemoBar from './context/DemoBar.jsx';

const TABS = [
  { id: 'home', label: 'Aperçu', icon: <LayoutDashboard size={18} strokeWidth={2} />, Page: Home },
  { id: 'positions', label: 'Positions', icon: <MapPin size={18} strokeWidth={2} />, Page: Positions },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={18} strokeWidth={2} />, Page: Notifications },
  { id: 'homework', label: 'Devoirs', icon: <NotebookPen size={18} strokeWidth={2} />, Page: Homework },
  { id: 'posts', label: 'Publications', icon: <PenLine size={18} strokeWidth={2} />, Page: Feed },
  { id: 'timetable', label: 'Emploi du temps', icon: <CalendarDays size={18} strokeWidth={2} />, Page: Schedule },
  { id: 'exams', label: 'Examens et notes', icon: <ClipboardCheck size={18} strokeWidth={2} />, Page: Exams },
  { id: 'attendance', label: 'Présence', icon: <UserCheck size={18} strokeWidth={2} />, Page: Attendance },
  { id: 'demo', label: 'Démo', icon: <Play size={18} strokeWidth={2} />, Page: Demo },
];

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { const r = await api('/api/auth/login', { method: 'POST', body: { email, password } }); setToken(r.token); onLogin(r.user); }
    catch (err) { setError(err.message); }
    setBusy(false);
  };
  const demo = (em) => { setEmail(em); setPassword('demo1234'); };
  return (
    <main className="login">
      <section className="login-art" aria-hidden="true">
        <p className="chalk">Code du jour</p>
        <p className="chalk-code">4 8 2 0 7 1</p>
        <p className="chalk-sub">Un code. Un geste. Tout le monde dans la salle est compté.</p>
      </section>
      <form className="login-form" onSubmit={submit}>
        <h1>Smart Classroom</h1>
        <p className="muted">Connectez-vous pour voir vos cours, devoirs, emploi du temps et présences.</p>
        <Field label="E-mail"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus /></Field>
        <Field label="Mot de passe"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
        {error && <p className="inline-error" role="alert">{error}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        <div className="demo">
          <span className="muted">Essayer un compte de démonstration</span>
          <div className="row">
            <button type="button" className="btn ghost sm" onClick={() => demo('prof@demo.com')}>Enseignant</button>
            <button type="button" className="btn ghost sm" onClick={() => demo('student1@demo.com')}>Étudiant</button>
          </div>
        </div>
      </form>
    </main>
  );
}

// Bandeaux d'alerte toujours visibles : météo difficile et devoirs dont l'échéance approche.
// Animation pluie + vent pendant une alerte grave : on peut la couper.
function FxToggle() {
  const [on, setOn] = useState(() => localStorage.getItem('weather') !== 'off');
  const flip = () => { localStorage.setItem('weather', on ? 'off' : 'on'); setOn(!on); window.dispatchEvent(new Event('weather-fx')); };
  return <button className="btn ghost sm fx-toggle" onClick={flip} aria-pressed={on}>{on ? 'Arrêter la pluie' : 'Afficher la pluie'}</button>;
}

function AlertStrips({ user, weather, go }) {
  const hw = useFetch(user.role === 'student' ? '/api/homework' : '/api/subjects', { poll: 60000 });
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(id); }, []);
  const ss = useFetch('/api/session-sim', { poll: 15000 }).data;
  const w = weather.data;
  const net = useNetwork();
  const urgent = user.role === 'student' ? (hw.data || []).filter((h) => h.dueAt && !h.mySubmission && dueIn(h.dueAt).level === 'urgent') : [];
  return (
    <>
      {net.value !== 'good' && (
        <div className={'alert-strip ' + (net.value === 'offline' ? 'danger' : 'watch')} role="alert">
          <span aria-hidden="true">{net.value === 'offline' ? <WifiOff size={20} /> : <Wifi size={20} />}</span>
          <span><strong>{net.value === 'offline' ? 'Pas de connexion' : 'Réseau faible'} :</strong> {net.value === 'offline' ? 'les données affichées peuvent ne plus être à jour ; les envois reprendront quand le réseau reviendra.' : 'chargements ralentis, photos et pièces jointes masquées pour économiser la connexion.'}{net.mode === 'sim' && ' (simulation)'}</span>
        </div>
      )}
      {w?.ok && w.level !== 'ok' && (
        <div className={'alert-strip ' + (w.level === 'alerte' ? 'danger' : w.level === 'pluie' ? 'rain' : 'watch')} role="alert">
          <span aria-hidden="true">{w.level === 'alerte' ? <CloudLightning size={20} /> : w.level === 'pluie' ? <Umbrella size={20} /> : <CloudRain size={20} />}</span>
          <span><strong>{w.level === 'alerte' ? 'Alerte météo' : w.level === 'pluie' ? 'Un peu de pluie' : 'Météo difficile'} :</strong> {w.advice}</span>
          {w.level === 'alerte' && <FxToggle />}
        </div>
      )}
      {w && !w.ok && (
        <div className="alert-strip watch" role="alert">
          <span aria-hidden="true"><CloudOff size={20} /></span>
          <span><strong>Météo indisponible :</strong> nous ne pouvons pas connaître la météo pour le moment. Les cours ont lieu normalement.</span>
        </div>
      )}
      {ss?.mode && (
        <div className={'alert-strip ses-' + ss.mode} role="alert">
          <span aria-hidden="true">{ss.mode === 'debut' ? <BellRing size={20} /> : ss.mode === 'fin' ? <Hourglass size={20} /> : <UserX size={20} />}</span>
          <span><strong>{ss.title} :</strong> {ss.text}</span>
          {ss.action && <button className="btn sm hl fx-toggle" onClick={() => go('home')}>{ss.action}</button>}
        </div>
      )}
      {urgent.map((h) => (
        <div key={h.id} className="alert-strip urgent" role="alert">
          <span aria-hidden="true"><AlarmClock size={20} /></span>
          <span><strong>« {h.title} »</strong> est à rendre {dueIn(h.dueAt).text.replace('encore', 'dans')} et vous ne l’avez pas encore rendu.</span>
          <button className="btn sm hl" onClick={() => go('homework')}>Rendre</button>
        </div>
      ))}
    </>
  );
}

export default function App() {
  const toast = useToast();
  const adaptation = useAdaptation(manager);
  const demo = useDemo(manager);
  const key = [...adaptation.applied].sort().join(' ');
  const applied = useMemo(() => adaptation.applied, [key]);
  useEffect(() => { setPollFactor(applied.has('economy') ? 10 : 1); }, [applied]);
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState(location.hash.slice(1) || 'home');
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark');

  useEffect(() => { document.documentElement.dataset.theme = dark || applied.has('economy') ? 'dark' : 'light'; localStorage.setItem('theme', dark ? 'dark' : 'light'); }, [dark, applied]);
  useEffect(() => {
    api('/api/me').then(setUser).catch(() => {}).finally(() => setReady(true));
    const expired = () => { setUser(null); toast('Votre session a expiré. Reconnectez-vous.', { type: 'warn' }); };
    const hash = () => setTab(location.hash.slice(1) || 'home');
    window.addEventListener('auth-expired', expired);
    window.addEventListener('hashchange', hash);
    return () => { window.removeEventListener('auth-expired', expired); window.removeEventListener('hashchange', hash); };
  }, []);

  if (!ready) return null;
  if (!user) return <Login onLogin={setUser} />;
  return <Shell user={user} setUser={setUser} tab={tab} dark={dark} setDark={setDark} applied={applied} keyStr={key} adaptation={adaptation} demo={demo} />;
}

function Shell({ user, setUser, tab, dark, setDark, applied, keyStr, adaptation, demo }) {
  const toast = useToast();
  const notifs = useFetch('/api/notifications', { poll: 15000 });
  const weather = useFetch('/api/weather', { poll: 120000 });
  const seen = useRef(null);
  // Nouvelle notification urgente (rappel, météo) : alerte immédiate à l'écran.
  useEffect(() => {
    const list = notifs.data?.list;
    if (!list) return;
    if (seen.current) list.filter((n) => !seen.current.has(n.id) && !n.mine).forEach((n) =>
      toast(n.title, { type: ['reminder', 'weather'].includes(n.kind) ? 'warn' : 'ok' }));
    seen.current = new Set(list.map((n) => n.id));
  }, [notifs.data]);
  // La météo réelle alimente le contexte (sauf pendant une démonstration).
  useEffect(() => { if (!demo.on && weather.data) manager.set('weather', weather.data.ok && weather.data.level === 'alerte' ? 'alert' : 'ok', { source: 'Open-Meteo' }); }, [weather.data, demo.on]);

  const current = TABS.find((t) => t.id === tab) || TABS[0];
  const go = (id) => { location.hash = id; };
  const logout = () => { setToken(null); setUser(null); location.hash = ''; };
  const unread = notifs.data?.unread || 0;

  return (
    <AdaptContext.Provider value={applied}>
    <div className="shell" data-ctx={keyStr}>
      <a className="skip" href="#main">Aller au contenu</a>
      <nav className="rail" aria-label="Navigation principale">
        <div className="brand">Smart<br />Classroom</div>
        {TABS.map((t) => (
          <button key={t.id} className={'navbtn' + (t.id === current.id ? ' on' : '')} onClick={() => go(t.id)} aria-current={t.id === current.id ? 'page' : undefined}>
            <span aria-hidden="true" className="navicon">{t.icon}{t.id === 'notifications' && unread > 0 && <b className="badge">{unread > 99 ? '99+' : unread}</b>}</span>
            <span>{t.label}{t.id === 'notifications' && unread > 0 && <span className="sr-only"> ({unread} non lues)</span>}</span>
          </button>
        ))}
      </nav>
      <div className="main-col">
        <header className="topbar">
          <h1>{current.label}</h1>
          <div className="row">
            <button className="btn ghost sm bell" onClick={() => go('notifications')} aria-label={`Notifications, ${unread} non lues`}><Bell size={18} />{unread > 0 && <b className="badge">{unread}</b>}</button>
            <button className="btn ghost sm" onClick={() => setDark(!dark)} aria-pressed={dark}>{dark ? 'Mode clair' : 'Mode sombre'}</button>
            <div className="who"><Avatar user={user} /><span><strong>{user.name}</strong><small>{user.role === 'prof' ? 'Enseignant' : 'Étudiant'}</small></span></div>
            <button className="btn ghost sm" onClick={logout}>Se déconnecter</button>
          </div>
        </header>
        <HolidayLayer />
        <div className="stack">
          <AlertStrips user={user} weather={weather} go={go} />
          {location.search.includes('demo') && <Simulator manager={manager} />}
          {/* l'alerte météo est déjà expliquée par le bandeau rouge : pas de bloc en double (sauf en démonstration) */}
          <AdaptationCards adaptation={adaptation} hide={demo.on ? [] : ['weatherClosure']} />
          <ContextNotes page={current.id} applied={applied} hide={demo.on ? [] : ['weatherClosure']} />
        </div>
        <main id="main" tabIndex="-1"><Suspense fallback={<section className="card"><p className="muted">Chargement…</p></section>}><current.Page key={current.id} user={user} go={go} demo={demo} notifs={notifs} weather={weather} /></Suspense></main>
      </div>
      <DemoBar demo={demo} />
    </div>
    </AdaptContext.Provider>
  );
}
