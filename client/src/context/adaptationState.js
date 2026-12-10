// État des adaptations, sans React (donc testable). Les règles « mixte » attendent un accord.
import { RULES, evaluate } from './rules.js';

export const initialState = { active: new Set(), choices: {}, log: [] };

export const statusOf = (state, rule) =>
  state.choices[rule.id] ?? (rule.initiative === 'système' ? 'applied' : 'proposed');

export function reducer(state, action) {
  if (action.type === 'context') {
    const active = evaluate(action.ctx, state.active);
    const started = [...active].filter((id) => !state.active.has(id));
    const ended = [...state.active].filter((id) => !active.has(id));
    if (!started.length && !ended.length) return state;
    const choices = { ...state.choices };
    ended.forEach((id) => delete choices[id]); // nouvel épisode = nouvelle proposition
    const log = [...state.log,
      ...started.map((id) => ({ id, what: 'déclenchée', at: action.at })),
      ...ended.map((id) => ({ id, what: 'terminée', at: action.at }))];
    return { active, choices, log };
  }
  const { id, type, at } = action; // accept | reject | restore
  const rule = RULES.find((r) => r.id === id);
  if (!state.active.has(id) || !rule) return state;
  const choices = { ...state.choices };
  if (type === 'accept') choices[id] = 'applied';
  else if (type === 'reject') choices[id] = 'rejected';
  else delete choices[id];
  return { ...state, choices, log: [...state.log, { id, what: type, at }] };
}

export const appliedIds = (state) =>
  new Set(RULES.filter((r) => state.active.has(r.id) && statusOf(state, r) === 'applied').map((r) => r.id));
