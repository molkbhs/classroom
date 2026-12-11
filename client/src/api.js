import { useCallback, useEffect, useState } from 'react';
import { network } from './context/network.js';

let token = localStorage.getItem('token');
export const setToken = (t) => {
  token = t;
  t ? localStorage.setItem('token', t) : localStorage.removeItem('token');
};

export async function api(path, { method = 'GET', body, form } = {}) {
  await network.gate(); // réseau simulé : latence (faible) ou échec (coupé)
  const res = await fetch(path, {
    method,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) { setToken(null); window.dispatchEvent(new Event('auth-expired')); }
    throw new Error(data.error || 'Une erreur est survenue. Réessayez.');
  }
  return data;
}

export let pollFactor = 1; // le mode économie ralentit l'actualisation
export const setPollFactor = (n) => { pollFactor = n; };

// Loads data and exposes loading / error / reload so every screen shows system status.
export function useFetch(path, { poll } = {}) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const load = useCallback(async (silent) => {
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    try { setState({ data: await api(path), loading: false, error: null }); }
    catch (e) { setState((s) => ({ ...s, loading: false, error: e.message })); }
  }, [path]);
  useEffect(() => { load(false); }, [load]);
  // une simulation demande à tous les écrans ouverts de se recharger tout de suite
  useEffect(() => { const r = () => load(true); window.addEventListener('app-refresh', r); return () => window.removeEventListener('app-refresh', r); }, [load]);
  useEffect(() => {
    if (!poll) return;
    let id;
    const tick = () => { id = setTimeout(() => { load(true); tick(); }, poll * pollFactor); };
    tick();
    return () => clearTimeout(id);
  }, [poll, load]);
  return { ...state, reload: () => load(true), setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}
