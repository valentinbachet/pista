/* Padel en Sevilla — son (Web Audio), entièrement synthétisé au premier toucher : aucun fichier à charger.
   1) Synthèse : fonctions pures qui fabriquent les échantillons (testables sous node : node tests/sons.js).
   2) Lecture dans le navigateur : déverrouillage iPhone, bus (effets / foule / musique), foule, annonces en espagnol.
   Ambiance choisie par Valentin : réaliste, murmure + applaudissements, annonces aux moments clés, jingle de victoire. */
(() => {
'use strict';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- 1. Synthèse ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function bq(type, f, Q, sr) {   // filtre biquad (RBJ) ; 'bp' : gain 0 dB au centre
  const w = TAU * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Q);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = -2 * c / a0, a2 = (1 - al) / a0; b0 /= a0; b1 /= a0; b2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
function bpv(Q, sr) {            // passe-bande dont on peut déplacer le centre sans remettre l'état à zéro
  let b0 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const f = x => { const y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  f.set = fc => { const w = TAU * Math.min(fc, sr * 0.45) / sr, al = Math.sin(w) / (2 * Q), a0 = 1 + al; b0 = al / a0; a1 = -2 * Math.cos(w) / a0; a2 = (1 - al) / a0; };
  return f;
}
function pink(r) {              // bruit rose (filtre de Kellet, version courte)
  let b0 = 0, b1 = 0, b2 = 0;
  return () => { const w = r() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    return (b0 + b1 + b2 + w * 0.1848) * 0.2; };
}
const buf = (sr, d) => new Float32Array(Math.ceil(sr * d));
// modes amortis : [fréquence, amplitude, amortissement (s)] démarrant à t0
function modes(out, sr, list, t0 = 0) {
  const i0 = Math.round(t0 * sr);
  for (const [f, a, tau] of list) {
    const n = Math.min(out.length - i0, Math.ceil(tau * 7 * sr)), w = TAU * f / sr, k = Math.exp(-1 / (tau * sr));
    let e = a;
    for (let i = 0; i < n; i++) { out[i0 + i] += e * Math.sin(w * i); e *= k; }
  }
}
// bouffée de bruit filtré : attaque linéaire atk, décroissance exponentielle tau
function noise(out, sr, r, o) {
  const i0 = Math.round((o.t0 || 0) * sr), n = Math.min(out.length - i0, Math.ceil((o.dur || 0.05) * sr));
  const f = o.filt ? bq(o.filt[0], o.filt[1], o.filt[2], sr) : x => x, atk = Math.max(1, (o.atk || 0) * sr), k = Math.exp(-1 / ((o.tau || 0.01) * sr));
  let e = o.amp || 1;
  for (let i = 0; i < n; i++) { const a = i < atk ? i / atk : 1; out[i0 + i] += f(r() * 2 - 1) * e * a; if (i >= atk) e *= k; }
  for (let i = 0; i < 64; i++) out[i0 + n - 1 - i] *= i / 64;   // pas de clic à la coupure
}
// premières réflexions de la cage (vitres) : copies retardées et adoucies
function room(out, sr, amt, taps = [0.011, 0.019, 0.029, 0.041, 0.057, 0.073]) {
  const src = out.slice();
  taps.forEach((d, k) => {
    const o = Math.round(d * sr), g = amt * Math.pow(0.72, k); let lp = 0;
    for (let i = 0; i + o < out.length; i++) { lp += (src[i] - lp) * 0.35; out[i + o] += lp * g * (k % 2 ? -1 : 1); }
  });
}
function norm(chs, peak) {
  if (!Array.isArray(chs)) chs = [chs];
  let m = 0; for (const c of chs) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]));
  const k = m ? peak / m : 0; for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= k;
  for (const c of chs) { const n = Math.min(c.length, 256); for (let i = 0; i < n; i++) c[c.length - 1 - i] *= i / n; }
  return chs.length === 1 ? chs[0] : chs;
}

