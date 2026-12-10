import assert from 'node:assert/strict';
import { initialState, reducer, appliedIds } from './adaptationState.js';

const battery = (value) => ({ type: 'context', ctx: { battery: { value, confidence: 100 } }, at: 0 });
const choose = (type) => ({ type, id: 'economy', at: 0 });

let s = reducer(initialState, battery(15));
assert.equal(appliedIds(s).has('economy'), false); console.log('OK pas de mode économie à 15 %');
s = reducer(s, battery(8));
assert.equal(appliedIds(s).has('economy'), true); console.log('OK mode économie automatique sous 10 %');
s = reducer(s, choose('reject'));
assert.equal(appliedIds(s).has('economy'), false); console.log('OK désactivable par l’utilisateur');
s = reducer(s, battery(12));
assert.equal(s.choices.economy, 'rejected'); console.log('OK le refus est respecté (hystérésis : sortie à 15 %)');
s = reducer(reducer(s, battery(50)), battery(5));
assert.equal(appliedIds(s).has('economy'), true); console.log('OK réactivé au nouvel épisode');
