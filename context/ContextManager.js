// Centralise, normalise et horodate le contexte. L'IHM ne lit jamais un capteur directement.
export function createContextManager({ clock = () => Date.now() } = {}) {
  const values = {};
  const listeners = new Set();
  const snapshot = () => {
    const out = {};
    for (const [key, v] of Object.entries(values)) {
      const stale = v.ttl != null && clock() - v.at > v.ttl; // donnée trop ancienne = inconnue
      out[key] = stale ? { ...v, value: null, confidence: 0, stale: true } : { ...v, stale: false };
    }
    return out;
  };
  return {
    snapshot,
    set(key, value, { source = 'simulation', confidence = 100, ttl = null } = {}) {
      values[key] = { value: value ?? null, source, confidence: value == null ? 0 : confidence, ttl, at: clock() };
      listeners.forEach((fn) => fn(snapshot()));
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
