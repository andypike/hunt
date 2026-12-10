// Level 5: The Wall. Tilt to move your reaching hand, tap to grab the next hold before your grip runs out.
// The route is fixed (seeded), so it can be learned.
import { requestMotion, onTilt } from '../motion.js';
import { sfx, tone, unlockAudio } from '../audio.js';
import { shake, sparks, wait } from '../fx.js';

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLORS = ['#ff2a6d', '#05d9e8', '#f9c80e', '#39ff88', '#b026ff'];

export function makeRoute(height) {
  const r = rng(18);
  const n = Math.round(height / 0.6);
  const holds = [];
  let x = 0.5;
  for (let i = 1; i <= n; i++) {
    const k = i / n; // 0..1 up the wall
    const jug = i % 8 === 0;
    const spread = 0.18 + 0.32 * k;
    let nx = x + (r() < 0.5 ? -1 : 1) * (0.1 + r() * spread);
    if (nx < 0.12 || nx > 0.88) nx = x - (nx - x); // bounce off the edges
    x = Math.min(0.88, Math.max(0.12, nx));
    holds.push({ x, m: i * 0.6, size: jug ? 0.13 : 0.11 - 0.045 * k, jug, color: COLORS[i % COLORS.length], rot: r() * 6 });
  }
  return holds;
}

