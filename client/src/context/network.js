// Réseau : état réel (navigator.onLine + Network Information API si disponible) ou simulé.
// Valeurs : 'good' (bon), 'weak' (faible), 'offline' (coupé).
// En simulation, les appels à l'API passent par gate() : un réseau faible ajoute de la latence,
// un réseau coupé fait échouer la requête, comme sans connexion.
import { useEffect, useState } from 'react';
import { manager } from './manager.js';

export const LATENCY = { good: 0, weak: 1500, offline: 0 }; // ms ajoutées en simulation
const conn = typeof navigator !== 'undefined' ? navigator.connection || navigator.mozConnection || navigator.webkitConnection : null;

function readReal() {
  if (typeof navigator === 'undefined') return { value: 'good', detail: null };
  if (!navigator.onLine) return { value: 'offline', detail: 'hors ligne' };
  const t = conn?.effectiveType; // 'slow-2g' | '2g' | '3g' | '4g'
  const weak = t === 'slow-2g' || t === '2g' || conn?.saveData;
  return { value: weak ? 'weak' : 'good', detail: t ? t.toUpperCase() + (conn.downlink ? ` · ${conn.downlink} Mb/s` : '') : null };
}

let real = readReal();
let state = { value: real.value, detail: real.detail, mode: 'real', pending: 0 };
const listeners = new Set();

function emit() {
  manager.set('network', state.value, { source: state.mode === 'sim' ? 'simulation réseau' : 'API réseau' });
  listeners.forEach((fn) => fn(state));
}
function update(patch) {
  const was = state.value;
  state = { ...state, ...patch };
  emit();
  // la connexion revient : tous les écrans rechargent leurs données
  if (was === 'offline' && state.value !== 'offline') window.dispatchEvent(new Event('app-refresh'));
}

const onReal = () => { real = readReal(); if (state.mode === 'real') update({ value: real.value, detail: real.detail }); };
if (typeof window !== 'undefined') {
  window.addEventListener('online', onReal);
  window.addEventListener('offline', onReal);
  conn?.addEventListener?.('change', onReal);
}
emit();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const network = {
  get: () => state,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  set(value) { update({ mode: 'sim', value, detail: null }); },
  useReal() { real = readReal(); update({ mode: 'real', value: real.value, detail: real.detail }); },
  // appelé par api() avant chaque requête
  async gate() {
    if (state.mode !== 'sim') return;
    if (state.value === 'offline') throw new Error('Pas de connexion réseau (simulation) : réessayez quand le réseau revient.');
    if (state.value === 'weak') {
      update({ pending: state.pending + 1 });
      try { await sleep(LATENCY.weak); } finally { update({ pending: Math.max(0, state.pending - 1) }); }
      if (state.value === 'offline') throw new Error('Connexion perdue pendant la requête (simulation).');
    }
  },
};

export function useNetwork() {
  const [s, set] = useState(state);
  useEffect(() => network.subscribe(set), []);
  return s;
}