// Frappes. f : « pok » de la pala (pleine, donc plus sourd qu'au tennis), d : amortissement, lo/la : corps grave,
// c : claquement, sw : frottement (balle coupée), tail : écho de la cage, a : niveau
const HITS = {
  drive:    { f: 780, d: 0.016, lo: 240, la: 0.35, c: 0.5, sw: 0, a: 0.8 },
  volley:   { f: 900, d: 0.010, lo: 270, la: 0.22, c: 0.65, sw: 0, a: 0.72 },
  lob:      { f: 650, d: 0.019, lo: 210, la: 0.42, c: 0.22, sw: 0.12, a: 0.5 },
  chiquita: { f: 700, d: 0.014, lo: 230, la: 0.3, c: 0.28, sw: 0.2, a: 0.45 },
  bandeja:  { f: 740, d: 0.015, lo: 230, la: 0.3, c: 0.45, sw: 0.5, a: 0.75 },
  vibora:   { f: 830, d: 0.013, lo: 250, la: 0.28, c: 0.65, sw: 0.85, a: 0.85 },
  smash:    { f: 690, d: 0.021, lo: 170, la: 0.6, c: 1, sw: 0.3, a: 1, tail: 0.22 },
  bajada:   { f: 760, d: 0.017, lo: 210, la: 0.45, c: 0.75, sw: 0.25, a: 0.9 },
  serve:    { f: 820, d: 0.013, lo: 250, la: 0.25, c: 0.35, sw: 0, a: 0.6 }
};
function hitSnd(sr, o, r) {
  const out = buf(sr, o.tail ? 0.4 : 0.22), f = o.f * (1 + (r() - 0.5) * 0.08);
  modes(out, sr, [[f, 0.55, o.d], [f * 1.93, 0.26, o.d * 0.55], [f * 3.07, 0.13, o.d * 0.35], [o.lo * (1 + (r() - 0.5) * 0.1), o.la, o.d * 2.2]]);
  noise(out, sr, r, { dur: 0.006, tau: 0.0012, filt: ['hp', 1500, 0.7], amp: o.c * 0.9 });
  if (o.sw) noise(out, sr, r, { dur: 0.17, atk: 0.01, tau: 0.028, filt: ['bp', 4300, 1.3], amp: o.sw * 0.28 });
  if (o.tail) room(out, sr, o.tail);
  return norm(out, o.a);
}
function floorSnd(sr, r) {       // rebond sur le gazon sablé : « toc » mat
  const out = buf(sr, 0.14), j = 1 + (r() - 0.5) * 0.1;
  modes(out, sr, [[440 * j, 0.5, 0.008], [210 * j, 0.55, 0.016], [930 * j, 0.14, 0.004]]);
  noise(out, sr, r, { dur: 0.03, tau: 0.005, filt: ['lp', 2600, 0.7], amp: 0.3 });
  return norm(out, 0.5);
}
function glassSnd(sr, r, side) { // vitre trempée : « boum » sourd qui résonne, plus un peu du cadre
  const out = buf(sr, 0.6), j = (side ? 1.12 : 1) * (1 + (r() - 0.5) * 0.06);
  modes(out, sr, [[142 * j, 0.6, 0.12], [236 * j, 0.7, 0.09], [389 * j, 0.5, 0.06], [641 * j, 0.3, 0.034], [1150 * j, 0.12, 0.015], [2210 * j, 0.05, 0.007]]);
  modes(out, sr, [[880, 0.3, 0.007]]);   // la balle elle-même
  noise(out, sr, r, { dur: 0.01, tau: 0.002, filt: ['bp', 2500, 0.8], amp: 0.35 });
  noise(out, sr, r, { t0: 0.017, dur: 0.02, tau: 0.004, filt: ['bp', 3300, 4], amp: 0.07 });
  room(out, sr, 0.12);
  return norm(out, 0.85);
}
function meshSnd(sr, r) {        // grillage : choc, puis cliquetis métallique qui vibre dans le cadre
  const out = buf(sr, 0.45), ex = buf(sr, 0.45);
  let t = 0, a = 1;
  for (let k = 0; k < 5; k++) { noise(ex, sr, r, { t0: t, dur: 0.006, tau: 0.0012, amp: a }); t += 0.009 + r() * 0.025; a *= 0.45 + r() * 0.2; }
  for (let k = 0; k < 9; k++) {
    const flt = bq('bp', 1600 + r() * 4800, 25 + r() * 30, sr), g = 0.6 + r() * 0.7;
    for (let i = 0; i < out.length; i++) out[i] += flt(ex[i]) * g;
  }
  const low = buf(sr, 0.45); modes(low, sr, [[310, 0.4, 0.016], [720, 0.25, 0.009]]);
  norm(out, 0.5); for (let i = 0; i < out.length; i++) out[i] += low[i] * 0.6;
  return norm(out, 0.6);
}
function netSnd(sr, r) {         // filet : la balle s'enfonce, la corde tremble
  const out = buf(sr, 0.32);
  noise(out, sr, r, { dur: 0.08, atk: 0.004, tau: 0.022, filt: ['lp', 900, 0.8], amp: 0.6 });
  noise(out, sr, r, { dur: 0.25, atk: 0.01, tau: 0.07, filt: ['bp', 300, 3], amp: 0.5 });
  modes(out, sr, [[540, 0.25, 0.01]]);
  return norm(out, 0.45);
}

