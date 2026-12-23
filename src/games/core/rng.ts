/* rng.ts — deterministic PRNG. The only randomness cores may use.
   mulberry32: 32-bit state, fast, good enough distribution for games. */

export interface Rng {
  (): number; // [0, 1)
  int(maxExclusive: number): number;
}

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (maxExclusive: number) => Math.floor(f() * maxExclusive);
  const r = f as Rng;
  r.int = int;
  return r;
}

/* Stable pseudo-random derived from a string — used for commit salts
   where both clients must agree without communication. */
export function seedFromString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* async SHA-256 hex — Codebreaker commits. Only called from ui layers,
   never inside core step functions (it returns a Promise). */
export async function sha256Hex(s: string): Promise<string> {
  const buf = new TextEncoder().encode(s);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
