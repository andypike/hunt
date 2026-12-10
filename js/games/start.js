// Level 0: systems check. Unlocks audio + motion, then "tilt the ball into the ring and hold".
import { requestMotion, onTilt } from '../motion.js';
import { sfx, unlockAudio, tone } from '../audio.js';
import { sparks } from '../fx.js';

export default function mount(root, api) {
  root.innerHTML = `
    <div class="status" data-status>SYSTEMS CHECK</div>
    <div class="tilt-arena"><div class="target"></div><div class="ball"></div></div>
    <p class="sub" data-msg style="text-align:center">Enable sensors, then tilt your phone to roll the ball into the ring. Hold it there for 2 seconds.</p>
    <button class="btn cyan big pulse" type="button" data-enable>Enable sensors</button>`;

  const arena = root.querySelector('.tilt-arena');
  const ball = root.querySelector('.ball');
  const target = root.querySelector('.target');
  const status = root.querySelector('[data-status]');
  const msg = root.querySelector('[data-msg]');
  const btn = root.querySelector('[data-enable]');

  let raf = 0;
  let off = () => {};
  let base = null;
  let tx = 0, ty = 0; // tilt input -1..1
  let x = -0.6, y = -0.6, vx = 0, vy = 0; // normalised position, -1..1 = arena radius
  let held = 0;
  let last = 0;
  let done = false;
  let dragging = false;

  const place = () => {
    ball.style.left = `${50 + x * 44}%`;
    ball.style.top = `${50 + y * 44}%`;
  };
  place();

  function loop(t) {
    const dt = Math.min(0.05, (t - (last || t)) / 1000);
    last = t;
    if (!dragging) {
      vx = (vx + tx * 3.2 * dt) * 0.96;
      vy = (vy + ty * 3.2 * dt) * 0.96;
      x += vx * dt * 2.2;
      y += vy * dt * 2.2;
    }
    const r = Math.hypot(x, y);
    if (r > 1) { x /= r; y /= r; vx *= -0.3; vy *= -0.3; }
    place();
    const inside = Math.hypot(x, y) < 0.16;
    target.classList.toggle('hot', inside);
    if (inside) {
      const before = Math.floor(held * 4);
      held += dt;
      if (Math.floor(held * 4) !== before) tone(440 + held * 300, { dur: 0.06, type: 'sine', vol: 0.15 });
      status.textContent = `LOCKING… ${Math.max(0, 2 - held).toFixed(1)}s`;
      if (held >= 2 && !done) {
        done = true;
        status.textContent = 'ALL SYSTEMS GO';
        status.className = 'status good';
        const rect = arena.getBoundingClientRect();
        sparks(rect.left + rect.width / 2, rect.top + rect.height / 2, '#f9c80e', 50);
        sfx.good();
        setTimeout(api.win, 900);
        return;
      }
    } else if (held > 0) {
      held = 0;
      status.textContent = 'HOLD IT IN THE RING';
    }
    raf = requestAnimationFrame(loop);
  }

  btn.addEventListener('click', async () => {
    unlockAudio();
    sfx.click();
    const ok = await requestMotion();
    btn.remove();
    if (ok) {
      status.textContent = 'SENSORS ONLINE';
      off = onTilt(({ beta, gamma }) => {
        if (base === null) base = beta;
        tx = Math.max(-1, Math.min(1, gamma / 25));
        ty = Math.max(-1, Math.min(1, (beta - base) / 25));
      });
    } else {
      status.textContent = 'MOTION BLOCKED';
      status.className = 'status bad';
      msg.textContent = 'Motion access was refused. Later levels need it! For now, drag the ball with your finger. To fix it: close this tab, scan the code again, and tap Allow.';
    }
    raf = requestAnimationFrame(loop);
  });

  // Finger fallback (also handy for testing on a laptop).
  arena.addEventListener('pointerdown', (e) => { dragging = true; arena.setPointerCapture(e.pointerId); move(e); });
  arena.addEventListener('pointermove', (e) => dragging && move(e));
  arena.addEventListener('pointerup', () => { dragging = false; vx = vy = 0; });
  function move(e) {
    const r = arena.getBoundingClientRect();
    x = ((e.clientX - r.left) / r.width - 0.5) / 0.44;
    y = ((e.clientY - r.top) / r.height - 0.5) / 0.44;
  }

  return () => { cancelAnimationFrame(raf); off(); };
}