// --- Foule (stéréo ; fréquence réduite, c'est un son lointain) ---
function stereo(sr, d) { return [buf(sr, d), buf(sr, d)]; }
function murmur(sr, r, dur) {    // murmure en boucle sans couture : groupes de conversations au rythme des syllabes
  const n = Math.ceil(sr * dur), F = Math.ceil(sr * 0.6);
  const chs = [0].map(() => {
    const x = new Float32Array(n + F);
    for (let g = 0; g < 7; g++) {
      const b1 = bq('bp', 330 + r() * 380, 2.2, sr), b2 = bq('bp', 950 + r() * 1000, 3, sr), p = pink(r), lv = 0.5 + r() * 0.5;
      let tgt = 0, env = 0, next = 0;
      const k = 1 - Math.exp(-1 / (0.035 * sr));
      for (let i = 0; i < n + F; i++) {
        if (i >= next) { tgt = r() < 0.3 ? 0 : 0.3 + r() * 0.7; next = i + Math.round(sr * (0.08 + r() * 0.18)); }
        env += (tgt - env) * k;
        const s = p(); x[i] += (b1(s) * 0.9 + b2(s) * 0.45) * env * lv;
      }
    }
    const lp1 = bq('lp', 2300, 0.7, sr); for (let i = 0; i < n + F; i++) x[i] = lp1(x[i]);   // foule lointaine : pas d'aigus
    for (let i = 0; i < F; i++) { const u = i / F; x[i] = x[i] * Math.sqrt(u) + x[n + i] * Math.sqrt(1 - u); }
    return x.slice(0, n);
  });
  // canal droit : la même boucle décalée de moitié (décorrélée, deux fois moins de calcul)
  const R = new Float32Array(n), h = n >> 1; for (let i = 0; i < n; i++) R[i] = chs[0][(i + h) % n];
  chs.push(R);
  return norm(chs, 0.6);
}
const VOW = { a: [780, 1220, 2550], e: [520, 1780, 2500], o: [460, 820, 2600], u: [340, 720, 2450] };
// voix de foule (cri « ¡eh! », « ooh ») : n voix, voyelle de départ → d'arrivée, glissé de hauteur
function voices(L, R, sr, r, o) {
  for (let v = 0; v < o.n; v++) {
    const woman = r() < 0.45, p0 = (woman ? 200 + r() * 110 : 105 + r() * 60) * (o.up || 1), sh = 0.9 + r() * 0.2;
    const t0 = r() * o.spread, i0 = Math.round(t0 * sr), len = Math.min(L.length - i0, Math.round((o.atk + o.rel * 6) * sr));
    const A = VOW[o.v0], B = VOW[o.v1 || o.v0];
    const pan = r(), gl = Math.sqrt(1 - pan), gr = Math.sqrt(pan), lv = 0.5 + r() * 0.5, vib = 4.5 + r() * 2, vd = 0.01 + r() * 0.015;
    let ph = r();
    const fl = [5, 8, 10].map(q => bpv(q, sr));
    const kRel = Math.exp(-1 / (o.rel * sr)), atk = o.atk * sr * (0.7 + r() * 0.6);
    let e = 1, lp = 0;
    for (let i = 0; i < len; i++) {
      if (i % 64 === 0) {   // la voyelle glisse : formants déplacés sans à-coup
        const u = Math.min(1, i / (sr * (o.atk + o.rel)));
        for (let j = 0; j < 3; j++) fl[j].set((A[j] + (B[j] - A[j]) * u) * sh);
      }
      const t = i / sr, gl2 = 1 + (o.glide || 0) * Math.min(1, t / (o.atk + o.rel));
      const f = p0 * gl2 * (1 + vd * Math.sin(TAU * vib * t)) * (1 + (r() - 0.5) * 0.004);
      ph += f / sr; if (ph >= 1) ph -= 1;
      const src = (2 * ph - 1) * 0.7 + (r() * 2 - 1) * 0.25;
      lp += (src - lp) * 0.5;
      const a = i < atk ? i / atk : (e *= kRel);
      const y = (fl[0](lp) + fl[1](lp) * 0.6 + fl[2](lp) * 0.25) * a * lv;
      L[i0 + i] += y * gl; R[i0 + i] += y * gr;
    }
  }
}
function claps(L, R, sr, r, o) { // applaudissements : chaque spectateur tape à son rythme, s'arrête à son heure
  for (let c = 0; c < o.n; c++) {
    const pan = r(), gl = Math.sqrt(1 - pan), gr = Math.sqrt(pan), rate = 3.4 + r() * 2.4, fc = 650 + r() * 2000, q = 0.8 + r() * 1.2;
    const lv = (0.35 + r() * 0.65) * (o.far && r() < 0.5 ? 0.45 : 1);
    let t = (o.t0 || 0) + r() * o.rise; const stop = (o.t0 || 0) + o.hold + r() * o.rel;
    while (t < stop && t < L.length / sr - 0.04) {
      const i0 = Math.round(t * sr), n = Math.round(0.03 * sr), f = bq('bp', fc * (0.9 + r() * 0.2), q, sr);
      const fade = Math.min(1, (stop - t) / 0.6), k = Math.exp(-1 / ((0.004 + r() * 0.004) * sr));
      let e = lv * fade * (0.7 + r() * 0.3);
      for (let i = 0; i < n; i++) { const y = f(r() * 2 - 1) * e; L[i0 + i] += y * gl; R[i0 + i] += y * gr; e *= k; }
      t += (1 / rate) * (0.85 + r() * 0.3);
    }
  }
}
function whistle(L, R, sr, r, t0) {   // sifflet aux doigts dans les tribunes
  const i0 = Math.round(t0 * sr), n = Math.round(sr * (0.5 + r() * 0.4)), f0 = 2100 + r() * 700, pan = r();
  let ph = 0;
  for (let i = 0; i < n && i0 + i < L.length; i++) {
    const u = i / n, f = f0 * (1 + 0.18 * Math.sin(Math.PI * Math.min(1, u * 1.6))) * (1 + 0.006 * Math.sin(TAU * 7 * i / sr));
    ph += f / sr; const a = Math.min(1, u * 12) * Math.min(1, (1 - u) * 5) * 0.12, y = Math.sin(TAU * ph) * a;
    L[i0 + i] += y * Math.sqrt(1 - pan); R[i0 + i] += y * Math.sqrt(pan);
  }
}
function applause(sr, r, o) {
  const [L, R] = stereo(sr, o.dur);
  claps(L, R, sr, r, o);
  for (let w = 0; w < (o.wh || 0); w++) whistle(L, R, sr, r, 0.3 + r() * (o.dur * 0.5));
  room(L, sr, 0.15, [0.023, 0.041, 0.067]); room(R, sr, 0.15, [0.029, 0.047, 0.071]);
  return norm([L, R], 0.8);
}
function crowdVoice(sr, r, o) {
  const [L, R] = stereo(sr, o.dur);
  voices(L, R, sr, r, o);
  return norm([L, R], 0.7);
}

