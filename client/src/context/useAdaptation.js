import { useEffect, useReducer } from 'react';
import { initialState, reducer, appliedIds } from './adaptationState.js';

export function useAdaptation(manager) {
  const [state, dispatch] = useReducer(reducer, initialState);
  useEffect(() => {
    const update = (ctx) => dispatch({ type: 'context', ctx, at: Date.now() });
    update(manager.snapshot());
    const unsubscribe = manager.subscribe(update);
    const timer = setInterval(() => update(manager.snapshot()), 5000); // détecte les données expirées
    return () => { unsubscribe(); clearInterval(timer); };
  }, [manager]);
  const send = (type) => (id) => dispatch({ type, id, at: Date.now() });
  return { state, applied: appliedIds(state), accept: send('accept'), reject: send('reject'), restore: send('restore') };
}
