import { useEffect, useReducer } from 'react';
import data from './demo-scenarios.json';
import { evaluate } from './rules.js';

const KEYS = ['session', 'battery', 'noise', 'network', 'weather'];
const S = (open, checkedIn = false) => ({ open, room: 'Lab 3', checkedIn });
const merge = (cur, p) => ({ ...cur, ...Object.fromEntries(Object.entries(p).filter(([k]) => KEYS.includes(k))), people: { ...cur.people, ...p.people } });
export const toSnapshot = (c) => { const [room, conf] = c.people.Nour;
  return { session: { value: c.session }, room: { value: room, confidence: room ? conf : 0 }, battery: { value: c.battery }, noise: { value: c.noise }, network: { value: c.network }, weather: { value: c.weather } }; };
export const sourceOf = (p) => [p.people?.Nour ? 'Balises BLE / Wi-Fi' : p.people && 'Balises BLE (autres personnes)', p.battery !== undefined && 'API batterie',
  p.noise !== undefined && 'Microphone', p.network !== undefined && 'API réseau', p.weather !== undefined && 'Service météo', p.session && 'Serveur (séance)'].filter(Boolean).join(' + ');

// Événements déclencheurs que l'on peut aussi lancer à la main (mode libre).
export const EVENTS = [
  { text: 'Nour entre dans le Lab 3', patch: { people: { Nour: ['Lab 3', 92] } } },
  { text: 'Nour quitte le bâtiment', patch: { people: { Nour: [null, 0] } } },
  { text: 'Le capteur de position tombe en panne', patch: { people: { Nour: [null, 0] } } },
  { text: 'L\'enseignant ouvre le pointage', patch: { session: S(true) } },
  { text: 'Nour confirme sa présence', patch: { session: S(true, true) } },
  { text: 'La batterie tombe à 14 %', patch: { battery: 14 } },
  { text: 'La batterie remonte à 60 %', patch: { battery: 60 } },
  { text: 'Le bruit monte à 82 dB', patch: { noise: 82 } },
  { text: 'Le bruit retombe à 50 dB', patch: { noise: 50 } },
  { text: 'Le réseau devient faible', patch: { network: 'weak' } },
  { text: 'Le réseau est coupé', patch: { network: 'offline' } },
  { text: 'Le réseau revient', patch: { network: 'good' } },
  { text: 'Alerte pluie (80 mm prévus)', patch: { weather: 'alert' } },
  { text: 'Fin de l\'alerte météo', patch: { weather: 'ok' } },
];

export const blank = { id: null, n: -1, playing: false, ctx: data.init, active: new Set(), log: [] };
export function reducer(s, a) {
  if (a.type === 'start') return { ...blank, id: a.id, playing: a.id !== 'libre' };
  if (a.type === 'stop') return blank;
  if (a.type === 'playing') return { ...s, playing: a.v };
  const ctx = merge(s.ctx, a.patch), active = evaluate(toSnapshot(ctx), s.active);
  return { ...s, ctx, active, n: a.n ?? s.n, log: [...s.log, { t: a.t, source: sourceOf(a.patch), text: a.text,
    started: [...active].filter((x) => !s.active.has(x)), ended: [...s.active].filter((x) => !active.has(x)) }] };
}
const clock = () => new Date().toLocaleTimeString('fr-FR');
const push = (manager, c) => {
  const [room, confidence] = c.people.Nour;
  manager.set('session', c.session); manager.set('room', room, { confidence });
  ['battery', 'noise', 'network', 'weather'].forEach((k) => manager.set(k, c[k]));
};

// Chaque événement (scénario ou manuel) met à jour le contexte de TOUTE l'application, sans action de l'utilisateur.
export function useDemo(manager) {
  const [s, dispatch] = useReducer(reducer, blank);
  const scenario = data.scenarios.find((x) => x.id === s.id) ?? null, last = scenario ? scenario.steps.length - 1 : 0;
  const fireStep = (i) => { const st = scenario.steps[i]; dispatch({ type: 'event', patch: st, text: st.label, t: st.t, n: i }); };

  useEffect(() => { push(manager, s.ctx); }, [manager, s.ctx]);
  useEffect(() => {
    if (!scenario || !s.playing) return;
    if (s.n >= last) return dispatch({ type: 'playing', v: false });
    const id = setTimeout(() => fireStep(s.n + 1), s.n < 0 ? 500 : 3500);
    return () => clearTimeout(id);
  }, [s.id, s.n, s.playing]);

  return { scenarios: data.scenarios, scenario, free: s.id === 'libre', on: s.id !== null, ctx: s.id ? s.ctx : null, n: s.n, last, playing: s.playing,
    log: s.log, active: s.active, events: EVENTS, step: scenario && s.n >= 0 ? scenario.steps[s.n] : null,
    start: (id) => dispatch({ type: 'start', id }),
    fire: (ev) => { if (!s.id) dispatch({ type: 'start', id: 'libre' }); dispatch({ type: 'event', patch: ev.patch, text: ev.text, t: clock() }); },
    toggle: () => (s.n >= last ? dispatch({ type: 'start', id: s.id }) : dispatch({ type: 'playing', v: !s.playing })),
    next: () => { dispatch({ type: 'playing', v: false }); if (s.n < last) fireStep(s.n + 1); },
    stop: () => dispatch({ type: 'stop' }) };
}
