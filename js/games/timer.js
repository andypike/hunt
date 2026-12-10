// Level 1: stop the clock at exactly 18.00s. The display fades out after a few seconds.
import { sfx } from '../audio.js';
import { shake, sparks } from '../fx.js';

export default function mount(root, api) {
  const { target = 18, tolerance = 0.1, visibleFor = 3 } = api.config;
  root.innerHTML = `
    <div class="status" data-status>TARGET ${target.toFixed(2)}s · ±${tolerance.toFixed(2)}</div>
    <div class="clock" data-clock>0.00<small>SECONDS</small></div>
    <div class="history" data-history aria-label="Recent attempts"></div>
    <button class="tap-zone" type="button" data-tap>START</button>`;

  const clock = root.querySelector('[data-clock]');
  const status = root.querySelector('[data-status]');
  const history = root.querySelector('[data-history]');
  const tap = root.querySelector('[data-tap]');
  const attempts = [];
  let t0 = 0, raf = 0, running = false, lastTick = 0, cooldown = false;

  const show = (s) => { clock.firstChild.nodeValue = s.toFixed(2); };

  function frame(now) {
    const t = (now - t0) / 1000;
    if (t < visibleFor) {
      show(t);
      const sec = Math.floor(t);
      if (sec > lastTick) { lastTick = sec; sfx.tick(); }
    } else if (!clock.classList.contains('gone')) {
      clock.classList.add('gone');
      clock.firstChild.nodeValue = '--.--';
      status.textContent = 'YOU’RE ON YOUR OWN…';
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    running = true;
    lastTick = 0;
    t0 = performance.now();
    clock.classList.remove('gone');
    status.className = 'status';
    status.textContent = 'COUNTING…';
    tap.textContent = 'STOP';
    tap.classList.add('running');
    sfx.tick();
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    const t = (performance.now() - t0) / 1000;
    running = false;
    cancelAnimationFrame(raf);
    clock.classList.remove('gone');
    show(t);
    tap.classList.remove('running');
    const diff = t - target;
    const ok = Math.abs(diff) <= tolerance;
    attempts.unshift({ t, ok, close: Math.abs(diff) <= 0.5 });
    history.innerHTML = attempts.slice(0, 6).map((a) => `<span class="${a.ok ? 'win' : a.close ? 'close' : ''}">${a.t.toFixed(2)}</span>`).join('');
    if (ok) {
      status.className = 'status good';
      status.textContent = Math.abs(diff) < 0.005 ? 'FRAME PERFECT!' : `${diff > 0 ? '+' : ''}${diff.toFixed(2)}s · LOCKED IN`;
      tap.textContent = '✓';
      tap.disabled = true;
      const r = clock.getBoundingClientRect();
      sparks(r.left + r.width / 2, r.top + r.height / 2, '#39ff88', 60);
      sfx.good();
      setTimeout(api.win, 1200);
      return;
    }
    status.className = 'status bad';
    const abs = Math.abs(diff);
    const verdict = abs <= 0.3 ? 'SO CLOSE' : abs <= 1 ? 'CLOSE' : abs <= 3 ? 'NOT QUITE' : 'WAY OFF';
    status.textContent = `${verdict} · ${diff > 0 ? '+' : ''}${diff.toFixed(2)}s`;
    sfx.bad();
    shake(clock);
    // Brief lockout stops accidental double-taps from starting a new run.
    cooldown = true;
    tap.textContent = '…';
    setTimeout(() => { cooldown = false; tap.textContent = 'TRY AGAIN'; }, 900);
  }

  tap.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (cooldown) return;
    running ? stop() : start();
  });

  return () => cancelAnimationFrame(raf);
}
