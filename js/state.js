import { fnv } from './crypto.js';

const KEY = 'lvl18-save-v1';

const fresh = () => ({ balance: 0, done: {}, hints: {}, fragments: {}, log: [], started: null, finished: null });

function load() {
  try {
    return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    return fresh();
  }
}

export const state = load();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: progress lives in memory only */
  }
}

export function log(type, data = {}) {
  state.log.push({ t: new Date().toISOString(), type, ...data });
  save();
}

export function resetAll() {
  Object.assign(state, fresh());
  save();
}

// 10% of the current balance, rounded to the nearest 50p.
export const hintCost = () => Math.round((state.balance * 0.1) / 50) * 50;

export function money(p) {
  const pounds = p / 100;
  return '£' + (p % 100 === 0 ? pounds.toFixed(0) : pounds.toFixed(2));
}

export const hintsUsed = () => Object.keys(state.hints).length;

// Short code shown at the end (and in the parent panel) so Dad knows the total is genuine.
export const verifyCode = () => fnv(`verify:${state.balance}:${hintsUsed()}:${Object.keys(state.done).length}`).slice(0, 6).toUpperCase();