// --- Guitare façon flamenco (Karplus-Strong) : cadence andalouse La m – Sol – Fa – Mi ---
const MIDI = m => 440 * Math.pow(2, (m - 69) / 12);
const CH = { Am: [45, 52, 57, 60, 64], G: [43, 47, 50, 55, 59, 67], F: [41, 48, 53, 57, 60, 65], E: [40, 47, 52, 56, 59, 64], A: [45, 52, 57, 61, 64] };
function pluck(L, R, sr, r, t0, m, amp, pan, bright = 0.55, dec = 2.6) {
  const f = MIDI(m), N = Math.max(2, Math.round(sr / f - 0.5)), line = new Float32Array(N);
  let lp = 0, dc = 0;
  for (let i = 0; i < N; i++) { lp += (r() * 2 - 1 - lp) * bright; line[i] = lp; dc += lp; }
  dc /= N; for (let i = 0; i < N; i++) line[i] -= dc;
  const fb = Math.pow(0.001, 1 / (f * dec)), i0 = Math.round(t0 * sr), n = Math.min(L.length - i0, Math.ceil(sr * dec * 1.2));
  const gl = Math.sqrt(1 - pan) * amp, gr = Math.sqrt(pan) * amp;
  let p = 0, prev = line[N - 1];
  for (let i = 0; i < n; i++) {
    const cur = line[p], y = fb * 0.5 * (cur + prev); prev = cur; line[p] = y; p = p + 1 === N ? 0 : p + 1;
    L[i0 + i] += cur * gl; R[i0 + i] += cur * gr;
  }
}
// rasgueado : bas → haut (down) ou haut → bas (up), cordes décalées de quelques ms
function strum(L, R, sr, r, t, ch, amp, up = false, gap = 0.009, bright = 0.6, dec = 2.6) {
  const notes = up ? CH[ch].slice().reverse() : CH[ch];
  notes.forEach((m, k) => pluck(L, R, sr, r, t + k * gap * (0.8 + r() * 0.4), m, amp * (0.75 + r() * 0.3), 0.3 + (m - 40) / 70, bright, dec));
}
function golpe(L, R, sr, r, t) { const n = buf(sr, 0.1); noise(n, sr, r, { dur: 0.06, tau: 0.012, filt: ['bp', 900, 1.2], amp: 0.5 }); modes(n, sr, [[180, 0.4, 0.02]]);
  const i0 = Math.round(t * sr); for (let i = 0; i < n.length && i0 + i < L.length; i++) { L[i0 + i] += n[i] * 0.5; R[i0 + i] += n[i] * 0.5; } }
