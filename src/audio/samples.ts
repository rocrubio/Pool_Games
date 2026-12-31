/** Every sound effect, computed as raw samples. No recordings are used. */

export const RATE = 44_100;

const noise = (): number => Math.random() * 2 - 1;

function make(seconds: number, f: (t: number, i: number) => number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  let peak = 1e-6;
  for (let i = 0; i < out.length; i++) {
    out[i] = f(i / RATE, i);
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  // A short fade at the end avoids a click.
  const fade = Math.min(200, out.length);
  for (let i = 0; i < out.length; i++) {
    out[i] = (out[i]! / peak) * Math.min(1, (out.length - i) / fade);
  }
  return out;
}

const ring = (t: number, hz: number, decay: number): number =>
  Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * decay);

/** One-pole low-pass filter with its own memory. */
function lowPass(hz: number): (x: number) => number {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  let y = 0;
  return (x) => (y += (x - y) * k);
}

/** Two hard balls: a few very short high tones. */
export const click = () =>
  make(
    0.07,
    (t) =>
      ring(t, 2350, 95) +
      0.6 * ring(t, 4120, 140) +
      0.35 * ring(t, 6700, 210) +
      0.5 * noise() * Math.exp(-t * 900),
  );

export const strike = () => {
  const low = lowPass(1800);
  return make(
    0.12,
    (t) => ring(t, 420, 60) + 0.7 * ring(t, 980, 110) + 1.6 * low(noise()) * Math.exp(-t * 260),
  );
};

export const miscue = () => {
  const low = lowPass(5200);
  return make(0.18, (t) => ring(t, 1500 - 2600 * t, 38) + 0.9 * low(noise()) * Math.exp(-t * 70));
};

export const cushion = () => {
  const low = lowPass(420);
  return make(
    0.2,
    (t) => ring(t, 92, 26) + 0.5 * ring(t, 150, 40) + 3 * low(noise()) * Math.exp(-t * 45),
  );
};

/** A drop into leather, then the ball settles against the others. */
export const pocket = () => {
  const low = lowPass(700);
  const knocks = [0, 0.11, 0.19, 0.25];
  return make(0.5, (t) => {
    let y = 0;
    const n = low(noise());
    knocks.forEach((at, i) => {
      if (t < at) return;
      const s = t - at;
      y += ((ring(s, 120 + 25 * i, 24) + 2.4 * n * Math.exp(-s * 40)) * 0.75) / (1 + i);
      if (i) y += (0.16 * ring(s, 2100 + 160 * i, 120)) / i;
    });
    return y;
  });
};

export const chalk = () => {
  const low = lowPass(3800);
  const deep = lowPass(900);
  return make(0.66, (t) => {
    const stroke = Math.max(0, Math.sin((t / 0.22) * Math.PI * 2 - 0.4)) ** 1.5;
    const n = noise();
    return (low(n) - deep(n)) * stroke * (0.7 + 0.3 * Math.sin(t * 900));
  });
};

export const tick = () =>
  make(0.03, (t) => ring(t, 1250, 190) + 0.3 * noise() * Math.exp(-t * 700));

/** Seamless rumble of a ball on cloth. */
export const roll = () => {
  const n = RATE * 2;
  const blend = RATE / 4;
  const low = lowPass(260);
  const raw = make((n + blend) / RATE, () => low(noise()));
  const out = raw.slice(0, n);
  for (let i = 0; i < blend; i++) {
    const k = i / blend;
    out[i] = raw[i]! * k + raw[n + i]! * (1 - k);
  }
  return out;
};

/** A small room clapping. */
export const applause = () => {
  const seconds = 3.4;
  const sum = new Float32Array(Math.ceil(seconds * RATE));
  for (let person = 0; person < 14; person++) {
    const gap = 0.19 + Math.random() * 0.12;
    const loud = 0.4 + Math.random() * 0.6;
    const stop = 1.6 + Math.random() * 1.6;
    const bright = 0.12 + Math.random() * 0.3;
    for (let at = Math.random() * 0.5; at < stop; at += gap * (0.92 + Math.random() * 0.16)) {
      const start = Math.floor(at * RATE);
      let y = 0;
      for (let i = 0; i < 1300 && start + i < sum.length; i++) {
        y += (noise() - y) * bright;
        sum[start + i]! += y * loud * Math.exp(-i / 230);
      }
    }
  }
  return make(seconds, (t, i) => sum[i]! * Math.min(1, t * 4) * Math.min(1, (seconds - t) / 1.2));
};
