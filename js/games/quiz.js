// Level 6: Rewind '99. Multiple-choice quiz with timed questions, Dad's humming clips and emoji riddles.
import { sfx, tone, unlockAudio } from '../audio.js';
import { shake, sparks, wait } from '../fx.js';

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const LABEL = { hum: '🎤 NAME THAT TUNE', emoji: '🤔 EMOJI RIDDLE', film: '🎬 ACTION FILMS', gk: '🧠 GENERAL KNOWLEDGE' };

export default function mount(root, api) {
  const { of = 10, pass = 8, hums = 3, seconds = 20, humSeconds = 30, questions = [] } = api.config;
  const maxWrong = of - pass;
  let fifty = api.hintActive;
  let alive = true;
  let audio = null;
  let raf = 0;

  api.setOnHint(() => {
    fifty = true;
    // Apply to the question on screen right now as well.
    root.querySelectorAll('.qz-opt[data-wrong]').forEach((b, i) => { if (i < 2) b.classList.add('gone'); });
  });

  function intro() {
    root.innerHTML = `
      <div class="card qz-start">
        <h3>REWIND ’99</h3>
        <p>${of} questions · ${pass} to pass · ${maxWrong + 1} wrong and you’re out.</p>
        <p class="sub">Humming questions have a play button. Tap it as many times as you like.</p>
      </div>
      <button class="btn primary big pulse" type="button" data-begin>Begin quiz</button>`;
    root.querySelector('[data-begin]').addEventListener('click', () => { unlockAudio(); sfx.start(); run(); });
  }

  function pick() {
    const humQs = shuffle(questions.filter((q) => q.type === 'hum')).slice(0, hums);
    const rest = shuffle(questions.filter((q) => q.type !== 'hum')).slice(0, of - humQs.length);
    return shuffle([...humQs, ...rest]);
  }

  async function run() {
    const set = pick();
    // Decrypt this attempt's humming clips before the first question, so Play works instantly.
    root.innerHTML = '<div class="status">LOADING DAD’S GREATEST HITS…</div>';
    const urls = new Map();
    await Promise.all(set.filter((q) => q.type === 'hum').map((q) =>
      api.media(q.audio, 'audio/mp4').then((u) => urls.set(q, u)).catch(() => {})));
    set.urls = urls;
    if (!alive) return;
    const results = [];
    for (let i = 0; i < set.length && alive; i++) {
      const ok = await ask(set[i], i, results, set.urls);
      if (!alive) return;
      results.push(ok);
      const wrong = results.filter((r) => !r).length;
      if (wrong > maxWrong) return end(results, false);
    }
    if (alive) end(results, true);
  }

  function dots(results, i) {
    return Array.from({ length: of }, (_, k) =>
      `<i class="${k < results.length ? (results[k] ? 'ok' : 'no') : k === i ? 'now' : ''}"></i>`).join('');
  }

  function ask(q, i, results, urls) {
    return new Promise((resolve) => {
      const opts = shuffle(q.a.map((text, k) => ({ text, right: k === 0 })));
      const limit = q.type === 'hum' ? humSeconds : seconds;
      const right = results.filter(Boolean).length;
      const wrong = results.length - right;
      // Fold the hint away so it never pushes the answers off-screen mid-question.
      document.querySelector('.hint-card[open]')?.removeAttribute('open');
      root.innerHTML = `
        <div class="qz-top"><div class="qz-dots">${dots(results, i)}</div><div class="qz-score"><b class="g">✓${right}</b> <b class="r">✗${wrong}</b></div></div>
        <div class="qz-timer"><i></i></div>
        <div class="card qz-card">
          <span class="tag">${LABEL[q.type] ?? 'QUESTION'} · ${i + 1}/${of}</span>
          ${q.type === 'emoji' ? `<div class="qz-emoji">${q.emoji}</div>` : ''}
          ${q.type === 'hum' ? `<button class="btn cyan qz-play" type="button" data-play><span class="eq"><i></i><i></i><i></i><i></i></span> Play Dad’s humming</button>` : ''}
          <p class="qz-q">${q.q}</p>
        </div>
        <div class="qz-opts">
          ${opts.map((o, k) => `<button class="qz-opt" type="button" data-k="${k}" ${o.right ? '' : 'data-wrong'}>${o.text}</button>`).join('')}
        </div>`;
      const bar = root.querySelector('.qz-timer i');
      const optEls = [...root.querySelectorAll('.qz-opt')];
      if (fifty) shuffle(optEls.filter((b) => 'wrong' in b.dataset)).slice(0, 2).forEach((b) => b.classList.add('gone'));

      // The humming clip. The timer only starts once it has played (or failed to load).
      let started = q.type !== 'hum';
      const playBtn = root.querySelector('[data-play]');
      if (playBtn) {
        audio?.pause();
        audio = new Audio(urls.get(q) || '');
        audio.preload = 'auto';
        const startTimer = () => { if (!started) { started = true; t0 = performance.now(); } };
        audio.addEventListener('ended', () => { playBtn.classList.remove('playing'); startTimer(); });
        audio.addEventListener('error', () => {
          playBtn.innerHTML = '🎙️ Clip not recorded yet';
          playBtn.disabled = true;
          startTimer();
        });
        playBtn.addEventListener('click', () => {
          audio.currentTime = 0;
          audio.play().then(() => playBtn.classList.add('playing')).catch(() => startTimer());
        });
      }

      let t0 = performance.now();
      let done = false;
      let lastSec = limit;
      const tick = (now) => {
        if (done || !alive) return;
        if (!started) { t0 = now; bar.style.transform = 'scaleX(1)'; raf = requestAnimationFrame(tick); return; }
        const left = limit - (now - t0) / 1000;
        bar.style.transform = `scaleX(${Math.max(0, left / limit)})`;
        bar.classList.toggle('low', left < 5);
        const sec = Math.ceil(left);
        if (sec < lastSec && sec <= 5 && sec > 0) tone(880, { dur: 0.05, vol: 0.12 });
        lastSec = sec;
        if (left <= 0) return finish(null);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);

      async function finish(btn) {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf);
        audio?.pause();
        const ok = !!btn && !('wrong' in btn.dataset);
        optEls.forEach((b) => { b.disabled = true; if (!('wrong' in b.dataset)) b.classList.add('right'); });
        if (btn && !ok) btn.classList.add('wrong');
        if (ok) {
          sfx.good();
          const r = btn.getBoundingClientRect();
          sparks(r.left + r.width / 2, r.top + r.height / 2, '#39ff88', 30);
        } else {
          sfx.bad();
          shake(root.querySelector('.qz-card'));
          if (!btn) root.querySelector('.qz-q').insertAdjacentHTML('afterend', '<p class="status bad">TIME’S UP</p>');
        }
        await wait(ok ? 1100 : 1900);
        resolve(ok);
      }

      root.querySelector('.qz-opts').addEventListener('click', (e) => {
        const b = e.target.closest('.qz-opt');
        if (b && !b.disabled) finish(b);
      });
    });
  }

  function end(results, passed) {
    const right = results.filter(Boolean).length;
    if (passed) {
      root.innerHTML = `<div class="card qz-start"><h3>RESULT</h3><p class="qz-big g">${right}/${of}</p><p class="status good">QUIZ CHAMPION</p></div>`;
      sfx.good();
      setTimeout(() => alive && api.win(), 1200);
      return;
    }
    root.innerHTML = `
      <div class="card qz-start">
        <h3>${results.length < of ? 'KNOCKED OUT' : 'RESULT'}</h3>
        <p class="qz-big r">${right}/${results.length}</p>
        <p>${maxWrong + 1} wrong answers. You need ${pass} out of ${of}. New questions next time, but some may come back…</p>
      </div>
      <button class="btn primary big" type="button" data-again>Try again</button>`;
    sfx.denied();
    root.querySelector('[data-again]').addEventListener('click', () => { sfx.start(); run(); });
  }

  intro();
  return () => { alive = false; cancelAnimationFrame(raf); audio?.pause(); };
}
