// Level 8: The Vault. 1) Unscramble the 7 key letters. 2) Crack a 3-number safe dial by feel. 3) Door swings open.
import { sfx, tone, unlockAudio } from '../audio.js';
import { shake, sparks, wait, confetti } from '../fx.js';

const NUMS = 60;

export default function mount(root, api) {
  const { word, combo } = api.config; // Always supplied by the sealed level content.
  let alive = true;

  // ---------- Stage 1: unscramble ----------
  function stageLetters() {
    const letters = api.fragments.length ? api.fragments : [...word];
    const placed = Array(word.length).fill(null); // index into letters
    root.innerHTML = `
      <div class="status" data-status>OUTER DOOR · ENTER THE KEY WORD</div>
      <div class="vt-door-art" aria-hidden="true"><div class="vt-wheel"></div></div>
      <div class="vt-slots" data-slots></div>
      <div class="vt-tiles" data-tiles></div>
      <p class="sub" style="text-align:center;margin:0">Tap your key letters in the right order. Tap a slot to take a letter back.</p>`;
    const status = root.querySelector('[data-status]');
    const slots = root.querySelector('[data-slots]');
    const tiles = root.querySelector('[data-tiles]');
    const render = () => {
      slots.innerHTML = placed.map((li, i) => `<button type="button" class="vt-slot ${li !== null ? 'full' : ''}" data-slot="${i}">${li !== null ? letters[li] : ''}</button>`).join('');
      tiles.innerHTML = letters.map((l, i) => `<button type="button" class="vt-tile" data-tile="${i}" ${placed.includes(i) ? 'disabled' : ''}>${l}</button>`).join('');
    };
    render();
    tiles.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-tile]');
      if (!b) return;
      unlockAudio();
      const slot = placed.indexOf(null);
      if (slot < 0) return;
      placed[slot] = Number(b.dataset.tile);
      tone(600 + slot * 80, { dur: 0.06, type: 'square', vol: 0.12 });
      render();
      if (placed.includes(null)) return;
      const guess = placed.map((i) => letters[i]).join('');
      if (guess === word) {
        status.className = 'status good';
        status.textContent = 'ACCESS GRANTED';
        sfx.good();
        root.querySelector('.vt-door-art').classList.add('spin');
        const r = slots.getBoundingClientRect();
        sparks(r.left + r.width / 2, r.top + r.height / 2, '#f9c80e', 60);
        await wait(1600);
        if (alive) stageDial();
      } else {
        status.className = 'status bad';
        status.textContent = `${guess}? ACCESS DENIED`;
        sfx.denied();
        shake(slots);
        await wait(900);
        placed.fill(null);
        render();
      }
    });
    slots.addEventListener('click', (e) => {
      const b = e.target.closest('[data-slot]');
      if (!b) return;
      placed[Number(b.dataset.slot)] = null;
      sfx.click();
      render();
    });
  }

  // ---------- Stage 2: the dial ----------
  function stageDial() {
    const ticks = Array.from({ length: NUMS }, (_, i) => {
      const a = (i / NUMS) * 360;
      const major = i % 5 === 0;
      return `<line x1="100" y1="${major ? 12 : 16}" x2="100" y2="24" transform="rotate(${a} 100 100)" class="${major ? 'mj' : ''}"/>` +
        (major ? `<text x="100" y="38" transform="rotate(${a} 100 100)">${i}</text>` : '');
    }).join('');
    root.innerHTML = `
      <div class="status" data-status>INNER SAFE · FIND 3 NUMBERS</div>
      <div class="vt-lights">${combo.map(() => '<i></i>').join('')}</div>
      <div class="vt-read" data-read>00</div>
      <div class="vt-dial-wrap">
        <div class="vt-pointer"></div>
        <svg class="vt-dial" viewBox="0 0 200 200" data-dial>
          <circle cx="100" cy="100" r="96" class="rim"/><circle cx="100" cy="100" r="88" class="face"/>
          ${ticks}
          <circle cx="100" cy="100" r="40" class="hub"/>
          <rect x="96" y="62" width="8" height="20" rx="3" class="knob"/>
        </svg>
        <div class="vt-core" data-core></div>
      </div>
      <button class="btn gold big" type="button" data-pull>Pull handle</button>`;
    const dial = root.querySelector('[data-dial]');
    const read = root.querySelector('[data-read]');
    const core = root.querySelector('[data-core]');
    const status = root.querySelector('[data-status]');
    const lights = [...root.querySelectorAll('.vt-lights i')];
    const pull = root.querySelector('[data-pull]');
    let rot = 0; // degrees
    let step = 0;
    let lastNum = 0;
    let dragA = null;

    const numAt = () => ((Math.round((-rot / 360) * NUMS) % NUMS) + NUMS) % NUMS;
    const render = () => {
      dial.style.transform = `rotate(${rot}deg)`;
      const n = numAt();
      read.textContent = String(n).padStart(2, '0');
      if (n !== lastNum) {
        lastNum = n;
        if (n === combo[step]) {
          // The tell: a heavier, higher click and the core flashes.
          tone(2400, { dur: 0.04, type: 'square', vol: 0.25 });
          tone(140, { dur: 0.08, type: 'sine', vol: 0.3 });
          core.classList.remove('tell'); void core.offsetWidth; core.classList.add('tell');
        } else {
          tone(1400, { dur: 0.012, type: 'square', vol: 0.05 });
        }
      }
    };
    const angleOf = (e) => {
      const r = dial.getBoundingClientRect();
      return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
    };
    const wrap = root.querySelector('.vt-dial-wrap');
    wrap.addEventListener('pointerdown', (e) => { unlockAudio(); dragA = angleOf(e); wrap.setPointerCapture(e.pointerId); });
    wrap.addEventListener('pointermove', (e) => {
      if (dragA === null) return;
      const a = angleOf(e);
      let d = a - dragA;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      dragA = a;
      rot += d;
      render();
    });
    const end = () => {
      if (dragA === null) return;
      dragA = null;
      rot = (-numAt() / NUMS) * 360; // snap to the nearest number
      render();
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);

    pull.addEventListener('click', async () => {
      unlockAudio();
      if (numAt() === combo[step]) {
        lights[step].classList.add('on');
        tone(90, { dur: 0.3, type: 'square', vol: 0.3 });
        sfx.good();
        step++;
        if (step === combo.length) {
          status.className = 'status good';
          status.textContent = 'UNLOCKED';
          pull.disabled = true;
          await wait(900);
          if (alive) stageOpen();
          return;
        }
        status.textContent = `NUMBER ${step} LOCKED · FIND NUMBER ${step + 1}`;
      } else {
        status.className = 'status bad';
        status.textContent = 'WRONG · THE LOCK RESETS';
        sfx.denied();
        shake(wrap);
        step = 0;
        lights.forEach((l) => l.classList.remove('on'));
        await wait(1100);
        status.className = 'status';
        status.textContent = 'INNER SAFE · FIND 3 NUMBERS';
      }
    });
    render();
  }

  // ---------- Stage 3: door opens ----------
  async function stageOpen() {
    root.innerHTML = `
      <div class="vt-open">
        <div class="vt-glow"></div>
        <div class="vt-bigdoor"><div class="vt-wheel"></div></div>
      </div>
      <div class="status good">THE VAULT IS OPEN</div>`;
    tone(60, { dur: 1.6, type: 'sawtooth', vol: 0.2, slide: 40 });
    await wait(150);
    root.querySelector('.vt-open').classList.add('go');
    await wait(1700);
    confetti(200);
    sfx.win();
    await wait(1200);
    if (alive) api.win();
  }

  stageLetters();
  return () => { alive = false; };
}
