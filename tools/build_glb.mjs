// Construit assets/valentin.glb : Superhero_Male (Quaternius, CC0) + texture peinte, sans les yeux.
// usage : node build_glb.mjs Superhero_Male.glb valentin_body.jpg ../assets/valentin.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import fs from 'fs';
const [src, body, out] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src); const r = doc.getRoot();
for (const n of r.listNodes()) if (n.getMesh() && n.getMesh().getName() === 'Face.001') { n.getMesh().dispose(); n.dispose(); }
for (const t of r.listTextures()) {
  if (t.getName() === 'T_Superhero_Male_Dark') { t.setImage(new Uint8Array(fs.readFileSync(body))).setMimeType('image/jpeg').setURI('body.jpg'); }
}
// vêtements un peu plus amples : on pousse les sommets du maillot, du short et des cheveux le long des normales.
// Ourlet du maillot (même règle que bake_valentin.py) : au-dessus des fessiers derrière ; dans le dos, le maillot retombe droit
// (on comble le creux lombaire jusqu'au plan des omoplates), sans mouler les fesses.
const hem = z => 0.99 + Math.max(0, Math.min(1, (0.03 - z) / 0.10)) * (1.105 - 0.99);
const skin = r.listSkins()[0], jn = skin.listJoints().map(j => j.getName());
const TORSO = new Set(['spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'pelvis', 'upperarm_l', 'upperarm_r']);
const cl = v => Math.max(0, Math.min(1, v));
for (const m of r.listMeshes()) for (const prim of m.listPrimitives()) {
  if (prim.getMaterial()?.getName() !== 'MI_Superhero_Male') continue;
  const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), J = prim.getAttribute('JOINTS_0'), Wt = prim.getAttribute('WEIGHTS_0');
  const p = [], n = [], j = [], w = [];
  // plan du dos : z le plus en arrière à hauteur des omoplates, par tranche de x (2 cm)
  const back = new Map();
  for (let i = 0; i < P.getCount(); i++) { P.getElement(i, p); if (p[1] > 1.24 && p[1] < 1.31 && p[2] < 0) { const k = Math.round(Math.abs(p[0]) / 0.02); back.set(k, Math.min(back.get(k) ?? 0, p[2])); } }
  // lissé : z = a + b·x² (moindres carrés sur les tranches), sinon le plan ondule et l'ourlet paraît dentelé
  let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0;
  for (const [k, zb] of back) { if (k * 0.02 > 0.16) continue; const u = (k * 0.02) ** 2; s0++; s1 += u; s2 += u * u; t0 += zb; t1 += u * zb; }
  const bq = (s0 * t1 - s1 * t0) / (s0 * s2 - s1 * s1), aq = (t0 - bq * s1) / s0;
  const zBack = ax => aq + bq * ax * ax;
  console.log('dos', aq.toFixed(3), bq.toFixed(2));
  for (let i = 0; i < P.getCount(); i++) {
    P.getElement(i, p); N.getElement(i, n); J.getElement(i, j); Wt.getElement(i, w);
    const dom = jn[j[w.indexOf(Math.max(...w))]], [x, y, z] = p, ax = Math.abs(x), h = hem(z);
    let off = 0, zNew = null, flat = 0;
    const isShirt = (TORSO.has(dom) || (dom.startsWith('thigh') && y < 1.2)) && y > h && ax < 0.34;
    const isShorts = !isShirt && (dom === 'pelvis' || dom.startsWith('thigh') || dom === 'spine_01') && y > 0.63 && y <= h && ax < 0.34;
    // maillot plus ample vers l'ourlet ; short (ceinture comprise) ; raccord continu autour de l'ourlet (pas de marche dentelée)
    const offShirt = 0.010 + 0.012 * cl((h + 0.16 - y) / 0.16), offShorts = 0.012 + 0.010 * cl((0.8 - y) / 0.16);
    const k = cl((y - (h - 0.045)) / 0.06);
    if (isShirt || isShorts) off = offShorts + (offShirt - offShorts) * k * k * (3 - 2 * k);
    else if (dom === 'Head' && ((y > 1.745 && z < 0.07) || (y > 1.655 && z < -0.035) || (y > 1.705 && z < 0)) && !(ax > 0.078 && y < 1.745 && z > -0.06)) off = 0.007;
    // dos : le maillot retombe droit depuis les omoplates (creux lombaire comblé) ; la ceinture suit juste dessous, sans marche
    if ((isShirt || isShorts) && z < -0.02 && ax < 0.17 && y > h - 0.045) {
      flat = cl((1.31 - y) / 0.07) * cl((-0.02 - z) / 0.04) * cl((0.17 - ax) / 0.05);
      const tgt = zBack(ax) - 0.014, zo = z + n[2] * off;
      if (zo > tgt && flat > 0) { zNew = zo + (tgt - zo) * flat; const nn = [n[0] * (1 - 0.6 * flat), n[1] * (1 - flat), n[2] * (1 - flat) - flat], l = Math.hypot(...nn); N.setElement(i, nn.map(v => v / l)); }
    }
    if (off) P.setElement(i, [x + n[0] * off, y + n[1] * off, zNew ?? z + n[2] * off]);
  }
}
await doc.transform(prune(), dedup());
// sourcils : petite texture
const { execSync } = await import('child_process');
for (const t of r.listTextures()) if (t.getName() === 'T_Hair_1_BaseColor') {
  fs.writeFileSync('/tmp/hair.png', t.getImage());
  execSync("python3 -c \"from PIL import Image; Image.open('/tmp/hair.png').convert('RGB').resize((128,128)).save('/tmp/hair.jpg',quality=85)\"");
  t.setImage(new Uint8Array(fs.readFileSync('/tmp/hair.jpg'))).setMimeType('image/jpeg');
}
await io.write(out, doc);
console.log('ok', fs.statSync(out).size);