function verb(L, R, sr, mix) {   // petite réverbération (Schroeder) pour la guitare
  const comb = (d, g) => { const b = new Float32Array(Math.round(d * sr)); let p = 0, lp = 0; return x => { const y = b[p]; lp = y * 0.6 + lp * 0.4; b[p] = x + lp * g; p = (p + 1) % b.length; return y; }; };
  const ap = (d, g) => { const b = new Float32Array(Math.round(d * sr)); let p = 0; return x => { const v = b[p], y = -x + v; b[p] = x + v * g; p = (p + 1) % b.length; return y; }; };
  for (const [c, off] of [[L, 0], [R, 0.0023]]) {
    const cs = [0.0297, 0.0371, 0.0411, 0.0437].map(d => comb(d + off, 0.78)), a1 = ap(0.005, 0.7), a2 = ap(0.0017, 0.7);
    for (let i = 0; i < c.length; i++) { const x = c[i]; let s = 0; for (const cb of cs) s += cb(x); c[i] = x + a2(a1(s * 0.25)) * mix; }
  }
}
function jingle(sr, r, title) {
  const [L, R] = stereo(sr, title ? 6.2 : 3.6);
  let t = 0.05;
  if (title) {   // petite falseta en mi phrygien, puis la cadence
    [[64, 0.18], [65, 0.18], [64, 0.18], [62, 0.18], [60, 0.18], [62, 0.18], [64, 0.5]].forEach(([m, d]) => { pluck(L, R, sr, r, t, m, 0.9, 0.55, 0.7, 1.6); t += d; });
    t += 0.1;
  }
  for (const ch of ['Am', 'G', 'F']) { strum(L, R, sr, r, t, ch, 0.7); t += 0.36; }
  // Mi en rasgueado (quatre doigts), puis l'accord qui sonne
  for (let k = 0; k < 4; k++) strum(L, R, sr, r, t + k * 0.045, 'E', 0.45 + k * 0.08, false, 0.004, 0.7, 1.2);
  golpe(L, R, sr, r, t + 0.2);
  strum(L, R, sr, r, t + 0.24, 'E', 0.95, false, 0.012, 0.6, title ? 2.4 : 2.2);
  if (title) { t += 0.95; for (let k = 0; k < 3; k++) strum(L, R, sr, r, t + k * 0.05, 'A', 0.5, k % 2 === 1, 0.004, 0.7, 1.2);
    strum(L, R, sr, r, t + 0.2, 'A', 1, false, 0.014, 0.55, 2.8); golpe(L, R, sr, r, t + 0.2); }
  verb(L, R, sr, 0.35);
  return norm([L, R], 0.8);
}

