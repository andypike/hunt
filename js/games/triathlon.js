// Level 7: Tri-Hard. Swim (rhythm taps), bike (tilt to dodge), run (stamina pacing). Beat the target time.
import { requestMotion, onTilt } from '../motion.js';
import { sfx, tone, unlockAudio } from '../audio.js';
import { shake, sparks, wait } from '../fx.js';

const LEGS = [
  { id: 'swim', name: 'SWIM', dist: 20, unit: 10, label: 'm' }, // shown as 200m
  { id: 'bike', name: 'BIKE', dist: 400, unit: 10, label: 'm' }, // shown as 4000m
  { id: 'run', name: 'RUN', dist: 100, unit: 10, label: 'm' }, // shown as 1000m
];
const BEAT = 450; // swim stroke rhythm (ms)
// Fixed obstacle course for the bike: [distance along the leg, x position 0..1]
const COURSE = [
  [40, 0.5], [70, 0.25], [95, 0.75], [120, 0.5], [140, 0.2], [150, 0.8], [180, 0.5], [200, 0.35], [210, 0.65],
  [240, 0.15], [255, 0.5], [270, 0.85], [300, 0.3], [310, 0.7], [335, 0.5], [350, 0.2], [360, 0.8], [380, 0.5],
];

const fmt = (s) => s.toFixed(1) + 's';

