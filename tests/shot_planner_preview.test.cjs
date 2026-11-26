const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const product = path.resolve(__dirname, '../docs');
const html = fs.readFileSync(path.join(product, 'index.html'), 'utf8');

function previewScript() {
  const tag = html.match(/<script\b[^>]*src="([^"]*shot-planner-3d[^\"]*)"[^>]*>/);
  assert.ok(tag, 'The preview must have an entry script');
  assert.ok(!/type="module"/.test(tag[0]), 'Double-clicked local HTML must not depend on ES module loading');
  return fs.readFileSync(path.join(product, tag[1].split('?')[0]), 'utf8');
}

test('3D preview ships as a classic self-contained script for local HTML', () => {
  const script = previewScript();
  assert.doesNotThrow(() => new vm.Script(script));
});

test('preview lives outside the scrolling workspace and property forms', () => {
  assert.match(html, /<section class="preview-card"[^>]*>[\s\S]*?<\/section>\s*<main class="app">/);
  assert.match(html, /id="previewStatus"[^>]*role="status"/);
});

test('a WebGL initialization failure gives a visible explanation', () => {
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, { hidden: false, textContent: '', dataset: {}, addEventListener() {}, setAttribute() {}, getContext() { throw new Error('WebGL unavailable'); } });
    return nodes.get(id);
  }
  const canvas = node('#preview3d');
  canvas.ownerDocument = { createElementNS() { return canvas; } };
  const errors = [];
  const sandbox = {
    document: { querySelector: node },
    window: { devicePixelRatio: 1, framePlanState: { room: { w: 12.4, h: 7.4 }, objects: [{ id: 1, type: 'person', x: 4.3, y: 3.4 }], lights: [] } },
    console: { error: (...args) => errors.push(args), warn() {}, log() {} }
  };
  assert.doesNotThrow(() => vm.runInNewContext(previewScript(), sandbox));
  assert.equal(node('#preview3d').dataset.state, 'error');
  assert.equal(node('#previewStatus').hidden, false);
  assert.match(node('#previewStatus').textContent, /WebGL/);
});
