// Rendu de tous les sons du jeu en WAV (vérification hors navigateur) : node tests/sons.js [dossier] [fréquence]
const fs = require('fs'), path = require('path');
const SYN = require('../sound.js');
const dir = process.argv[2] || 'sons', hi = +(process.argv[3] || 48000), lo = Math.round(hi / 2);
fs.mkdirSync(dir, { recursive: true });
function wav(file, chs, sr) {
  const n = chs[0].length, nc = chs.length, b = Buffer.alloc(44 + n * nc * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * nc * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(nc, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * nc * 2, 28); b.writeUInt16LE(nc * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * nc * 2, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(chs[c][i] * 32767))), 44 + (i * nc + c) * 2);
  fs.writeFileSync(file, b);
}
const r = SYN.rng(20270507), seen = {}; let tot = 0;
for (const [name, q, fn] of SYN.recipes()) {
  const sr = q === 'h' ? hi : lo, t0 = process.hrtime.bigint();
  const d = fn(sr, r), chs = Array.isArray(d) ? d : [d], ms = Number(process.hrtime.bigint() - t0) / 1e6; tot += ms;
  let pk = 0, bad = 0; for (const c of chs) for (const v of c) { if (!isFinite(v)) bad++; else pk = Math.max(pk, Math.abs(v)); }
  const k = seen[name] = (seen[name] || 0) + 1;
  wav(path.join(dir, name + (k > 1 ? '_' + k : '') + '.wav'), chs, sr);
  console.log(name.padEnd(10), (chs[0].length / sr).toFixed(2) + ' s', chs.length + ' can.', 'crête ' + pk.toFixed(2), ms.toFixed(1) + ' ms', bad ? 'NaN:' + bad : '');
}
console.log('total', tot.toFixed(0), 'ms');
