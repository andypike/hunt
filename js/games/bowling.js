// Level 3: Strike Zone. 3 strikes from 5 balls.
// Controls: tap to lock position (ball slides) -> drag on the lane to aim -> hold BOWL to charge power, release to throw.
import { simulate, PINS, LANE_W, LANE_L, BALL_R, PIN_R } from './bowling-physics.js';
import { sfx, tone, unlockAudio } from '../audio.js';
import { shake, sparks, wait } from '../fx.js';

const BOARD = LANE_W / 39;
const MARKS = [-3, -2, -1, 0, 1, 2, 3].map((n) => n * 5 * BOARD); // dots and arrows, ~5.3" apart
const ARROW_Y = 180;
const POS_MAX = 16;
const AIM_MAX = 2.5;

export default function mount(root, api) {
  const { needStrikes = 3, balls = 5 } = api.config;
  root.innerHTML = `
    <div class="bw-top"><div class="bw-balls" data-balls></div><div class="status" data-status>TAP THE LANE TO LOCK POSITION</div></div>
    <div class="bw-wrap"><canvas class="bw-lane"></canvas><div class="bw-verdict" data-verdict></div></div>
    <div class="bw-readout" data-readout></div>
    <div class="bw-controls">
      <div class="bw-power"><i data-power></i></div>
      <button class="btn primary big bw-bowl" type="button" data-bowl disabled>Hold to bowl</button>
    </div>`;
  const cv = root.querySelector('canvas');
  const ctx = cv.getContext('2d');
  const status = root.querySelector('[data-status]');
  const verdictEl = root.querySelector('[data-verdict]');
  const ballsEl = root.querySelector('[data-balls]');
  const readout = root.querySelector('[data-readout]');
  const powerEl = root.querySelector('[data-power]');
  const bowlBtn = root.querySelector('[data-bowl]');

  let W = 0, H = 0;
  let alive = true, raf = 0;
  let phase = 'pos'; // pos -> aim -> rolling -> result
  let t0 = performance.now();
  let pos = 0, aim = 1, power = 0, charging = false, chargeT0 = 0;
  let results = []; // per ball: true = strike
  let ball = null; // { path, i, startT }
  let pinState = PINS.map(() => ({ down: false }));

  // ---- Perspective camera: x right, y down the lane (inches) ----
  const Z0 = 380;
  let F = 1, CX = 0, HOR = 0, CAMH = 0;
  function resize() {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    CX = W / 2;
    F = (W * 0.86 * Z0) / LANE_W; // foul line spans 86% of the width
    const zTop = Z0 + LANE_L + 60;
    // Choose camera height so foul line sits near the bottom and the pin deck near the top.
    CAMH = (H * 0.82) / (F * (1 / Z0 - 1 / zTop));
    HOR = H * 0.93 - (CAMH * F) / Z0;
  }
  const proj = (x, y) => { const z = Z0 + y; return [CX + (x * F) / z, HOR + (CAMH * F) / z, F / z]; };

  function drawLane() {
    ctx.clearRect(0, 0, W, H);
    const yEnd = LANE_L + 50;
    const [lx0, ly0] = proj(-LANE_W / 2, 0), [rx0] = proj(LANE_W / 2, 0);
    const [lx1, ly1] = proj(-LANE_W / 2, yEnd), [rx1] = proj(LANE_W / 2, yEnd);
    // Gutters
    const [glx0] = proj(-LANE_W / 2 - 9, 0), [grx0] = proj(LANE_W / 2 + 9, 0);
    const [glx1] = proj(-LANE_W / 2 - 9, yEnd), [grx1] = proj(LANE_W / 2 + 9, yEnd);
    ctx.fillStyle = '#0a0320';
    ctx.beginPath(); ctx.moveTo(glx0, ly0); ctx.lineTo(grx0, ly0); ctx.lineTo(grx1, ly1); ctx.lineTo(glx1, ly1); ctx.fill();
    // Lane wood
    const g = ctx.createLinearGradient(0, ly1, 0, ly0);
    g.addColorStop(0, '#3b1d5e'); g.addColorStop(0.5, '#6a3a6b'); g.addColorStop(1, '#a8637a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(lx0, ly0); ctx.lineTo(rx0, ly0); ctx.lineTo(rx1, ly1); ctx.lineTo(lx1, ly1); ctx.fill();
    // Boards
    ctx.strokeStyle = '#ffffff10'; ctx.lineWidth = 1;
    for (let b = 1; b < 39; b++) {
      const x = -LANE_W / 2 + b * BOARD;
      const [a, ay] = proj(x, 0), [c, cy] = proj(x, yEnd);
      ctx.beginPath(); ctx.moveTo(a, ay); ctx.lineTo(c, cy); ctx.stroke();
    }
    // Neon edges
    ctx.strokeStyle = '#05d9e8'; ctx.lineWidth = 2; ctx.shadowColor = '#05d9e8'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(lx0, ly0); ctx.lineTo(lx1, ly1); ctx.moveTo(rx0, ly0); ctx.lineTo(rx1, ly1); ctx.stroke();
    // Foul line
    ctx.strokeStyle = '#ff2a6d'; ctx.shadowColor = '#ff2a6d';
    ctx.beginPath(); ctx.moveTo(lx0, ly0); ctx.lineTo(rx0, ly0); ctx.stroke();
    ctx.shadowBlur = 0;
    // Dots (just past the foul line) and arrows
    for (const x of MARKS) {
      const [dx, dy, s] = proj(x, 20);
      ctx.fillStyle = '#ffffffaa';
      ctx.beginPath(); ctx.arc(dx, dy, Math.max(1.5, 0.55 * s), 0, 7); ctx.fill();
      const [ax, ay, as] = proj(x, ARROW_Y);
      const [, ay2] = proj(x, ARROW_Y + 22);
      ctx.fillStyle = '#f9c80ecc';
      ctx.beginPath(); ctx.moveTo(ax, ay2 - 4); ctx.lineTo(ax - 1.4 * as, ay + 2); ctx.lineTo(ax + 1.4 * as, ay + 2); ctx.fill();
    }
  }

  function drawPins(now) {
    const order = PINS.map((p, i) => i).sort((a, b) => PINS[b][1] - PINS[a][1]);
    for (const i of order) {
      const st = pinState[i];
      let [px, py] = PINS[i];
      let alpha = 1, rot = 0;
      if (st.down) {
        const k = Math.min(1, (now - st.t) / 900);
        px += st.vx * k; py += st.vy * k;
        rot = st.r * k; alpha = 1 - k;
        if (alpha <= 0) continue;
      }
      const [sx, sy, s] = proj(px, LANE_L + py);
      const r = PIN_R * s;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.fillStyle = '#00000055';
      ctx.beginPath(); ctx.ellipse(0, 0, r * 1.2, r * 0.5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.ellipse(0, -r * 1.6, r, r * 1.7, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -r * 3.9, r * 0.62, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ff2a6d';
      ctx.fillRect(-r * 0.5, -r * 3.35, r, r * 0.3);
      ctx.restore();
    }
  }

  function drawBall(x, y, spin) {
    const [sx, sy, s] = proj(x, y);
    const r = BALL_R * s;
    ctx.save();
    ctx.shadowColor = '#ff2a6d'; ctx.shadowBlur = 18;
    const g = ctx.createRadialGradient(sx - r * 0.35, sy - r * 1.35, r * 0.1, sx, sy - r, r);
    g.addColorStop(0, '#ffd1e8'); g.addColorStop(0.45, '#ff2a6d'); g.addColorStop(1, '#5b0b8a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy - r, r, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#1a0638';
    for (let k = 0; k < 3; k++) {
      const a = spin + k * 0.5;
      ctx.beginPath(); ctx.arc(sx + Math.cos(a) * r * 0.45, sy - r + Math.sin(a) * r * 0.3, r * 0.12, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function drawAim() {
    const steps = 14;
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = '#39ff88'; ctx.lineWidth = 2; ctx.shadowColor = '#39ff88'; ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let k = 0; k <= steps; k++) {
      const y = (ARROW_Y + 40) * (k / steps);
      const x = pos + Math.tan((aim * Math.PI) / 180) * y;
      const [sx, sy] = proj(x, y);
      k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
    }
    ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
  }

  const tri = (t, period) => { const k = (t % period) / period; return k < 0.5 ? k * 2 : 2 - k * 2; };

  function frame(now) {
    if (!alive) return;
    drawLane();
    drawPins(now);
    if (phase === 'pos') {
      pos = -POS_MAX + 2 * POS_MAX * tri(now - t0, 2600);
      drawBall(pos, 0, now / 300);
      updateReadout();
    } else if (phase === 'aim') {
      drawAim();
      drawBall(pos, 0, 0);
      if (charging) {
        power = tri(now - chargeT0, 1500);
        powerEl.style.transform = `scaleX(${power})`;
        updateReadout();
      }
    } else if (phase === 'rolling' && ball) {
      const i = Math.floor(((now - ball.startT) / 1000) * 120 * 1.7);
      const p = ball.path[Math.min(i, ball.path.length - 1)];
      if (!ball.hit && p[1] >= LANE_L - BALL_R) hitPins(now);
      drawBall(p[0], p[1], -i / 6);
      if (i % 9 === 0 && i < ball.path.length && i !== ball.lastRumble) { ball.lastRumble = i; tone(55 + Math.random() * 10, { dur: 0.08, type: 'sawtooth', vol: 0.05 }); }
      if (i >= ball.path.length) { phase = 'result'; showResult(); }
    }
    raf = requestAnimationFrame(frame);
  }

  function hitPins(now) {
    ball.hit = true;
    const { knocked, entry } = ball.res;
    knocked.forEach((i) => {
      const [px] = PINS[i];
      const side = px - (entry ?? 0) || (Math.random() - 0.5);
      pinState[i] = { down: true, t: now + PINS[i][1] * 6, vx: Math.sign(side) * (8 + Math.random() * 14), vy: 10 + Math.random() * 18, r: Math.sign(side) * (1 + Math.random() * 2) };
    });
    if (knocked.length) {
      for (let k = 0; k < Math.min(6, knocked.length); k++) setTimeout(() => tone(300 + Math.random() * 500, { dur: 0.07, type: 'square', vol: 0.12 }), k * 45);
      const [sx, sy] = proj(entry ?? 0, LANE_L);
      const r = cv.getBoundingClientRect();
      if (ball.res.strike) sparks(r.left + sx, r.top + sy, '#f9c80e', 50);
    }
  }

  function renderBalls() {
    ballsEl.innerHTML = Array.from({ length: balls }, (_, k) =>
      `<span class="${k < results.length ? (results[k] ? 'x' : 'm') : k === results.length ? 'now' : ''}">${k < results.length ? (results[k] ? 'X' : '·') : ''}</span>`).join('');
  }

  async function showResult() {
    const res = ball.res;
    results.push(res.strike);
    renderBalls();
    const strikes = results.filter(Boolean).length;
    if (res.strike) {
      verdictEl.innerHTML = `<b class="strike">STRIKE!</b><small>${res.verdict}</small>`;
      sfx.good();
    } else {
      verdictEl.innerHTML = `<b>${res.gutter ? 'GUTTER' : `${res.knocked.length} PIN${res.knocked.length === 1 ? '' : 'S'}`}</b><small>${res.gutter ? 'Too wide' : res.verdict}</small>`;
      if (res.gutter || res.knocked.length < 5) sfx.bad();
    }
    verdictEl.classList.add('show');
    if (strikes >= needStrikes) {
      status.className = 'status good';
      status.textContent = `${strikes} STRIKES · LEVEL COMPLETE`;
      await wait(1600);
      if (alive) api.win();
      return;
    }
    const left = balls - results.length;
    await wait(2000);
    if (!alive) return;
    verdictEl.classList.remove('show');
    if (strikes + left < needStrikes) {
      status.className = 'status bad';
      status.textContent = `${strikes}/${needStrikes} STRIKES · OUT OF BALLS`;
      shake(cv);
      sfx.denied();
      await wait(1800);
      if (!alive) return;
      results = [];
      renderBalls();
    }
    newBall();
  }

  function newBall() {
    pinState = PINS.map(() => ({ down: false }));
    phase = 'pos';
    t0 = performance.now();
    ball = null;
    status.className = 'status';
    status.textContent = 'TAP THE LANE TO LOCK POSITION';
    bowlBtn.disabled = true;
    powerEl.style.transform = 'scaleX(0)';
  }

  // ---- Input ----
  let dragX = null, dragAim = 0;
  cv.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (phase === 'pos') {
      pos = Math.round(pos * 4) / 4;
      phase = 'aim';
      sfx.click();
      status.textContent = 'DRAG TO AIM · HOLD BOWL TO THROW';
      bowlBtn.disabled = false;
      return;
    }
    if (phase === 'aim') { dragX = e.clientX; dragAim = aim; cv.setPointerCapture(e.pointerId); }
  });
  cv.addEventListener('pointermove', (e) => {
    if (phase !== 'aim' || dragX === null) return;
    const next = Math.max(-AIM_MAX, Math.min(AIM_MAX, dragAim + ((e.clientX - dragX) / W) * 3));
    const snapped = Math.round(next * 20) / 20;
    if (snapped !== aim) { aim = snapped; tone(1800, { dur: 0.01, vol: 0.03, type: 'sine' }); }
    updateReadout();
  });
  const endDrag = () => { dragX = null; };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);

  bowlBtn.addEventListener('pointerdown', (e) => {
    if (phase !== 'aim') return;
    e.preventDefault();
    charging = true;
    chargeT0 = performance.now();
    bowlBtn.setPointerCapture(e.pointerId);
  });
  bowlBtn.addEventListener('pointerup', () => {
    if (!charging || phase !== 'aim') return;
    charging = false;
    power = Math.round(power * 100) / 100;
    bowlBtn.disabled = true;
    const res = simulate(pos, aim, power);
    ball = { path: res.path, res, startT: performance.now(), hit: false };
    phase = 'rolling';
    status.textContent = 'ROLLING…';
    sfx.whoosh();
    updateReadout();
  });
  bowlBtn.addEventListener('contextmenu', (e) => e.preventDefault());

  function updateReadout() {
    const dot = pos / (5 * BOARD);
    readout.textContent = `POSITION ${dot >= 0 ? '+' : ''}${dot.toFixed(1)} DOTS · AIM ${aim >= 0 ? '+' : ''}${aim.toFixed(2)}° · POWER ${Math.round(power * 100)}%`;
  }

  const ro = new ResizeObserver(resize);
  ro.observe(cv);
  resize();
  renderBalls();
  updateReadout();
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}
