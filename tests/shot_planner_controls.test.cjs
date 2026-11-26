const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../docs/shot-planner.js'), 'utf8');

// The DOM/canvas boundary is stubbed; all pointer handling and scene mutations
// execute the real editor script. CSS size deliberately differs from its buffer.
function editor(zoom = 1, off = false, devicePixelRatio = 1) {
  const nodes = new Map(), handlers = new Map(), windowHandlers = new Map(), updates = [];
  let exported = null;
  const context = new Proxy({ measureText: () => ({ width: 100 }) }, {
    get: (target, property) => target[property] ?? (() => {})
  });
  function node(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      value: '', textContent: '', innerHTML: '', dataset: {}, style: {},
      classList: { toggle() {}, contains() { return false; } },
      querySelectorAll: () => [], addEventListener() {}, click() {}
    });
    return nodes.get(selector);
  }
  const canvas = node('#plan');
  const viewport = { clientWidth: 1440, clientHeight: 940 };
  Object.assign(canvas, {
    width: 1100, height: 680,
    parentElement: viewport,
    getBoundingClientRect: () => ({ left: 72, top: 55, width: viewport.clientWidth, height: viewport.clientHeight }),
    getContext: () => context,
    addEventListener: (name, handler) => handlers.set(name, handler),
    setPointerCapture() {}
  });
  Object.defineProperties(canvas, {
    clientWidth: { get: () => viewport.clientWidth },
    clientHeight: { get: () => viewport.clientHeight }
  });
  const sandbox = {
    document: { querySelector: node, querySelectorAll: () => [], body: node('body'), createElement: () => ({ click() {} }) },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    CustomEvent: class { constructor(type) { this.type = type; } },
    window: {
      devicePixelRatio,
      addEventListener: (name, handler) => windowHandlers.set(name, handler),
      dispatchEvent(event) { updates.push({ type: event.type, angle: this.framePlanState.lights[0]?.a, height: this.framePlanState.lights[0]?.height, pitch: this.framePlanState.lights[0]?.pitch }); }
    },
    FileReader: class { readAsText(file) { this.result = file.contents; this.onload(); } },
    Blob: class { constructor(parts) { this.contents = parts.join(''); } },
    URL: { createObjectURL(blob) { exported = blob.contents; return 'blob:scene'; } },
    console
  };
  vm.createContext(sandbox); vm.runInContext(source, sandbox);
  sandbox.window.framePlanState.lights[0].a = 0;
  sandbox.window.framePlanState.lights[0].on = !off;
  vm.runInContext(`zoom=${zoom};draw()`, sandbox);
  return {
    state: sandbox.window.framePlanState, updates, canvas,
    node,
    resize(width, height, pixelRatio = devicePixelRatio) {
      viewport.clientWidth = width; viewport.clientHeight = height;
      sandbox.window.devicePixelRatio = pixelRatio;
      windowHandlers.get('resize')();
    },
    run(code) { return vm.runInContext(code, sandbox); },
    input(selector, value) {
      assert.equal(typeof node(selector).oninput, 'function', `${selector} must be connected to the scene`);
      node(selector).value = value; node(selector).oninput({ target: node(selector) });
    },
    load(data) { node('#jsonFile').onchange({ target: { files: [{ contents: JSON.stringify(data) }] } }); },
    export() { node('#saveBtn').onclick(); return JSON.parse(exported); },
    pose(light, center = { x: 0, y: 0 }) {
      assert.equal(typeof sandbox.window.framePlanLightPose, 'function', '3D preview must consume height and pitch');
      return JSON.parse(JSON.stringify(sandbox.window.framePlanLightPose(light, center)));
    },
    event(name, x, y) { handlers.get(name)({ clientX: x + 72, clientY: y + 55, pointerId: 1, button: 0 }); }
  };
}

test('plan canvas keeps its backing resolution in sync with the viewport and display density', () => {
  const app = editor(1, false, 2);
  assert.deepEqual([app.canvas.width, app.canvas.height], [2880, 1880]);

  app.resize(1728, 940, 1.25);
  assert.deepEqual([app.canvas.width, app.canvas.height], [2160, 1175]);

  // At this viewport the scene fits to the 940 CSS pixel height, with a scale
  // of 100 CSS pixels per meter and a left inset of 244 CSS pixels.
  app.event('pointerdown', 590, 300);
  app.event('pointermove', 544, 346);
  assert.equal(app.state.lights[0].a, Math.PI / 2);
});

for (const fixture of [
  { zoom: 1, x: 400, y: 300 },
  { zoom: .65, x: 512, y: 359.5 },
  { zoom: 1.8, x: 144, y: 164 }
]) {
  test(`lamp handle rotates only that lamp at ${fixture.zoom * 100}% zoom`, () => {
    const app = editor(fixture.zoom);
    const cameraAngle = app.state.camera.a, otherAngle = app.state.lights[1].a;
    app.event('pointerdown', fixture.x + 46, fixture.y);
    app.event('pointermove', fixture.x, fixture.y + 46);
    assert.ok(Math.abs(app.state.lights[0].a - Math.PI / 2) < 1e-9, 'Lamp must turn 90 degrees');
    assert.equal(app.state.lights[0].x, 3);
    assert.equal(app.state.lights[0].y, 2);
    assert.equal(app.state.camera.a, cameraAngle);
    assert.equal(app.state.lights[1].a, otherAngle);
    assert.equal(app.updates.at(-1).angle, Math.PI / 2, '3D update must receive the changed angle');
    app.event('pointerup');
    app.event('pointermove', fixture.x - 46, fixture.y);
    assert.equal(app.state.lights[0].a, Math.PI / 2, 'Released handle must stop rotating');
  });
}

