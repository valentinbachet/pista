// Dump de la géométrie de liaison + texture d'origine pour bake_valentin.py : node dump.mjs Superhero_Male.glb dump.json T_Superhero_Male_Dark.png
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'fs';
const [src, out, texOut] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src); const r = doc.getRoot();
const skin = r.listSkins()[0]; const res = { joints: skin.listJoints().map(j => j.getName()) };
for (const m of r.listMeshes()) for (const p of m.listPrimitives()) {
  console.log(m.getName(), p.getMaterial()?.getName(), p.getAttribute('POSITION').getCount());
  const g = a => Array.from(p.getAttribute(a).getArray());
  res[m.getName()] = { pos: g('POSITION'), uv: g('TEXCOORD_0'), j: g('JOINTS_0'), w: g('WEIGHTS_0'), idx: Array.from(p.getIndices().getArray()) };
}
for (const t of r.listTextures()) { console.log('tex', t.getName(), t.getMimeType()); if ((t.getName()===process.env.TEX||t.getName()==='T_Superhero_Male_Dark')) fs.writeFileSync(texOut, t.getImage()); }
fs.writeFileSync(out, JSON.stringify(res));
