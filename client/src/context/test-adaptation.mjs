import assert from 'node:assert/strict';
import { initialState, reducer, appliedIds } from './adaptationState.js';

const battery = (value) => ({ type: 'context', ctx: { battery: { value, confidence: 100 } }, at: 0 });
const choose = (type) => ({ type, id: 'economy', at: 0 });

let s = reducer(initialState, battery(14));
assert.equal(appliedIds(s).has('economy'), false); console.log('OK proposé, pas imposé');
s = reducer(s, choose('accept'));
assert.equal(appliedIds(s).has('economy'), true); console.log('OK accepté');
s = reducer(s, choose('reject'));
assert.equal(appliedIds(s).has('economy'), false); console.log('OK retour arrière');
s = reducer(s, battery(15));
assert.equal(s.choices.economy, 'rejected'); console.log('OK le refus est respecté');
s = reducer(reducer(s, battery(50)), battery(10));
assert.equal(s.choices.economy, undefined); console.log('OK reproposé au nouvel épisode');
