const { copyFileSync } = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');

const root = path.resolve(__dirname, '..');
const site = path.join(root, 'docs');
const threeRoot = path.resolve(path.dirname(require.resolve('three')), '..');

// A classic script lets the same build run on GitHub Pages and from a local file.
buildSync({
  entryPoints: [path.join(root, 'src', 'shot-planner-3d.js')],
  outfile: path.join(site, 'shot-planner-3d.bundle.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  minify: true,
  legalComments: 'inline',
});
copyFileSync(path.join(threeRoot, 'LICENSE'), path.join(site, 'shot-planner-3d.LICENSE.txt'));
