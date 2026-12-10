// Level 2: repeat a growing sequence of pads. It speeds up each round. A mistake scrambles everything.
import { tone, sfx } from '../audio.js';
import { shake, sparks, wait } from '../fx.js';

const NOTES = [329.63, 440, 554.37, 659.25]; // E4, A4, C#5, E5: an A-major arpeggio

export default function mount(root, api) {
  const { target = 12, startGap = 620, minGap = 260 } = api.config;
  root.innerHTML = `
    <div class="status" data-status>TAP TO BEGIN</div>
    <div class="meter"><i data-meter></i></div>
    <div class="pads locked ${api.hintActive ? 'numbered' : ''}">
      ${[1, 2, 3, 4].map((n) => `<button class="pad" type="button" aria-label="Pad ${n}" data-i="${n - 1}"><span>${n}</span></button>`).join('')}
    </div>
    <button class="btn primary big pulse" type="button" data-go>Begin</button>`;

  const pads = root.querySelector('.pads');
  const padEls = [...pads.children];
  const status = root.querySelector('[data-status]');
  const meter = root.querySelector('[data-meter]');
  const go = root.querySelector('[data-go]');
  let seq = [];
  let pos = 0;
  let alive = true;
  let accepting = false;

  api.setOnHint(() => pads.classList.add('numbered'));

  const flash = async (i, ms) => {
    padEls[i].classList.add('lit');
    tone(NOTES[i], { dur: Math.max(0.12, ms / 1000), type: 'triangle', vol: 0.25 });
    await wait(ms);
    padEls[i].classList.remove('lit');
  };

  // Avoid a pad repeating three times in a row: it makes rounds feel random rather than unfair.
  const nextPad = () => {
    let i;
    do i = Math.floor(Math.random() * 4);
    while (seq.length >= 2 && seq.at(-1) === i && seq.at(-2) === i);
    return i;
  };

  async function playRound() {
    accepting = false;
    pads.classList.add('locked');
    seq.push(nextPad());
    pos = 0;
    meter.style.width = `${((seq.length - 1) / target) * 100}%`;
    status.className = 'status';
    status.textContent = `WATCH · ${seq.length} / ${target}`;
    const gap = Math.max(minGap, startGap - (seq.length - 1) * 32);
    await wait(650);
    for (const i of seq) {
      if (!alive) return;
      await flash(i, gap * 0.7);
      await wait(gap * 0.3);
    }
    if (!alive) return;
    status.textContent = `YOUR TURN · ${seq.length} / ${target}`;
    pads.classList.remove('locked');
    accepting = true;
  }

  async function fail() {
    accepting = false;
    pads.classList.add('locked');
    sfx.bad();
    shake(pads);
    status.className = 'status bad';
    status.textContent = `SIGNAL LOST AT ${seq.length} · SCRAMBLING…`;
    padEls.forEach((p) => p.classList.add('lit'));
    await wait(350);
    padEls.forEach((p) => p.classList.remove('lit'));
    seq = [];
    meter.style.width = '0%';
    await wait(1200);
    if (alive) playRound();
  }

  pads.addEventListener('pointerdown', async (e) => {
    const pad = e.target.closest('.pad');
    if (!pad || !accepting) return;
    e.preventDefault();
    const i = Number(pad.dataset.i);
    if (i !== seq[pos]) return fail();
    flash(i, 160);
    pos++;
    if (pos === seq.length) {
      accepting = false;
      if (seq.length >= target) {
        meter.style.width = '100%';
        status.className = 'status good';
        status.textContent = 'SIGNAL LOCKED';
        const r = pads.getBoundingClientRect();
        sparks(r.left + r.width / 2, r.top + r.height / 2, '#05d9e8', 70);
        await wait(300);
        sfx.good();
        setTimeout(api.win, 1100);
      } else {
        await wait(200);
        sfx.good();
        playRound();
      }
    }
  });

  go.addEventListener('click', () => {
    go.remove();
    playRound();
  });

  return () => { alive = false; };
}