// liste des sons à préparer : [nom, fréquence d'échantillonnage (h : effets, l : foule), fabrication]
function recipes() {
  const J = [];
  for (const k of Object.keys(HITS)) for (let v = 0; v < 3; v++) J.push(['hit_' + k, 'h', (sr, r) => hitSnd(sr, HITS[k], r)]);
  for (let v = 0; v < 3; v++) J.push(['floor', 'h', floorSnd]);
  for (let v = 0; v < 2; v++) { J.push(['glassB', 'h', (sr, r) => glassSnd(sr, r, false)]); J.push(['glassS', 'h', (sr, r) => glassSnd(sr, r, true)]); }
  for (let v = 0; v < 2; v++) J.push(['mesh', 'h', meshSnd]);
  for (let v = 0; v < 2; v++) J.push(['net', 'h', netSnd]);
  J.push(['murmur', 'l', (sr, r) => murmur(sr, r, 7)]);
  J.push(['applS', 'l', (sr, r) => applause(sr, r, { dur: 2.4, n: 45, rise: 0.25, hold: 0.9, rel: 0.9, far: 1 })]);
  J.push(['applM', 'l', (sr, r) => applause(sr, r, { dur: 3.4, n: 80, rise: 0.2, hold: 1.4, rel: 1.3, far: 1 })]);
  J.push(['applL', 'l', (sr, r) => applause(sr, r, { dur: 4.6, n: 120, rise: 0.15, hold: 2.1, rel: 1.8, wh: 1 })]);
  J.push(['ovation', 'l', (sr, r) => applause(sr, r, { dur: 7, n: 160, rise: 0.15, hold: 4, rel: 2.5, wh: 3 })]);
  J.push(['cheer', 'l', (sr, r) => crowdVoice(sr, r, { dur: 2.2, n: 22, v0: 'a', v1: 'e', atk: 0.1, rel: 0.45, spread: 0.3, glide: -0.1, up: 1.25 })]);
  J.push(['ooh', 'l', (sr, r) => crowdVoice(sr, r, { dur: 2, n: 22, v0: 'o', v1: 'u', atk: 0.22, rel: 0.4, spread: 0.25, glide: -0.2 })]);
  J.push(['win', 'h', (sr, r) => jingle(sr, r, false)]);
  J.push(['title', 'h', (sr, r) => jingle(sr, r, true)]);
  return J;
}
const SYN = { rng, recipes, HITS };
if (typeof window === 'undefined') { module.exports = SYN; return; }

// ---------- 2. Lecture (navigateur) ----------
const KEY = 'pista.sound', AC = window.AudioContext || window.webkitAudioContext;
let on = true; try { on = localStorage.getItem(KEY) !== '0'; } catch (e) {}
let E = null, ctx = null, master, sfx, crowd, music, murG = null, murSrc = null, spoke = false, voice = null;
const B = {}, lastT = {};
let clock = 0, queue = [], act = false;
const CROWD = 0.75;   // niveau de la foule par rapport aux balles

function unlock() {
  if (!AC || !on) return;
  if (!ctx) {
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { return; } }
    master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.connect(master);
    crowd = ctx.createGain(); crowd.gain.value = 0; crowd.connect(master);
    music = ctx.createGain(); music.gain.value = 0.8; music.connect(master);
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);   // anciens iOS
    prepare();
  }
  if (ctx.state !== 'running' && !document.hidden) { try { ctx.resume(); } catch (e) {} }
  if (!spoke && 'speechSynthesis' in window) {   // iPhone : la synthèse vocale doit démarrer pendant un toucher
    spoke = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}
  }
}
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(t => document.addEventListener(t, unlock, true));

