// Synth sound effects generated live with Web Audio. No audio files needed.
let ctx = null;
let master = null;

export function unlockAudio() {
  try {
    // Play through the silent switch on iOS 17+.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch { /* ignore */ }
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume();
  // A silent blip fully unlocks iOS audio inside the gesture.
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  g.gain.value = 0;
  o.connect(g).connect(master);
  o.start();
  o.stop(ctx.currentTime + 0.01);
}

export function tone(freq, { dur = 0.15, type = 'square', vol = 0.18, when = 0, slide = null, attack = 0.005 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise({ dur = 0.3, vol = 0.2, when = 0, filter = 1200 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = filter;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  click: () => tone(880, { dur: 0.05, vol: 0.1 }),
  tick: () => tone(1500, { dur: 0.03, type: 'sine', vol: 0.25 }),
  good: () => { tone(660, { dur: 0.1 }); tone(990, { dur: 0.15, when: 0.08 }); },
  bad: () => { tone(220, { dur: 0.25, type: 'sawtooth', slide: 90, vol: 0.2 }); noise({ dur: 0.15, vol: 0.08 }); },
  whoosh: () => noise({ dur: 0.4, vol: 0.15, filter: 3000 }),
  coin: (i = 0) => { tone(1318 + i * 20, { dur: 0.06, vol: 0.12, type: 'square' }); tone(1760 + i * 20, { dur: 0.12, vol: 0.1, when: 0.05 }); },
  start: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, { dur: 0.12, when: i * 0.07, type: 'triangle', vol: 0.2 })),
  win: () => {
    [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, { dur: 0.18, when: i * 0.09, type: 'square', vol: 0.14 }));
    tone(130, { dur: 0.9, type: 'sawtooth', vol: 0.12, when: 0.3 });
    noise({ dur: 0.6, vol: 0.1, when: 0.6, filter: 6000 });
  },
  flip: () => { noise({ dur: 0.12, vol: 0.12, filter: 5000 }); tone(1200, { dur: 0.3, type: 'triangle', slide: 2400, vol: 0.12 }); },
  type: () => tone(2200 + Math.random() * 400, { dur: 0.015, vol: 0.04, type: 'square' }),
  denied: () => { tone(160, { dur: 0.35, type: 'square', vol: 0.18 }); tone(120, { dur: 0.45, type: 'square', vol: 0.18, when: 0.18 }); },
};
