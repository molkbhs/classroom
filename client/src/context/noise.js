// Bruit ambiant : mesuré au microphone (estimation en dB) ou simulé.
// Au-dessus de 75 dB la règle « Alertes visuelles » s'active (sortie à 65 dB).
// Le micro n'est jamais ouvert sans clic de l'utilisateur.
import { useEffect, useState } from 'react';
import { manager } from './manager.js';

let state = { level: null, mode: 'off', wander: false, error: null }; // mode : off | mic | sim
let mic = null; // { stream, ctx, timer }
let wanderTimer = null;
const listeners = new Set();

function emit() {
  manager.set('noise', state.level === null ? null : Math.round(state.level), { source: state.mode === 'mic' ? 'microphone' : state.mode === 'sim' ? 'simulation bruit' : 'aucune mesure' });
  listeners.forEach((fn) => fn(state));
}
function update(patch) { state = { ...state, ...patch }; emit(); }
const clamp = (v) => Math.min(120, Math.max(20, v));

function stopMic() {
  if (!mic) return;
  clearInterval(mic.timer);
  mic.stream.getTracks().forEach((t) => t.stop());
  mic.ctx.close().catch(() => {});
  mic = null;
}
function stopWander() { clearInterval(wanderTimer); wanderTimer = null; }

export const noise = {
  get: () => state,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  set(level) { stopMic(); update({ mode: 'sim', level: clamp(level), error: null }); },
  // fait varier le niveau simulé autour de sa valeur (comme une salle réelle)
  wander(on) {
    stopWander();
    if (on) {
      if (state.mode !== 'sim') noise.set(state.level ?? 50);
      wanderTimer = setInterval(() => { if (state.mode === 'sim') update({ level: clamp(state.level + (Math.random() - 0.5) * 8) }); }, 1000);
    }
    update({ wander: !!on });
  },
  async useMic() {
    stopWander(); stopMic();
    if (!navigator.mediaDevices?.getUserMedia) { update({ error: 'Microphone non disponible dans ce navigateur.' }); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser(); an.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      let smooth = null;
      const timer = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        const rms = Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length) || 1e-6;
        const db = clamp(20 * Math.log10(rms) + 94); // estimation grossière : 0 dBFS ≈ 94 dB SPL
        smooth = smooth === null ? db : smooth * 0.7 + db * 0.3;
        update({ level: smooth });
      }, 500);
      mic = { stream, ctx, timer };
      update({ mode: 'mic', wander: false, error: null });
    } catch {
      update({ error: 'Accès au microphone refusé.' });
    }
  },
  off() { stopWander(); stopMic(); update({ mode: 'off', level: null, wander: false, error: null }); },
};

export function useNoise() {
  const [s, set] = useState(state);
  useEffect(() => noise.subscribe(set), []);
  return s;
}
