import CONTENT from './content.enc.js';
import { unseal, levelId, pinHash, unsealBytes, mediaKey } from './crypto.js';
import { state, save, log, hintCost, money, resetAll, verifyCode, hintsUsed } from './state.js';
import { unlockAudio, sfx } from './audio.js';
import { confetti, coinBurst, countUp, typewrite, transition, wait, shake } from './fx.js';

const GAMES = {
  start: () => import('./games/start.js'),
  timer: () => import('./games/timer.js'),
  simon: () => import('./games/simon.js'),
  codebreaker: () => import('./games/codebreaker.js'),
  quiz: () => import('./games/quiz.js'),
  bowling: () => import('./games/bowling.js'),
  climb: () => import('./games/climb.js'),
  triathlon: () => import('./games/triathlon.js'),
  vault: () => import('./games/vault.js'),
};

const $ = (sel, root = document) => root.querySelector(sel);
const stage = $('#stage');
const hud = $('.hud');
const LAST = CONTENT.count - 1;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let current = null; // { n, L }

// Dad's videos and hums are sealed with this level's token: fetch, decrypt, hand back a blob URL.
const mediaCache = new Map();
function loadMedia(path, type) {
  if (!mediaCache.has(path)) {
    mediaCache.set(path, fetch(path)
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((buf) => URL.createObjectURL(new Blob([unsealBytes(new Uint8Array(buf), mediaKey(token, path))], { type }))));
  }
  return mediaCache.get(path);
}

// A video card that shows a loading state while the clip decrypts.
const videoHtml = (path) => path ? `<div class="video-box" data-video="${esc(path)}"><span class="video-loading">LOADING MESSAGE FROM DAD…</span></div>` : '';
function mountVideos(scope) {
  for (const box of scope.querySelectorAll('[data-video]')) {
    loadMedia(box.dataset.video, 'video/mp4').then((url) => {
      box.innerHTML = `<video class="video" src="${url}" playsinline controls preload="auto"></video>`;
    }).catch(() => box.remove());
  }
}
let cleanupGame = null;

// ---------- HUD ----------
function renderHud({ here = null, newFrag = null } = {}) {
  hud.hidden = false;
  document.body.classList.remove('no-hud');
  $('.pips', hud).innerHTML = Array.from({ length: CONTENT.count }, (_, i) =>
    `<li class="${state.done[i] ? 'done' : ''} ${i === here && !state.done[i] ? 'here' : ''}"></li>`).join('');
  $('.frags', hud).innerHTML = Array.from({ length: 7 }, (_, i) => {
    const f = state.fragments[i + 1];
    return `<span class="${f ? 'got' : ''} ${newFrag === i + 1 ? 'new' : ''}">${f ?? ''}</span>`;
  }).join('');
  setBalance(state.balance);
}

function setBalance(p, bump = false) {
  const el = $('.balance', hud);
  $('.amount', el).textContent = money(p);
  if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}

function hideHud() {
  hud.hidden = true;
  document.body.classList.add('no-hud');
}

async function show(html, { hudOn = true } = {}) {
  if (cleanupGame) { cleanupGame(); cleanupGame = null; }
  await transition(() => {
    stage.innerHTML = `<section class="screen">${html}</section>`;
    if (!hudOn) hideHud();
    scrollTo(0, 0);
  });
  return $('.screen', stage);
}

// ---------- Boot ----------
const token = new URLSearchParams(location.search).get('k');
setupParent();

if (!token) home();
else {
  const n = CONTENT.ids[levelId(token)];
  const L = n === undefined ? null : unseal(CONTENT.blobs[n], token);
  if (!L) invalid();
  else {
    current = { n, L };
    if (!state.started) { state.started = new Date().toISOString(); save(); }
    log('visit', { n });
    if (n > 0 && !state.done[n - 1]) locked(n);
    else if (state.done[n]) n === LAST ? finale(L) : riddle(L, { revisit: true });
    else intro(L);
  }
}

// ---------- Screens ----------
async function home() {
  const started = Object.keys(state.done).length > 0;
  const s = await show(`
    <div class="screen center">
      <div class="logo-xl glitch" data-text="LEVEL">LEVEL<b>18</b></div>
      <p class="sub">${started ? `Progress saved: ${Object.keys(state.done).length} of ${CONTENT.count} levels, ${money(state.balance)} banked.` : 'A birthday game for one player.'}</p>
      <div class="card"><p>${started ? 'Find the next QR code and scan it with your camera to carry on.' : 'Scan the QR code in your birthday card to begin.'}</p></div>
    </div>`, { hudOn: started });
  if (started) renderHud();
  void s;
}