function prepare() {   // fabrication des sons par petits morceaux, sans bloquer l'affichage
  const J = recipes(), r = rng(20270507), hi = ctx.sampleRate, lo = Math.max(22050, Math.round(hi / 2));
  const order = J.filter(j => j[0] === 'murmur').concat(J.filter(j => j[0] !== 'murmur'));
  const step = () => {
    const t = performance.now();
    do {   // quelques sons par tranche de ~8 ms, entre deux images
      const [name, q, fn] = order.shift(), sr = q === 'h' ? hi : lo, d = fn(sr, r), chs = Array.isArray(d) ? d : [d];
      const b = ctx.createBuffer(chs.length, chs[0].length, sr); chs.forEach((c, i) => b.getChannelData(i).set(c));
      (B[name] = B[name] || []).push(b);
      if (name === 'murmur') startMurmur();
    } while (order.length && performance.now() - t < 8);
    if (order.length) setTimeout(step, 0);
  };
  setTimeout(step, 0);
}
function startMurmur() {
  murG = ctx.createGain(); murG.gain.value = 0; murG.connect(crowd);
  murSrc = ctx.createBufferSource(); murSrc.buffer = B.murmur[0]; murSrc.loop = true; murSrc.connect(murG); murSrc.start();
}

function play(name, g = 1, pan = 0, bus = sfx, rate = 1, when = 0) {
  if (!ctx || !on || ctx.state !== 'running' || !B[name]) return;
  const now = ctx.currentTime;
  if (!when && lastT[name] && now - lastT[name] < 0.025) return;   // pas deux fois le même son dans le même instant
  if (!when) lastT[name] = now;
  const v = B[name], s = ctx.createBufferSource(), gn = ctx.createGain();
  s.buffer = v[(Math.random() * v.length) | 0]; s.playbackRate.value = rate; gn.gain.value = g;
  s.connect(gn);
  let out = gn, p = null;
  if (pan && ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = pan; gn.connect(p); out = p; }
  out.connect(bus);
  s.onended = () => { s.disconnect(); gn.disconnect(); if (p) p.disconnect(); };
  s.start(when ? now + when : 0);
}

// --- Annonces en espagnol (voix de l'iPhone), aux moments clés seulement ---
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices().filter(v => /^es/i.test(v.lang));
  const novelty = /eddy|flo|grand|reed|rocko|sandy|shelley|bahh|bells|boing|bubbles|cellos|wobble|zarvox|trinoids|whisper|organ|bad news|good news|jester|superstar/i;
  const ok = vs.filter(v => !novelty.test(v.name));
  voice = ok.find(v => /es[-_]ES/i.test(v.lang) && /m[oó]nica|jorge|marisol|helena|pablo|lucia|luc[ií]a/i.test(v.name))
    || ok.find(v => /es[-_]ES/i.test(v.lang)) || ok[0] || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', pickVoice); }
function say(text, delay = 0) { if (on && voice) queue.push({ at: clock + delay, text }); }
function speak(text) {
  try { const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; u.rate = 0.95; u.volume = 0.95; speechSynthesis.speak(u); } catch (e) {}
}
function hush() { queue = []; try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {} }

