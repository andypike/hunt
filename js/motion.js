// Device tilt. iOS needs an explicit permission request from inside a tap handler.
let granted = false;
const listeners = new Set();
let latest = { beta: 0, gamma: 0, alpha: 0 };

function onOrient(e) {
  latest = { beta: e.beta ?? 0, gamma: e.gamma ?? 0, alpha: e.alpha ?? 0 };
  for (const fn of listeners) fn(latest);
}

export async function requestMotion() {
  if (granted) return true;
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') return false;
    }
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    // Desktops expose the API but never send real readings: wait briefly for one before trusting it.
    const real = await new Promise((resolve) => {
      const probe = (e) => { if (e.gamma !== null) { removeEventListener('deviceorientation', probe); resolve(true); } };
      addEventListener('deviceorientation', probe);
      setTimeout(() => { removeEventListener('deviceorientation', probe); resolve(false); }, 700);
    });
    if (!real) return false;
    addEventListener('deviceorientation', onOrient);
    granted = true;
    return true;
  } catch {
    return false;
  }
}

export function onTilt(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const tilt = () => latest;
