import { useEffect, useRef, useState } from 'react';
import steps from './scenario.json';

const START = { session: { open: false, room: 'Lab 3', checkedIn: false }, room: 'Hall', confidence: 90, battery: 60, noise: 50, network: 'good' };

export default function Simulator({ manager }) {
  const [v, setV] = useState(START);
  const [step, setStep] = useState(null); // étape du scénario en cours

  const change = (patch) => setV((old) => ({ ...old, ...patch, session: { ...old.session, ...patch.session } }));
  useEffect(() => {
    manager.set('session', v.session);
    manager.set('room', v.room, { confidence: v.confidence });
    manager.set('battery', v.battery);
    manager.set('noise', v.noise);
    manager.set('network', v.network);
  }, [manager, v]);

  const next = useRef(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const play = () => {
      const s = steps[next.current++];
      if (!s) return setPlaying(false);
      setStep(s);
      change({ confidence: 90, ...s.set });
    };
    play();
    const id = setInterval(play, 4000);
    return () => clearInterval(id);
  }, [playing]);

  const toggle = () => { if (!playing) { next.current = 0; setV(START); } setPlaying(!playing); };
  const range = (key, label, max) => (
    <label className="field"><span>{label} : {v[key]}</span>
      <input type="range" min="0" max={max} value={v[key]} onChange={(e) => change({ [key]: +e.target.value })} /></label>
  );
  const check = (key, label) => (
    <label className="check"><input type="checkbox" checked={!!v.session[key]} onChange={(e) => change({ session: { ...v.session, [key]: e.target.checked } })} /> {label}</label>
  );

  return (
    <details className="card">
      <summary>Simulateur de contexte</summary>
      <div className="stack">
        {check('open', 'Pointage ouvert (Lab 3)')}
        {check('checkedIn', 'Présence déjà confirmée')}
        <label className="field"><span>Salle détectée</span>
          <select value={v.room ?? ''} onChange={(e) => change({ room: e.target.value || null })}>
            <option value="Lab 3">Lab 3</option><option value="Hall">Hall</option><option value="">Capteur en panne</option>
          </select></label>
        {range('confidence', 'Confiance de la position (%)', 100)}
        {range('battery', 'Batterie (%)', 100)}
        {range('noise', 'Bruit (dB)', 100)}
        <label className="field"><span>Réseau</span>
          <select value={v.network} onChange={(e) => change({ network: e.target.value })}>
            <option value="good">Bon</option><option value="weak">Faible</option><option value="offline">Coupé</option>
          </select></label>
        <button className="btn primary" onClick={toggle}>{playing ? 'Arrêter' : 'Jouer le scénario'}</button>
        {step && <p role="status">{step.t} : {step.label}</p>}
      </div>
    </details>
  );
}
