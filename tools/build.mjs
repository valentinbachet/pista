// Construit render3d.min.js (Three.js + rendu) : node tools/build.mjs  (dépendances : npm i three@0.187.0 esbuild)
import { build } from 'esbuild';
import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname);
await build({ entryPoints: [path.join(here, '../src/render3d.js')], bundle: true, format: 'esm', minify: true, target: ['es2020', 'safari15'],
  outfile: path.join(here, '../render3d.min.js'), nodePaths: [process.env.NODE_DEPS || path.join(here, 'node_modules')], legalComments: 'eof' });
console.log('ok');
