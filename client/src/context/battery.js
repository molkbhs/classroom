// Batterie : niveau réel (API Battery du navigateur, si disponible) ou simulé.
// L'état vit ici, hors des pages, pour que la décharge simulée continue quand on change d'onglet.
import { useEffect, useState } from 'react';
import { manager } from './manager.js';

let state = { level: null, charging: false, mode: 'real', speed: 0, realAvailable: false }; // speed : % par seconde (+ charge, − décharge)
let real = { level: null, charging: false };
let timer = null;
const listeners = new Set();

function emit() {
  manager.set('battery', state.level === null ? null : Math.round(state.level), { source: state.mode === 'sim' ? 'simulation batterie' : 'API batterie' });
  listeners.forEach((fn) => fn(state));
}
function update(patch) { state = { ...state, ...patch }; emit(); }

function tick() {
  if (state.mode !== 'sim' || !state.speed) return;
  const level = Math.min(100, Math.max(0, state.level + state.speed));
  update({ level, speed: level <= 0 || level >= 100 ? 0 : state.speed, charging: state.speed > 0 && level < 100 });
}
function ensureTimer() { if (!timer) timer = setInterval(tick, 1000); }

// Batterie réelle (Chrome, Edge… ; pas Firefox ni Safari)
if (typeof navigator !== 'undefined' && navigator.getBattery) {
  navigator.getBattery().then((b) => {
    const read = () => {
      real = { level: Math.round(b.level * 100), charging: b.charging };
      if (state.mode === 'real') update({ ...real, realAvailable: true }); else update({ realAvailable: true });
    };
    read();
    b.addEventListener('levelchange', read);
    b.addEventListener('chargingchange', read);
  }).catch(() => {});
}

export const battery = {
  get: () => state,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  set(level) { ensureTimer(); update({ mode: 'sim', level: Math.min(100, Math.max(0, level)), speed: 0, charging: false }); },
  drain(speed = -1) { ensureTimer(); update({ mode: 'sim', level: state.level ?? 100, speed, charging: speed > 0 }); },
  stop() { update({ speed: 0, charging: false }); },
  useReal() { update({ mode: 'real', speed: 0, level: real.level, charging: real.charging }); },
};

export function useBattery() {
  const [s, set] = useState(state);
  useEffect(() => battery.subscribe(set), []);
  return s;
}
