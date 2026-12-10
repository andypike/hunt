// Particle effects on a full-screen canvas, plus small animation helpers.
const canvas = document.getElementById('fx');
const ctx = canvas.getContext('2d');
let parts = [];
let running = false;

Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '50' });

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
addEventListener('resize', resize);

const COLORS = ['#ff2a6d', '#05d9e8', '#f9c80e', '#39ff88', '#b026ff', '#ffffff'];

function loop() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.life > 0);
  for (const p of parts) {
    p.vy += p.g;
    p.vx *= p.drag;
    p.vy *= p.drag;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.vr;
    p.life -= 1;
    ctx.globalAlpha = Math.min(1, p.life / 30);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.c;
    if (p.kind === 'coin') {
      ctx.scale(Math.cos(p.rot * 3), 1);
      ctx.beginPath();
      ctx.arc(0, 0, p.s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b8860b';
      ctx.fillRect(-p.s * 0.2, -p.s * 0.5, p.s * 0.4, p.s);
    } else if (p.kind === 'spark') {
      ctx.shadowColor = p.c;
      ctx.shadowBlur = 8;
      ctx.fillRect(-p.s, -1, p.s * 2, 2);
    } else {
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (parts.length) requestAnimationFrame(loop);
  else running = false;
}

function kick() {
  if (!running) {
    running = true;
    requestAnimationFrame(loop);
  }
}

export function confetti(n = 160) {
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    parts.push({
      x: side > 0 ? innerWidth + 10 : -10, y: innerHeight * (0.55 + Math.random() * 0.3),
      vx: -side * (6 + Math.random() * 9), vy: -(9 + Math.random() * 10),
      g: 0.28, drag: 0.985, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      s: 7 + Math.random() * 8, c: COLORS[i % COLORS.length], life: 140 + Math.random() * 60, kind: 'paper',
    });
  }
  kick();
}

export function coinBurst(x = innerWidth / 2, y = innerHeight / 2, n = 30) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 4 + Math.random() * 8;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5, g: 0.35, drag: 0.98, rot: Math.random() * 6, vr: 0.15,
      s: 7 + Math.random() * 4, c: '#f9c80e', life: 90 + Math.random() * 40, kind: 'coin' });
  }
  kick();
}

export function sparks(x, y, color = '#05d9e8', n = 24) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 2 + Math.random() * 7;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 0.05, drag: 0.93, rot: a, vr: 0,
      s: 4 + Math.random() * 6, c: color, life: 30 + Math.random() * 25, kind: 'spark' });
  }
  kick();
}

export function shake(el = document.body) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Animate a number from a to b, calling fn(value) each frame.
export function countUp(a, b, ms, fn, onStep) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    let lastStep = -1;
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = Math.round(a + (b - a) * e);
      fn(v);
      const step = Math.floor(k * 12);
      if (onStep && step !== lastStep) { lastStep = step; onStep(step); }
      if (k < 1) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
}

// Typewriter effect into el.
export async function typewrite(el, text, { speed = 28, onChar } = {}) {
  el.textContent = '';
  const span = document.createElement('span');
  const caret = document.createElement('i');
  caret.className = 'caret';
  el.append(span, caret);
  for (const ch of text) {
    span.textContent += ch;
    if (ch.trim() && onChar) onChar();
    await wait(ch === '\n' ? speed * 8 : /[,.—!?]/.test(ch) ? speed * 4 : speed);
  }
}

export function transition(update) {
  if (document.startViewTransition && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const vt = document.startViewTransition(update);
    vt.ready.catch(() => {});
    return vt.updateCallbackDone.catch(() => update());
  }
  update();
  return Promise.resolve();
}
