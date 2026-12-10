// Level 4: find a 4-digit code (no repeated digits) in 8 guesses with right-place / wrong-place feedback.
import { sfx } from '../audio.js';
import { shake, sparks, wait } from '../fx.js';

function newCode(len) {
  const digits = [...'0123456789'];
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [digits[i], digits[j]] = [digits[j], digits[i]];
  }
  return digits.slice(0, len);
}

function score(guess, code) {
  let g = 0, a = 0;
  guess.forEach((d, i) => {
    if (code[i] === d) g++;
    else if (code.includes(d)) a++;
  });
  return { g, a };
}

export default function mount(root, api) {
  const { length = 4, guesses = 8 } = api.config;
  let code, rows, cur, given, strip, busy = false;

  root.innerHTML = `
    <div class="status" data-status></div>
    <div class="cb-board" data-board></div>
    <div class="cb-strip" data-strip aria-label="Digit notes: tap to cross out"></div>
    <div class="cb-keys" data-keys>
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => `<button type="button" data-d="${d}">${d}</button>`).join('')}
      <button type="button" class="wide" data-del>⌫ DEL</button>
      <button type="button" class="go" data-go>CHECK</button>
    </div>`;
  const status = root.querySelector('[data-status]');
  const board = root.querySelector('[data-board]');
  const stripEl = root.querySelector('[data-strip]');
  const keys = root.querySelector('[data-keys]');

  function reset() {
    code = newCode(length);
    rows = [];
    cur = [];
    strip = Array(10).fill('');
    given = api.hintActive ? Math.floor(Math.random() * length) : -1;
    if (given >= 0) cur[given] = code[given];
    status.className = 'status';
    status.textContent = `${guesses} GUESSES LEFT`;
    render();
  }

  api.setOnHint(() => {
    api.hintActive = true;
    given = Math.floor(Math.random() * length);
    // Re-fit the current entry around the revealed digit.
    const typed = cur.filter((d, i) => d !== undefined && i !== given && d !== code[given]);
    cur = [];
    cur[given] = code[given];
    for (const d of typed) {
      const slot = [...Array(length).keys()].find((i) => cur[i] === undefined);
      if (slot !== undefined) cur[slot] = d;
    }
    render();
  });

  const filled = () => cur.filter((d) => d !== undefined).length;

  function render() {
    const lines = [];
    for (let r = 0; r < guesses; r++) {
      const done = rows[r];
      const isCur = r === rows.length;
      const cells = Array.from({ length }, (_, i) => {
        const d = done ? done.guess[i] : isCur ? cur[i] : undefined;
        const cls = ['cb-cell', d !== undefined && isCur ? 'filled' : '', isCur && i === given ? 'given' : ''].join(' ');
        return `<div class="${cls}">${d ?? ''}</div>`;
      }).join('');
      const sc = done ? `<div class="cb-score"><span class="g">●${done.g}</span><span class="a">○${done.a}</span></div>` : '<div></div>';
      lines.push(`<div class="cb-row ${isCur ? 'current' : ''} ${done ? 'done' : ''}">${cells}${sc}</div>`);
    }
    board.innerHTML = lines.join('');
    stripEl.innerHTML = [...'0123456789'].map((d) => `<button type="button" class="${strip[d]}" data-s="${d}">${d}</button>`).join('');
    for (const b of keys.querySelectorAll('[data-d]')) b.disabled = cur.includes(b.dataset.d) || filled() >= length;
  }

  async function check() {
    if (busy || filled() < length) return;
    const guess = [...cur];
    const s = score(guess, code);
    rows.push({ guess, ...s });
    cur = [];
    if (given >= 0) cur[given] = code[given];
    render();
    if (s.g === length) {
      busy = true;
      status.className = 'status good';
      status.textContent = `CODE CRACKED IN ${rows.length}`;
      const r = board.getBoundingClientRect();
      sparks(r.left + r.width / 2, r.top + 40 * rows.length, '#39ff88', 70);
      sfx.good();
      setTimeout(api.win, 1300);
      return;
    }
    s.g || s.a ? sfx.click() : sfx.tick();
    const left = guesses - rows.length;
    if (left === 0) {
      busy = true;
      sfx.bad();
      shake(board);
      status.className = 'status bad';
      status.textContent = `LOCKED OUT · IT WAS ${code.join('')}`;
      await wait(2600);
      busy = false;
      reset();
      status.textContent = `NEW CODE · ${guesses} GUESSES`;
      return;
    }
    status.textContent = `${left} GUESS${left === 1 ? '' : 'ES'} LEFT`;
  }

  keys.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || busy) return;
    if (b.dataset.d !== undefined) {
      const slot = [...Array(length).keys()].find((i) => cur[i] === undefined);
      if (slot === undefined) return;
      cur[slot] = b.dataset.d;
      sfx.click();
    } else if ('del' in b.dataset) {
      const idx = [...Array(length).keys()].reverse().find((i) => cur[i] !== undefined && i !== given);
      if (idx !== undefined) cur[idx] = undefined;
    } else if ('go' in b.dataset) {
      return check();
    }
    render();
  });

  // Notes strip: tap cycles normal -> crossed out -> definitely in.
  stripEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    const d = b.dataset.s;
    strip[d] = strip[d] === '' ? 'out' : strip[d] === 'out' ? 'in' : '';
    render();
  });

  reset();
  return () => {};
}