test('lamp body moves without changing its direction', () => {
  const app = editor();
  app.event('pointerdown', 400, 300);
  app.event('pointermove', 500, 400);
  assert.equal(app.state.lights[0].x, 4);
  assert.equal(app.state.lights[0].y, 3);
  assert.equal(app.state.lights[0].a, 0);
});

test('switched-off lamps can rotate and pointer cancellation stops rotation', () => {
  const app = editor(1, true);
  app.event('pointerdown', 446, 300);
  app.event('pointermove', 400, 254);
  assert.equal(app.state.lights[0].a, -Math.PI / 2);
  app.event('pointercancel');
  app.event('pointermove', 354, 300);
  assert.equal(app.state.lights[0].a, -Math.PI / 2);
});

test('camera handle still rotates the camera after shared controls are introduced', () => {
  const app = editor();
  app.state.camera.a = 0;
  app.event('pointerdown', 756, 580);
  app.event('pointermove', 710, 626);
  assert.ok(Math.abs(app.state.camera.a - Math.PI / 2) < 1e-9);
  assert.equal(app.state.camera.x, 6.1);
  assert.equal(app.state.camera.y, 4.8);
  assert.equal(app.state.lights[0].a, 0);
  app.event('lostpointercapture');
  app.event('pointermove', 664, 580);
  assert.ok(Math.abs(app.state.camera.a - Math.PI / 2) < 1e-9);
});


test('height and pitch inputs modify only the selected lamp and broadcast the values', () => {
  const app = editor();
  app.event('pointerdown', 400, 300);
  app.input('#lightHeight', '4.2');
  app.input('#lightPitch', '-15');
  assert.equal(app.state.lights[0].height, 4.2);
  assert.equal(app.state.lights[0].pitch, -15);
  assert.equal(app.state.lights[1].height, 2.6);
  assert.equal(app.state.lights[1].pitch, 30);
  assert.equal(app.updates.at(-1).height, 4.2);
  assert.equal(app.updates.at(-1).pitch, -15);
  app.input('#lightHeightRange', '3.5');
  app.input('#lightPitchRange', '45');
  assert.equal(app.state.lights[0].height, 3.5);
  assert.equal(app.state.lights[0].pitch, 45);
});

test('mounting controls preserve zero, ignore incomplete values and clamp limits', () => {
  const app = editor(); app.event('pointerdown', 400, 300);
  app.input('#lightHeight', '0'); app.input('#lightPitch', '0');
  assert.equal(app.state.lights[0].height, 0);
  assert.equal(app.state.lights[0].pitch, 0);
  app.input('#lightHeight', ''); app.input('#lightPitch', 'not-a-number');
  assert.equal(app.state.lights[0].height, 0);
  assert.equal(app.state.lights[0].pitch, 0);
  app.input('#lightHeight', '99'); app.input('#lightPitch', '120');
  assert.equal(app.state.lights[0].height, 30);
  assert.equal(app.state.lights[0].pitch, 90);
});

test('height and pitch round-trip with JSON; old scenes receive defaults', () => {
  const app = editor(); app.event('pointerdown', 400, 300);
  app.input('#lightHeight', '3.8'); app.input('#lightPitch', '42');
  const saved = app.export();
  assert.equal(saved.lights[0].height, 3.8);
  assert.equal(saved.lights[0].pitch, 42);
  const restored = editor(); restored.load(saved);
  assert.equal(restored.state.lights[0].height, 3.8);
  assert.equal(restored.state.lights[0].pitch, 42);
  saved.lights[0].height = 0; saved.lights[0].pitch = 0;
  delete saved.lights[1].height; delete saved.lights[1].pitch;
  restored.load(saved);
  assert.equal(restored.state.lights[0].height, 0);
  assert.equal(restored.state.lights[0].pitch, 0);
  assert.equal(restored.state.lights[1].height, 2.6);
  assert.equal(restored.state.lights[1].pitch, 30);
});

test('a newly placed lamp takes the mounting settings and is selected', () => {
  const app = editor();
  app.node('#lightType').value = 'spot';
  app.node('#lightHeight').value = '0'; app.node('#lightPitch').value = '-20';
  app.run("tool='light'"); app.event('pointerdown', 600, 450);
  const light = app.state.lights.at(-1);
  assert.equal(light.height, 0); assert.equal(light.pitch, -20);
  app.input('#lightHeight', '1.5');
  assert.equal(light.height, 1.5);
});

for (const fixture of [
  { pitch: 0, yaw: 0, direction: [1, 0, 0] },
  { pitch: 90, yaw: 0, direction: [0, -1, 0] },
  { pitch: -90, yaw: 0, direction: [0, 1, 0] },
  { pitch: 30, yaw: Math.PI / 2, direction: [0, -.5, .8660254037844386] }
]) {
  test(`3D beam direction respects ${fixture.pitch} degrees of pitch`, () => {
    const app = editor();
    const pose = app.pose({ x: 3, y: 2, height: 3, pitch: fixture.pitch, a: fixture.yaw }, { x: 1, y: 1 });
    assert.deepEqual(pose.position, { x: 2, y: 3, z: 1 });
    for (const [index, axis] of ['x', 'y', 'z'].entries()) {
      assert.ok(Math.abs(pose.target[axis] - pose.position[axis] - fixture.direction[index]) < 1e-9);
    }
    assert.equal(app.pose({ x: 3, y: 2, height: 0, pitch: 0, a: 0 }).position.y, 0);
  });
}
