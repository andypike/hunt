// Deterministic bowling model, in real-world inches. Same throw = same result, so it can be mastered.
// Lane: x from -20.75 to +20.75 (centre 0), 720" from foul line to head pin.
// The ball always hooks left (a right-hander's hook); slower balls hook more.

export const LANE_W = 41.5;
export const LANE_L = 720;
export const BALL_R = 4.25;
export const PIN_R = 2.4;
export const SKID = 0.42; // fraction of the lane before the ball starts hooking
export const HOOK = 17; // lateral acceleration (in/s²) once hooking

const ROW = 10.39;
export const PINS = [
  [0, 0], [-6, ROW], [6, ROW], [-12, 2 * ROW], [0, 2 * ROW], [12, 2 * ROW],
  [-18, 3 * ROW], [-6, 3 * ROW], [6, 3 * ROW], [18, 3 * ROW],
];
// Pins directly behind-left / behind-right of each pin (by index), for chain reactions.
const BEHIND = { 0: [1, 2], 1: [3, 4], 2: [4, 5], 3: [6, 7], 4: [7, 8], 5: [8, 9] };
const STRAIGHT = { 0: 4, 1: 7, 2: 8 };

export const speedOf = (power) => 230 + 170 * power; // in/s (about 13–23 mph)

// pos: start x at the foul line. aimDeg: launch angle (+ = right). power: 0..1.
// Returns the path (for animation) and the outcome.
export function simulate(pos, aimDeg, power) {
  const v = speedOf(power);
  const a = (aimDeg * Math.PI) / 180;
  let x = pos;
  let y = 0;
  let vx = v * Math.sin(a);
  const vy = v * Math.cos(a);
  const dt = 1 / 120;
  const path = [];
  const edge = LANE_W / 2 - BALL_R;
  let gutter = false;
  while (y < LANE_L) {
    if (y > LANE_L * SKID) vx -= HOOK * dt;
    x += vx * dt;
    y += vy * dt;
    path.push([x, y]);
    if (Math.abs(x) > edge) { gutter = true; break; }
  }
  if (gutter) {
    // Roll on down the gutter.
    const gx = Math.sign(x) * (LANE_W / 2 + BALL_R * 0.6);
    while (y < LANE_L + 50) { y += vy * dt; path.push([gx, y]); }
    return { path, knocked: [], strike: false, gutter: true, entry: null, angle: 0, verdict: 'GUTTER BALL' };
  }

  const angle = (Math.atan2(Math.abs(vx), vy) * 180) / Math.PI;
  const d = x; // offset from head pin at entry
  const movingLeft = vx < 0;
  // Continue the ball through the deck (straight line at its entry angle).
  const ballX = (py) => x + (vx / vy) * py;
  for (let py = 0; py < 3 * ROW + 30; py += 2) path.push([ballX(py), LANE_L + py]);

  const result = (knocked, verdict) => ({ path, knocked: [...knocked].sort((p, q) => p - q), strike: knocked.size === 10, gutter: false, entry: d, angle, verdict });

  // Right pocket (between 1 and 3) entered from the right moving left, or the mirror ("Brooklyn").
  const pocketR = d >= 1 && d <= 5.5 && movingLeft;
  const pocketL = d <= -1 && d >= -5.5 && !movingLeft;
  if ((pocketR || pocketL) && angle >= 2) return result(new Set(PINS.map((_, i) => i)), pocketL ? 'BROOKLYN STRIKE' : 'POCKET!');

  // Otherwise: pins in the ball's path fall, and each knocked pin takes out pins behind it.
  const knocked = new Set();
  const queue = [];
  PINS.forEach(([px, py], i) => {
    const dx = px - ballX(py);
    if (Math.abs(dx) < BALL_R + PIN_R) { knocked.add(i); queue.push([i, dx]); }
  });
  while (queue.length) {
    const [i, dx] = queue.shift();
    const behind = BEHIND[i];
    if (!behind) continue;
    // Glancing hits deflect a pin diagonally back; a dead-on hit drives it straight back.
    const targets = Math.abs(dx) < 2 ? (STRAIGHT[i] !== undefined ? [STRAIGHT[i]] : []) : [dx < 0 ? behind[0] : behind[1]];
    for (const t of targets) if (!knocked.has(t)) { knocked.add(t); queue.push([t, PINS[t][0] - PINS[i][0]]); }
  }

  // Only a pocket hit is ever a strike: leave the corner pin furthest from the ball.
  if (knocked.size === 10) knocked.delete(d > 0 ? 6 : 9);

  let verdict;
  if (pocketR || pocketL) {
    // In the pocket but too straight: the corner pin stays up.
    knocked.delete(pocketR ? 9 : 6);
    verdict = 'TOO STRAIGHT · NEEDS MORE HOOK';
  } else if (Math.abs(d) < 1 && knocked.size) {
    knocked.delete(6);
    knocked.delete(9);
    verdict = 'TOO HIGH · SPLIT!';
  } else if (!knocked.size) {
    verdict = 'MISSED EVERYTHING';
  } else {
    verdict = (d > 0) === movingLeft ? 'LIGHT HIT' : 'WRONG SIDE';
    if (Math.abs(d) > 5.5 && Math.abs(d) < 10) verdict = d > 0 ? 'LIGHT · AIM A LITTLE LEFT' : 'LIGHT · AIM A LITTLE RIGHT';
  }
  return result(knocked, verdict);
}