// --- Événements du jeu ---
function ev(k, w) {
  if (!ctx || !on) return;
  const b = E.S.ball, c = E.CAM;
  const d = Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z), g = Math.min(1, 1 / (1 + Math.max(0, d - 5) / 12)), pan = clamp((b.x - c.x) / 9, -0.7, 0.7);
  const v = Math.hypot(b.vx, b.vy, b.vz), rate = 0.97 + Math.random() * 0.06;
  switch (k) {
    case 'hit': play('hit_' + (w ? (HITS[w] ? w : 'drive') : 'serve'), g, pan, sfx, rate); break;
    case 'floor': play('floor', g * clamp(Math.abs(b.vz) / 5, 0.25, 1), pan, sfx, rate); break;
    case 'glass': play(w === 'side' ? 'glassS' : 'glassB', g * clamp(v / 12, 0.3, 1), pan, sfx, rate); break;
    case 'mesh': play('mesh', g * clamp(v / 12, 0.35, 1), pan, sfx, rate); break;
    case 'net': play('net', g * 0.9, pan, sfx, rate); break;
    case 'fault': play('ooh', 0.3, 0, crowd); break;
    case 'point': point(w); break;
    case 'call': if (w === 'gold') say('Punto de oro', 0.15); else if (w === 'mp') say('Bola de partido', 0.15); break;
  }
}
function ovation(g) { play('ovation', g, 0, crowd); play('cheer', 0.8 * g, 0, crowd); play('cheer', 0.6 * g, 0, crowd, 0.94, 1.3); }
const teamName = t => E.S.teams[t].say || (t === 0 ? 'Valentin y Agathe' : E.S.teams[t].short);
const myTeam = () => (E.S.pl ? E.S.pl.team : 0);   // à deux téléphones, le public est pour le joueur de ce téléphone
function point(o) {   // réaction de la foule : plus forte quand l'enjeu monte ; le public est pour Valentin et Agathe
  const us = o.team === myTeam(), big = o.gold || o.saved || /tres|cuatro/i.test(o.why || '');
  const I = 0.4 + Math.min(0.3, (o.rally || 0) * 0.03) + (o.game ? 0.15 : 0) + (big ? 0.35 : 0);
  if (o.over) { if (us) ovation(1); else play('applM', 0.55, 0, crowd); }
  else if (us) { play(I > 0.85 ? 'applL' : I > 0.6 ? 'applM' : 'applS', Math.min(1, I + 0.1), 0, crowd); if (I > 0.75) play('cheer', I > 0.85 ? 0.75 : 0.5, 0, crowd); }
  else { play(I > 0.7 ? 'applM' : 'applS', 0.12 + 0.4 * I, 0, crowd); if (big || o.game) play('ooh', big ? 0.55 : 0.35, 0, crowd); }
  if (o.over) say('Juego, set y partido. ' + teamName(o.team), 0.9);
  else if (o.game) say('Juego, ' + teamName(o.team) + (o.tb ? '. Tie-break' : ''), 0.8);
}
function over(team, title) {   // fin de match : jingle de guitare si on gagne, et le titre de la Feria
  if (team !== myTeam() || !ctx || !on) return;
  play(title ? 'title' : 'win', 0.9, 0, music);
  const t = ctx.currentTime, d = title ? 6 : 3.5;   // la foule s'efface un peu sous la guitare
  crowd.gain.cancelScheduledValues(t); crowd.gain.setTargetAtTime(CROWD * 0.45, t, 0.25); crowd.gain.setTargetAtTime(CROWD, t + d, 0.8);
  if (title) { ovation(0.9); say('¡Valentin y Agathe, campeones de la Feria!', 3); }
}
// à chaque image : murmure (plus bas pendant l'échange), annonces en attente ; rien n'avance pendant la pause
function tick(dt, active) {
  if (!ctx) return;
  if (active !== act) {
    act = active;
    if (!active) try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
    crowd.gain.cancelScheduledValues(ctx.currentTime);
    crowd.gain.setTargetAtTime(active ? CROWD : 0, ctx.currentTime, active ? 0.3 : 0.08);
  }
  if (!active) return;
  clock += dt;
  if (murG) murG.gain.setTargetAtTime(E.S.phase === 'live' ? 0.07 : 0.17, ctx.currentTime, 0.6);
  while (queue.length && queue[0].at <= clock) speak(queue.shift().text);
}
function setOn(v) {
  on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
  if (!on) { hush(); if (ctx) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.02); setTimeout(() => { if (!on && ctx) ctx.suspend(); }, 150); } }
  else { unlock(); if (ctx) master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.02); }
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) { hush(); ctx.suspend(); } else if (on) { try { ctx.resume(); } catch (e) {} }
});

window.PISTA_SON = { init: e => { E = e; }, ev, over, tick, reset: hush, setOn, isOn: () => on, unlock, _B: B, _ctx: () => ctx };
})();