async function invalid() {
  hideHud();
  await show(`
    <div class="screen center">
      <div class="big-ico">⚠️</div>
      <h1 class="title sm glitch" data-text="CORRUPT DATA">CORRUPT DATA</h1>
      <p class="sub">That code doesn’t unlock anything. Scan a real one.</p>
    </div>`, { hudOn: false });
}

async function locked(n) {
  renderHud({ here: n });
  await show(`
    <div class="screen center">
      <div class="big-ico">🔒</div>
      <span class="tag">ACCESS DENIED</span>
      <h1 class="title glitch" data-text="NICE TRY">NICE TRY</h1>
      <p class="sub">You haven’t beaten the level before this one. No skipping.<br>Put that code back exactly where you found it.</p>
    </div>`);
}

async function intro(L) {
  renderHud({ here: L.n });
  const s = await show(`
    <span class="tag">LEVEL ${L.n} · ${esc(L.tag)}</span>
    <h1 class="title glitch" data-text="${esc(L.title)}">${esc(L.title)}</h1>
    ${videoHtml(L.video)}
    <div class="card neon briefing">
      <h3>MISSION BRIEFING</h3>
      ${L.briefing.map((p, i) => `<p style="animation-delay:${0.3 + i * 0.35}s">${esc(p)}</p>`).join('')}
    </div>
    ${L.rules?.length ? `<div class="card"><h3>RULES</h3><ul>${L.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
    <div class="spacer"></div>
    <button class="btn primary big pulse" type="button" data-go>${L.n === 0 ? 'Press Start' : 'Start level'}</button>`);
  mountVideos(s);
  $('[data-go]', s).addEventListener('click', () => {
    unlockAudio();
    sfx.start();
    $('video', s)?.pause();
    play(L);
  });
}

async function play(L) {
  const key = `${L.n}c`;
  const s = await show(`
    <div class="game">
      <div class="game-head"><h2 class="title sm">${esc(L.title)}</h2><span class="tag">LVL ${L.n}</span></div>
      <div class="hint-slot"></div>
      <div class="game-root game"></div>
      <button class="hint-btn" type="button" data-hint></button>
    </div>`);
  const root = $('.game-root', s);
  const hintSlot = $('.hint-slot', s);
  const hintBtn = $('[data-hint]', s);
  let onHint = () => {};

  // Collapsible so a long hint never pushes the game off-screen.
  const showHintCard = (open = true) => {
    hintSlot.innerHTML = `<details class="card hint-card" ${open ? 'open' : ''}><summary><h3>💡 HINT <small>(tap to ${open ? 'hide' : 'show'})</small></h3></summary><p>${esc(L.challengeHint)}</p></details>`;
    const det = hintSlot.firstElementChild;
    det.addEventListener('toggle', () => { det.querySelector('small').textContent = `(tap to ${det.open ? 'hide' : 'show'})`; });
    hintBtn.hidden = true;
  };
  if (state.hints[key]) showHintCard(false);
  else updateHintBtn(hintBtn);

  hintBtn.addEventListener('click', () => buyHint(key, () => { showHintCard(); onHint(); }));

  const loader = GAMES[L.game];
  if (!loader) {
    root.innerHTML = `<div class="card stub"><h3>UNDER CONSTRUCTION</h3><p>This level’s game (${esc(L.game)}) isn’t built yet.</p></div>
      <button class="btn gold" type="button" data-sim>Simulate win (testing)</button>`;
    $('[data-sim]', root).addEventListener('click', () => win(L));
    return;
  }
  const mod = await loader();
  cleanupGame = mod.default(root, {
    level: L,
    config: L.gameConfig || {},
    hintActive: !!state.hints[key],
    media: loadMedia,
    fragments: Object.keys(state.fragments).sort((a, b) => a - b).map((k) => state.fragments[k]),
    setOnHint: (fn) => { onHint = fn; },
    win: () => win(L),
  });
}

function updateHintBtn(btn) {
  const c = hintCost();
  btn.innerHTML = `💡 Buy a hint · <b>${c ? '−' + money(c) : 'free'}</b>`;
}

function buyHint(key, onBought) {
  if (state.hints[key]) return onBought();
  const dlg = $('#hint-dialog');
  const c = hintCost();
  $('.hint-body', dlg).innerHTML = c
    ? `It will cost <b style="color:var(--yellow)">${money(c)}</b>, which is 10% of your ${money(state.balance)} balance. The hint very nearly gives it away.`
    : 'Your balance is £0, so this one’s free.';
  dlg.returnValue = '';
  dlg.addEventListener('close', function handler() {
    dlg.removeEventListener('close', handler);
    if (dlg.returnValue !== 'buy') return;
    unlockAudio();
    state.balance -= c;
    state.hints[key] = { cost: c, t: new Date().toISOString() };
    log('hint', { key, cost: c });
    save();
    setBalance(state.balance, true);
    sfx.denied();
    onBought();
  });
  dlg.showModal();
}

function completeLevel(L) {
  if (state.done[L.n]) return 0;
  state.done[L.n] = true;
  state.balance += L.award;
  if (L.fragment) state.fragments[L.n] = L.fragment;
  if (L.n === LAST) state.finished = new Date().toISOString();
  log('clear', { n: L.n, award: L.award, balance: state.balance });
  save();
  return L.award;
}

async function win(L) {
  const before = state.balance;
  const award = completeLevel(L);
  sfx.win();
  document.body.classList.add('intense');
  const s = await show(`
    <div class="screen center">
      <span class="tag">LEVEL ${L.n} COMPLETE</span>
      <h1 class="clear-title">${L.n === LAST ? 'VAULT<br>CRACKED' : 'LEVEL<br>CLEAR'}</h1>
      <div class="award">+${money(award)}</div>
      <div class="bank">BANKED<b data-bank>${money(before)}</b></div>
      ${L.fragment ? `<div class="frag-card"><div class="inner"><div class="face front">?</div><div class="face back">${esc(L.fragment)}</div></div></div>
      <p class="sub" data-fragnote style="opacity:0">Key letter unlocked. Keep it safe.</p>` : ''}
      <div class="spacer"></div>
      <button class="btn primary big" type="button" data-next style="opacity:0;pointer-events:none">${L.n === LAST ? 'Collect jackpot' : 'Next clue ›'}</button>
    </div>`);
  renderHud({ here: L.n });
  setBalance(before);
  confetti();
  await wait(900);
  coinBurst(innerWidth / 2, innerHeight * 0.42, 40);
  const bank = $('[data-bank]', s);
  // Roll through whole pounds so it doesn't flash odd pence mid-count.
  await countUp(before, state.balance, 1400, (v) => { const p = v === state.balance ? v : Math.round(v / 100) * 100; bank.textContent = money(p); setBalance(p); }, (i) => sfx.coin(i));
  setBalance(state.balance, true);
  if (L.fragment) {
    await wait(500);
    $('.frag-card', s).classList.add('flip');
    sfx.flip();
    await wait(700);
    $('[data-fragnote]', s).style.cssText = 'opacity:1;transition:opacity .5s';
    renderHud({ here: L.n, newFrag: L.n });
  }
  document.body.classList.remove('intense');
  const next = $('[data-next]', s);
  next.style.cssText = 'opacity:1;transition:opacity .5s';
  next.classList.add('pulse');
  next.addEventListener('click', () => {
    sfx.whoosh();
    L.n === LAST ? finale(L) : riddle(L);
  });
}

async function riddle(L, { revisit = false } = {}) {
  renderHud({ here: L.n + 1 });
  const key = `${L.n}l`;
  const s = await show(`
    <span class="tag">${revisit ? `LEVEL ${L.n} ALREADY CLEARED` : 'WHERE NEXT?'}</span>
    <h1 class="title sm">Find level ${L.n + 1}</h1>
    <div class="card neon"><h3>RIDDLE</h3><p class="riddle" aria-live="polite"></p></div>
    <div class="hint-slot"></div>
    <button class="hint-btn" type="button" data-hint></button>
    <div class="spacer"></div>
    <div class="card scan-note"><span class="qr-ico" aria-hidden="true"></span><span>Solve the riddle, find the QR code, and scan it with your iPhone camera.</span></div>`);
  const hintSlot = $('.hint-slot', s);
  const hintBtn = $('[data-hint]', s);
  const showHintCard = () => {
    hintSlot.innerHTML = `<div class="card hint-card"><h3>LOCATION HINT</h3><p>${esc(L.locationHint)}</p></div>`;
    hintBtn.hidden = true;
  };
  if (state.hints[key]) showHintCard();
  else updateHintBtn(hintBtn);
  hintBtn.addEventListener('click', () => buyHint(key, showHintCard));
  const r = $('.riddle', s);
  if (revisit) r.textContent = L.riddle;
  else await typewrite(r, L.riddle, { onChar: sfx.type });
}

async function finale(L) {
  renderHud();
  const s = await show(`
    <div class="screen center">
      <span class="tag">GAME COMPLETE</span>
      <h1 class="title glitch" data-text="HAPPY 18TH">HAPPY 18TH</h1>
      <p class="sub">CHARLIE</p>
      ${videoHtml(L.finaleVideo)}
      <div class="card neon">
        <h3>TOTAL WINNINGS</h3>
        <div class="award" style="animation-delay:0s">${money(state.balance)}</div>
        <p class="sub">${hintsUsed()} hint${hintsUsed() === 1 ? '' : 's'} bought · Verification code <b style="color:var(--cyan)">${verifyCode()}</b></p>
      </div>
      <p class="sub">Screenshot this and show it to Dad to collect.</p>
    </div>`);
  mountVideos(s);
  confetti(220);
}

// ---------- Parent override ----------
function setupParent() {
  const logo = $('.logo');
  let timer = null;
  logo.addEventListener('pointerdown', () => { timer = setTimeout(openParent, 2000); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) logo.addEventListener(ev, () => clearTimeout(timer));
  logo.addEventListener('contextmenu', (e) => e.preventDefault());
}

function openParent() {
  const dlg = $('#parent-dialog');
  const body = $('.parent-body', dlg);
  body.innerHTML = `<form class="pin-form"><input type="password" inputmode="numeric" autocomplete="off" aria-label="PIN" maxlength="8"></form>
    <div class="row"><button class="btn ghost" type="button" data-close>Close</button></div>`;
  $('[data-close]', body).onclick = () => dlg.close();
  const input = $('input', body);
  $('.pin-form', body).addEventListener('submit', (e) => {
    e.preventDefault();
    if (pinHash(input.value) === CONTENT.pin) parentPanel(body, dlg);
    else { shake(dlg); input.value = ''; }
  });
  dlg.showModal();
  input.focus();
}

function parentPanel(body, dlg) {
  const L = current?.L;
  const all = L?.all;
  body.innerHTML = `
    <p>Balance <b style="color:var(--yellow)">${money(state.balance)}</b> · Levels done: ${Object.keys(state.done).sort().join(', ') || 'none'} · Hints: ${hintsUsed()} · Code <b>${verifyCode()}</b></p>
    <div class="stack">
      ${L && !state.done[L.n] ? `<button class="btn gold" data-act="complete">Complete level ${L.n} now</button>` : ''}
      ${all ? `<div class="row"><select data-upto>${all.map((_, i) => `<option value="${i}" ${i === L.n ? 'selected' : ''}>Unlock up to level ${i}</option>`).join('')}</select>
        <button class="btn cyan" data-act="upto">Apply</button></div>` : ''}
      <div class="row">
        <button class="btn ghost" data-adj="-500">−£5</button><button class="btn ghost" data-adj="-100">−£1</button>
        <button class="btn ghost" data-adj="100">+£1</button><button class="btn ghost" data-adj="500">+£5</button>
      </div>
      <button class="btn ghost" data-act="log">Show log</button>
      <button class="btn" data-act="reset">Reset everything</button>
      <button class="btn ghost" data-act="close">Close</button>
    </div>
    <pre hidden></pre>`;
  const refresh = () => { renderHud({ here: L?.n }); parentPanel(body, dlg); };
  body.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.adj) { state.balance = Math.max(0, state.balance + Number(b.dataset.adj)); log('parent-adjust', { by: Number(b.dataset.adj) }); refresh(); return; }
    switch (b.dataset.act) {
      case 'complete': dlg.close(); log('parent-complete', { n: L.n }); win(L); break;
      case 'upto': {
        const upto = Number($('[data-upto]', body).value);
        // Mark every level before `upto` as done, crediting awards and letters not already given.
        for (let i = 0; i < upto; i++) {
          if (state.done[i]) continue;
          state.done[i] = true;
          state.balance += all[i].award;
          if (all[i].fragment) state.fragments[i] = all[i].fragment;
        }
        log('parent-unlock', { upto });
        dlg.close();
        location.reload();
        break;
      }
      case 'log': { const pre = $('pre', body); pre.hidden = false; pre.textContent = JSON.stringify(state, null, 1); break; }
      case 'reset':
        if (b.dataset.armed) { resetAll(); dlg.close(); location.reload(); }
        else { b.dataset.armed = '1'; b.textContent = 'Tap again to wipe ALL progress'; }
        break;
      case 'close': dlg.close(); break;
    }
  };
}