export default function mount(root, api) {
  let target = (api.config.target ?? 62) + (api.hintActive ? 6 : 0);
  api.setOnHint(() => { target += 6; targetEl.textContent = fmt(target); });

  root.innerHTML = `
    <div class="tr-hud">
      <div><small>TIME</small><b data-time>0.0s</b></div>
      <div class="tr-legs" data-legs>${LEGS.map((l) => `<span data-leg="${l.id}">${l.name}</span>`).join('')}</div>
      <div><small>TARGET</small><b data-target>${fmt(target)}</b></div>
    </div>
    <div class="meter tr-prog"><i data-prog></i></div>
    <div class="cl-wrap"><canvas class="cl-wall"></canvas><div class="bw-verdict" data-verdict></div></div>
    <div class="tr-controls" data-controls></div>`;
  const cv = root.querySelector('canvas');
  const ctx = cv.getContext('2d');
  const timeEl = root.querySelector('[data-time]');
  const targetEl = root.querySelector('[data-target]');
  const progEl = root.querySelector('[data-prog]');
  const verdict = root.querySelector('[data-verdict]');
  const controls = root.querySelector('[data-controls]');

  let W = 0, H = 0, alive = true, raf = 0, last = 0;
  let racing = false, legI = 0, dist = 0, v = 0, elapsed = 0, splits = [];
  let useTilt = false, base = null, tiltX = 0.5, bikeX = 0.5, crashT = 0, hits = 0;
  let lastSide = null, strokeT = 0, raceT0 = 0, armPhase = 0;
  let stamina = 100, bonk = 0, legT = 0;
  let off = () => {};

  function resize() {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const leg = () => LEGS[legI];

  function setControls() {
    const id = leg().id;
    if (id === 'swim') {
      controls.innerHTML = `<div class="tr-pads"><button type="button" data-side="L">LEFT</button><div class="tr-beat" data-beat></div><button type="button" data-side="R">RIGHT</button></div>`;
      controls.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); stroke(b.dataset.side, b); }));
    } else if (id === 'bike') {
      controls.innerHTML = `<p class="sub" style="text-align:center;margin:0">${useTilt ? 'Tilt to steer round the obstacles.' : 'Drag on the road to steer.'}</p>`;
    } else {
      controls.innerHTML = `<div class="tr-stam"><small>STAMINA</small><div class="meter"><i data-stam></i></div></div><button type="button" class="btn primary big tr-run" data-run>Tap to run</button>`;
      controls.querySelector('[data-run]').addEventListener('pointerdown', (e) => { e.preventDefault(); runTap(); });
    }
    root.querySelectorAll('[data-leg]').forEach((s, i) => { s.className = i < legI ? 'done' : i === legI ? 'now' : ''; });
  }

  // ---- Swim ----
  function stroke(side, btn) {
    if (!racing || leg().id !== 'swim') return;
    btn.classList.remove('hit'); void btn.offsetWidth; btn.classList.add('hit');
    if (side === lastSide) {
      v *= 0.4;
      tone(180, { dur: 0.15, type: 'sawtooth', vol: 0.12 });
      flash('SPLASH! ALTERNATE');
      return;
    }
    lastSide = side;
    const now = performance.now();
    // Thrashing (strokes far quicker than the beat) gives almost nothing.
    if (now - strokeT < BEAT * 0.6) { strokeT = now; v += 0.05; flash('TOO FAST · FOLLOW THE BEAT'); return; }
    strokeT = now;
    const phase = ((now - raceT0) % BEAT) / BEAT; // 0 = on the beat
    const off = Math.min(phase, 1 - phase) * 2; // 0 perfect .. 1 worst
    const q = Math.max(0, 1 - off * 1.25);
    v += 0.2 + 0.75 * q;
    armPhase += Math.PI;
    tone(q > 0.75 ? 880 : 520, { dur: 0.06, type: 'triangle', vol: 0.15 });
    if (q > 0.75) flash('PERFECT', 'good');
  }

  // ---- Run ----
  function runTap() {
    if (!racing || leg().id !== 'run') return;
    if (bonk > 0) { v = Math.min(v + 0.1, 1.5); return; }
    v = Math.min(9, v + 0.75);
    tone(300 + v * 30, { dur: 0.03, type: 'square', vol: 0.05 });
  }

  let flashT = 0;
  function flash(text, cls = '') {
    verdict.innerHTML = `<small class="${cls}">${text}</small>`;
    verdict.classList.add('show');
    flashT = performance.now();
  }

  function draw(now, dt) {
    ctx.clearRect(0, 0, W, H);
    const id = leg().id;
    if (id === 'swim') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#062b5a'); g.addColorStop(1, '#03122e');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // Lane ropes scroll past
      const scroll = (dist * 40) % 60;
      for (const y of [H * 0.25, H * 0.75]) {
        for (let x = -scroll; x < W + 60; x += 30) {
          ctx.fillStyle = Math.floor((x + scroll) / 30) % 2 ? '#ff2a6d' : '#f9c80e';
          ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
        }
      }
      ctx.strokeStyle = '#05d9e844'; ctx.lineWidth = 2;
      for (let k = 0; k < 6; k++) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 10) ctx.lineTo(x, H * (0.33 + k * 0.07) + Math.sin(x / 30 + now / 300 + k + dist) * 4);
        ctx.stroke();
      }
      // Swimmer
      const sx = W * 0.45, sy = H * 0.5;
      ctx.fillStyle = '#fff'; ctx.shadowColor = '#05d9e8'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.ellipse(sx, sy, 30, 9, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 34, sy - 2, 9, 0, 7); ctx.fillStyle = '#ff2a6d'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      const a = armPhase + now / 200 * Math.min(1, v);
      ctx.beginPath(); ctx.moveTo(sx + 14, sy); ctx.lineTo(sx + 14 + Math.cos(a) * 28, sy + Math.sin(a) * 22); ctx.stroke();
      ctx.shadowBlur = 0;
      // Beat ring in the controls
      const beatEl = controls.querySelector('[data-beat]');
      if (beatEl) {
        const ph = ((now - raceT0) % BEAT) / BEAT;
        beatEl.style.transform = `scale(${1.25 - ph * 0.55})`;
        beatEl.style.opacity = String(1 - ph * 0.45);
        if (racing && ph < dt * 1000 / BEAT) tone(1200, { dur: 0.02, type: 'sine', vol: 0.06 });
      }
    } else if (id === 'bike') {
      ctx.fillStyle = '#120626'; ctx.fillRect(0, 0, W, H);
      const rl = W * 0.08, rr = W * 0.92;
      ctx.fillStyle = '#26124a'; ctx.fillRect(rl, 0, rr - rl, H);
      ctx.strokeStyle = '#05d9e8'; ctx.lineWidth = 3; ctx.shadowColor = '#05d9e8'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(rl, 0); ctx.lineTo(rl, H); ctx.moveTo(rr, 0); ctx.lineTo(rr, H); ctx.stroke();
      ctx.shadowBlur = 0;
      const pxPerM = H / 40;
      const scroll = (dist * pxPerM) % 40;
      ctx.fillStyle = '#ffffff33';
      for (let y = -40 + scroll; y < H; y += 40) ctx.fillRect(W / 2 - 2, y, 4, 20);
      const by = H * 0.82;
      // Obstacles
      for (const [d, x] of COURSE) {
        const y = by - (d - dist) * pxPerM;
        if (y < -30 || y > H + 30) continue;
        const ox = rl + x * (rr - rl);
        ctx.fillStyle = '#ff7b00'; ctx.shadowColor = '#ff7b00'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.moveTo(ox, y - 16); ctx.lineTo(ox - 13, y + 10); ctx.lineTo(ox + 13, y + 10); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(ox - 7, y - 2, 14, 4);
        ctx.shadowBlur = 0;
      }
      // Bike
      const bx = rl + bikeX * (rr - rl);
      const wob = crashT > 0 ? Math.sin(now / 30) * 0.4 : 0;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(wob);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.shadowColor = '#ff2a6d'; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(0, 22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-12, -14); ctx.lineTo(12, -14); ctx.stroke();
      ctx.fillStyle = '#ff2a6d'; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill();
      ctx.restore(); ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = '#140733'; ctx.fillRect(0, 0, W, H);
      const ground = H * 0.72;
      ctx.fillStyle = '#7a1f4f'; ctx.fillRect(0, ground, W, H - ground);
      ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 2;
      for (const y of [ground + 14, ground + 36]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      const scroll = (dist * 30) % 80;
      ctx.fillStyle = '#ffffff22';
      for (let x = -scroll; x < W; x += 80) ctx.fillRect(x, ground - 60, 3, 60);
      // Runner
      const rx = W * 0.4, hip = ground - 34;
      const t = (now / 1000) * (2 + v * 1.4);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.shadowColor = bonk > 0 ? '#ff2a6d' : '#39ff88'; ctx.shadowBlur = 14;
      const leg1 = Math.sin(t * 3) * 0.8, leg2 = -leg1;
      ctx.beginPath();
      ctx.moveTo(rx, hip); ctx.lineTo(rx + Math.sin(leg1) * 30, hip + Math.cos(leg1) * 30);
      ctx.moveTo(rx, hip); ctx.lineTo(rx + Math.sin(leg2) * 30, hip + Math.cos(leg2) * 30);
      ctx.moveTo(rx, hip); ctx.lineTo(rx + 6, hip - 34);
      ctx.moveTo(rx + 5, hip - 26); ctx.lineTo(rx + 5 + Math.sin(leg2) * 20, hip - 10);
      ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(rx + 7, hip - 44, 9, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
      if (bonk > 0) { ctx.fillStyle = '#ff2a6d'; ctx.font = '900 16px Orbitron'; ctx.fillText('BONK!', rx - 25, hip - 64); }
      const st = controls.querySelector('[data-stam]');
      if (st) { st.style.width = `${stamina}%`; st.parentElement.classList.toggle('low', stamina < 25); }
    }
    // Finish line
    const left = leg().dist - dist;
    if (left < 6 && id !== 'bike') {
      ctx.fillStyle = '#ffffffcc';
      const fx = W * 0.45 + left * (id === 'swim' ? 40 : 30) + 40;
      for (let y = 0; y < H; y += 12) ctx.fillRect(fx + ((y / 12) % 2) * 6, y, 6, 6);
    }
  }

  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    if (racing) {
      elapsed += dt;
      legT += dt;
      const id = leg().id;
      if (id === 'swim') {
        v -= v * 1.6 * dt;
      } else if (id === 'bike') {
        bikeX += ((useTilt ? tiltX : dragX) - bikeX) * Math.min(1, dt * 10);
        crashT = Math.max(0, crashT - dt);
        const cruise = 20;
        v += ((crashT > 0 ? 4 : cruise) - v) * Math.min(1, dt * 2.5);
        for (let k = 0; k < COURSE.length; k++) {
          const o = COURSE[k];
          if (hitSet.has(k)) continue;
          if (Math.abs(o[0] - dist) < 1.2 && Math.abs(o[1] - bikeX) < 0.09) {
            hitSet.add(k); crashT = 2; hits++; v = 3;
            sfx.bad(); shake(cv); flash('CRASH!');
          }
        }
      } else {
        v -= v * 0.6 * dt;
        if (bonk > 0) {
          bonk -= dt; v = Math.min(v, 1.5);
          stamina = Math.min(100, stamina + 10 * dt);
        } else {
          // Above 5.5 m/s you burn stamina fast; below it you slowly recover.
          stamina = Math.min(100, stamina + (v > 5.5 ? -(v - 5.5) * 9 : (5.5 - v) * 3) * dt);
          if (stamina <= 0) { stamina = 0; bonk = 3.5; sfx.denied(); flash('BONK! TOO FAST'); }
        }
      }
      dist += v * dt;
      if (dist >= leg().dist) nextLeg();
    }
    if (flashT && now - flashT > 650) { verdict.classList.remove('show'); flashT = 0; }
    draw(now, dt);
    timeEl.textContent = fmt(elapsed);
    timeEl.classList.toggle('over', elapsed > target);
    progEl.style.width = `${Math.min(100, (dist / leg().dist) * 100)}%`;
    raf = requestAnimationFrame(frame);
  }

  const hitSet = new Set();
  async function nextLeg() {
    splits.push(legT);
    racing = false;
    sfx.good();
    const r = cv.getBoundingClientRect();
    sparks(r.left + r.width / 2, r.top + r.height / 2, '#39ff88', 40);
    if (legI === LEGS.length - 1) return finish();
    verdict.innerHTML = `<b>${leg().name} ${fmt(legT)}</b><small>TRANSITION…</small>`;
    verdict.classList.add('show');
    flashT = 0;
    await wait(1400);
    if (!alive) return;
    verdict.classList.remove('show');
    legI++; dist = 0; v = leg().id === 'bike' ? 14 : 0; legT = 0;
    setControls();
    raceT0 = performance.now();
    racing = true;
  }

  async function finish() {
    const won = elapsed <= target;
    verdict.innerHTML = `<b class="${won ? 'strike' : ''}">${fmt(elapsed)}</b><small>${won ? 'TARGET BEATEN!' : `${fmt(elapsed - target)} TOO SLOW`}</small>`;
    verdict.classList.add('show');
    controls.innerHTML = `<div class="card tr-splits">${LEGS.map((l, i) => `<div><small>${l.name}</small><b>${fmt(splits[i])}</b></div>`).join('')}<div><small>CRASHES</small><b>${hits}</b></div></div>
      ${won ? '' : '<button class="btn primary big" type="button" data-again>Race again</button>'}`;
    if (won) {
      sfx.good();
      await wait(1800);
      if (alive) api.win();
      return;
    }
    sfx.denied();
    controls.querySelector('[data-again]').addEventListener('click', () => { verdict.classList.remove('show'); start(); });
  }

  // Bike steering without motion: drag on the canvas.
  let dragX = 0.5;
  const drag = (e) => { const r = cv.getBoundingClientRect(); dragX = Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / r.width)); };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); drag(e); });
  cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') drag(e); });

  function start() {
    legI = 0; dist = 0; v = 0; elapsed = 0; splits = []; hits = 0; legT = 0;
    stamina = 100; bonk = 0; lastSide = null; crashT = 0; bikeX = 0.5; dragX = 0.5; base = null;
    hitSet.clear();
    setControls();
    let n = 3;
    verdict.innerHTML = '<b>3</b>';
    verdict.classList.add('show');
    const count = setInterval(() => {
      n--;
      if (!alive) return clearInterval(count);
      if (n > 0) { verdict.innerHTML = `<b>${n}</b>`; tone(440, { dur: 0.15, type: 'square', vol: 0.15 }); }
      else {
        clearInterval(count);
        verdict.innerHTML = '<b class="strike">GO!</b>';
        tone(880, { dur: 0.3, type: 'square', vol: 0.18 });
        flashT = performance.now();
        raceT0 = performance.now();
        racing = true;
      }
    }, 800);
    tone(440, { dur: 0.15, type: 'square', vol: 0.15 });
  }

  controls.innerHTML = `<p class="sub" style="text-align:center;margin:0">Swim → Bike → Run. Beat ${fmt(target)}.</p><button class="btn primary big pulse" type="button" data-go>Start race</button>`;
  controls.querySelector('[data-go]').addEventListener('click', async () => {
    unlockAudio();
    useTilt = await requestMotion();
    if (useTilt) {
      off = onTilt(({ gamma }) => {
        if (base === null) base = gamma;
        tiltX = Math.min(0.95, Math.max(0.05, 0.5 + (gamma - base) / 40));
      });
    }
    start();
  });

  const ro = new ResizeObserver(resize);
  ro.observe(cv);
  resize();
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); off(); };
}