export default function mount(root, api) {
  const { height = 18 } = api.config;
  const holds = makeRoute(height);
  let big = api.hintActive ? 1.4 : 1;
  api.setOnHint(() => { big = 1.4; });

  root.innerHTML = `
    <div class="cl-hud"><div><small>HEIGHT</small><b data-h>0.0m</b></div><div class="cl-grip"><small>GRIP</small><div class="meter"><i data-grip></i></div></div><div><small>BEST</small><b data-best>0.0m</b></div></div>
    <div class="cl-wrap"><canvas class="cl-wall"></canvas><div class="bw-verdict" data-verdict></div></div>
    <p class="sub" data-msg style="text-align:center;margin:0">Tilt left and right to move your hand. Tap anywhere to grab when it’s over the next hold.</p>
    <button class="btn primary big pulse" type="button" data-go>Chalk up</button>`;
  const cv = root.querySelector('canvas');
  const ctx = cv.getContext('2d');
  const hEl = root.querySelector('[data-h]');
  const bestEl = root.querySelector('[data-best]');
  const gripEl = root.querySelector('[data-grip]');
  const verdict = root.querySelector('[data-verdict]');
  const msg = root.querySelector('[data-msg]');
  const go = root.querySelector('[data-go]');

  let W = 0, H = 0, alive = true, raf = 0, last = 0;
  let playing = false, falling = null;
  let idx = 0; // index of the hold we're currently on (-1 = ground)
  let grip = 100, best = 0;
  let hand = 0.5, target = 0.5, base = null, useTilt = false;
  let cam = 0; // metres of camera offset
  let off = () => {};
  const M = () => H / 4.2; // pixels per metre

  function resize() {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const curM = () => (idx < 0 ? 0 : holds[idx].m);
  const curX = () => (idx < 0 ? 0.5 : holds[idx].x);
  const yOf = (m) => H * 0.78 - (m - cam) * M();

  function drawWall(now) {
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#1d0a3d'); g.addColorStop(1, '#2b0f4f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Panel grid (bolt holes) scrolling with the camera
    ctx.fillStyle = '#ffffff12';
    const step = M() * 0.3;
    const offY = (cam * M()) % step;
    for (let y = -step + offY; y < H + step; y += step) for (let x = step / 2; x < W; x += step) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 7); ctx.fill(); }
    // Height markers
    ctx.font = '600 11px Orbitron, sans-serif';
    ctx.fillStyle = '#05d9e888';
    for (let m = Math.floor(cam) - 1; m < cam + 6; m++) {
      if (m < 0 || m > height) continue;
      const y = yOf(m);
      ctx.fillRect(0, y, 10, 1);
      ctx.fillText(`${m}m`, 13, y + 4);
    }
    // Top
    const ty = yOf(height + 0.6);
    if (ty > -40) {
      ctx.fillStyle = '#f9c80e';
      ctx.shadowColor = '#f9c80e'; ctx.shadowBlur = 20;
      ctx.fillRect(W * 0.2, ty, W * 0.6, 6);
      ctx.shadowBlur = 0;
      ctx.fillText('TOP', W / 2 - 14, ty - 8);
    }
    // Start pad
    const sy = yOf(0);
    if (sy < H + 40) {
      ctx.fillStyle = '#ffffff22';
      ctx.fillRect(W * 0.38, sy - 6, W * 0.24, 12);
      ctx.fillStyle = '#ffffff88';
      ctx.font = '700 9px Orbitron, sans-serif';
      ctx.fillText('START', W / 2 - 16, sy + 22);
    }
    // Holds
    holds.forEach((h, i) => {
      const y = yOf(h.m);
      if (y < -60 || y > H + 60) return;
      const r = h.size * W * 0.5 * big;
      const next = i === idx + 1;
      ctx.save();
      ctx.translate(h.x * W, y);
      ctx.rotate(h.rot);
      ctx.shadowColor = h.color; ctx.shadowBlur = next ? 24 + Math.sin(now / 150) * 8 : 8;
      ctx.fillStyle = i <= idx ? h.color + '66' : h.color;
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const rr = r * (0.8 + 0.2 * Math.sin(k * 2.3 + h.rot));
        k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.75) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.75);
      }
      ctx.closePath(); ctx.fill();
      if (h.jug) { ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.font = '900 10px Orbitron'; ctx.fillText('JUG', -11, 4); }
      ctx.restore();
    });
  }

  function drawClimber(handX) {
    const hx = curX() * W, hy = yOf(curM());
    const fallY = falling ? falling.dy : 0;
    const body = { x: hx + (handX * W - hx) * 0.25, y: hy + M() * 0.55 + fallY };
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.shadowColor = '#05d9e8'; ctx.shadowBlur = 12;
    // Rope from the top
    ctx.strokeStyle = '#ff2a6d55'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(body.x, body.y); ctx.lineTo(body.x + 6, -10); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
    // Body
    ctx.beginPath(); ctx.moveTo(body.x, body.y - 14); ctx.lineTo(body.x, body.y + 26); ctx.stroke();
    ctx.beginPath(); ctx.arc(body.x, body.y - 24, 9, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
    // Legs
    ctx.beginPath(); ctx.moveTo(body.x, body.y + 26); ctx.lineTo(body.x - 14, body.y + 50); ctx.moveTo(body.x, body.y + 26); ctx.lineTo(body.x + 12, body.y + 46); ctx.stroke();
    // Holding arm
    if (!falling) { ctx.beginPath(); ctx.moveTo(body.x, body.y - 10); ctx.lineTo(hx, hy); ctx.stroke(); }
    // Reaching arm + chalk hand
    if (playing && !falling) {
      const nx = handX * W, ny = idx + 1 < holds.length ? yOf(holds[idx + 1].m) : hy - M() * 0.6;
      ctx.beginPath(); ctx.moveTo(body.x, body.y - 10); ctx.lineTo(nx, ny); ctx.stroke();
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffffffdd';
      ctx.beginPath(); ctx.arc(nx, ny, 9, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ffffff66'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(nx, ny, 15, 0, 7); ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const k = Math.min(1, curM() / height);
    if (playing && !falling) {
      grip -= (8.5 + 5 * k) * dt;
      if (grip <= 0) fall('GRIP GONE');
      // Hand follows the input, with a fatigue wobble when grip is low.
      hand += (target - hand) * Math.min(1, dt * 12);
    }
    const pump = playing && !falling ? (1 - Math.max(0, grip) / 100) ** 2 * 0.07 : 0;
    const handX = hand + Math.sin(now / 90) * pump + Math.sin(now / 37) * pump * 0.5;
    // Camera eases to the current hold
    const camTarget = Math.max(0, curM() - 0.6);
    cam += (camTarget - cam) * Math.min(1, dt * 5);
    if (falling) {
      falling.v += 2600 * dt;
      falling.dy += falling.v * dt;
    }
    drawWall(now);
    drawClimber(handX);
    gripEl.style.width = `${Math.max(0, grip)}%`;
    gripEl.parentElement.classList.toggle('low', grip < 30);
    hEl.textContent = `${curM().toFixed(1)}m`;
    root._handX = handX;
    raf = requestAnimationFrame(frame);
  }

  function grab() {
    if (!playing || falling) return;
    const h = holds[idx + 1];
    if (!h) return;
    const r = (h.size * 0.5 * big + 0.02);
    if (Math.abs(root._handX - h.x) <= r) {
      idx++;
      grip = Math.min(100, grip + (h.jug ? 60 : 22));
      tone(500 + idx * 25, { dur: 0.08, type: 'triangle', vol: 0.2 });
      const rect = cv.getBoundingClientRect();
      sparks(rect.left + h.x * W, rect.top + yOf(h.m), h.color, h.jug ? 40 : 14);
      best = Math.max(best, h.m);
      bestEl.textContent = `${best.toFixed(1)}m`;
      if (idx === holds.length - 1) topOut();
    } else {
      grip -= 15;
      sfx.bad();
      shake(cv);
      if (grip <= 0) fall('SLIPPED');
    }
  }

  async function fall(why) {
    if (falling) return;
    falling = { v: -200, dy: 0 };
    sfx.denied();
    tone(700, { dur: 0.9, type: 'sawtooth', slide: 80, vol: 0.15 });
    verdict.innerHTML = `<b>FALL!</b><small>${why} AT ${curM().toFixed(1)}m</small>`;
    verdict.classList.add('show');
    await wait(1800);
    if (!alive) return;
    verdict.classList.remove('show');
    falling = null;
    idx = -1;
    grip = 100;
    hand = target = 0.5;
    base = null;
  }

  async function topOut() {
    playing = false;
    verdict.innerHTML = '<b class="strike">TOPPED OUT!</b><small>18 METRES</small>';
    verdict.classList.add('show');
    sfx.good();
    await wait(1600);
    if (alive) api.win();
  }

  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!useTilt && playing) { dragging = true; moveTo(e); return; }
    grab();
  });
  // Without motion access, the hand follows a finger instead; release over a hold to grab.
  let dragging = false;
  const moveTo = (e) => { const r = cv.getBoundingClientRect(); target = Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / r.width)); };
  cv.addEventListener('pointermove', (e) => { if (dragging) moveTo(e); });
  cv.addEventListener('pointerup', () => { if (dragging) { dragging = false; grab(); } });

  go.addEventListener('click', async () => {
    unlockAudio();
    sfx.start();
    useTilt = await requestMotion();
    if (useTilt) {
      off = onTilt(({ gamma }) => {
        if (base === null) base = gamma;
        target = Math.min(0.97, Math.max(0.03, 0.5 + (gamma - base) / 44));
      });
      msg.textContent = 'Tilt to move your hand. Tap anywhere to grab.';
    } else {
      msg.textContent = 'No motion access. Drag your finger to move your hand and let go over the hold to grab it.';
    }
    go.remove();
    idx = -1;
    playing = true;
  });

  const ro = new ResizeObserver(resize);
  ro.observe(cv);
  resize();
  idx = -1;
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); off(); };
}
