import { readFileSync } from 'node:fs';
import { createContextManager } from './ContextManager.js';
import { evaluate } from './rules.js';

const steps = JSON.parse(readFileSync(new URL('./scenario.json', import.meta.url)));
const manager = createContextManager();
let active = new Set(), failed = 0;
for (const step of steps) {
  for (const [key, value] of Object.entries(step.set)) manager.set(key, value);
  active = evaluate(manager.snapshot(), active);
  const got = [...active].sort().join(', '), want = [...step.expect].sort().join(', ');
  if (got !== want) failed++;
  console.log(`${got === want ? 'OK ' : 'ERR'} ${step.t} ${step.label} → ${got || 'aucune adaptation'}`);
}
process.exit(failed ? 1 : 0);
