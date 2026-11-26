const canvas = document.querySelector('#plan');
const ctx = canvas.getContext('2d');

const state = {
  room: { w: 12.4, h: 7.4 },
  camera: { x: 6.1, y: 4.8, a: -1.7, focal: 35, sensor: 36 },
  walls: [
    { x1: 0, y1: 0, x2: 12.4, y2: 0 }, { x1: 12.4, y1: 0, x2: 12.4, y2: 7.4 },
    { x1: 12.4, y1: 7.4, x2: 0, y2: 7.4 }, { x1: 0, y1: 7.4, x2: 0, y2: 0 }
  ],
  objects: [
    { id: 1, type: 'person', name: '人物 01', x: 4.3, y: 3.4 },
    { id: 2, type: 'prop', name: '道具 / 桌子', x: 8.5, y: 4.2 }
  ],
  lights: [
    { id: 'light-key', type: 'spot', name: '主光 · 600D', x: 3.0, y: 2.0, a: .35, power: 600, temp: 5600, beam: 48, height: 2.6, pitch: 30, on: true },
    { id: 'light-rim', type: 'spot', name: '轮廓光 · 300X', x: 8.8, y: 2.0, a: 2.55, power: 300, temp: 3200, beam: 38, height: 2.6, pitch: 30, on: true }
  ],
  measurements: []
};
let zoom = 1, tool = 'select', selected = 'camera', drag = null, measureStart = null;
window.framePlanState = state;
const colors = { person: '#ec9650', prop: '#8b77d2' };
const HANDLE_LENGTH = 46, HANDLE_RADIUS = 7, HANDLE_HIT_RADIUS = 14;
const lightColors = { spot: '#f5a623', panel: '#ffe9bb', tube: '#8cb5ff', window: '#91d8ff', ring: '#ffae72' };

const fov = () => 2 * Math.atan(state.camera.sensor / (2 * state.camera.focal)) * 180 / Math.PI;
function fit({ width, height } = canvas.getBoundingClientRect()) {
  const scale = Math.min(width / (state.room.w + 2), height / (state.room.h + 2)) * zoom;
  return { s: scale, ox: (width - state.room.w * scale) / 2, oy: (height - state.room.h * scale) / 2 };
}
function toWorld(x, y) { const b = fit(); return { x: (x - b.ox) / b.s, y: (y - b.oy) / b.s }; }
function toScreen(x, y) { const b = fit(); return { x: b.ox + x * b.s, y: b.oy + y * b.s }; }
function pointer(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function rayHit(o, dir) { let best = 1e9; for (const w of state.walls) { const sx = w.x2 - w.x1, sy = w.y2 - w.y1, den = dir.x * sy - dir.y * sx; if (Math.abs(den) < 1e-6) continue; const t = ((w.x1 - o.x) * sy - (w.y1 - o.y) * sx) / den, u = ((w.x1 - o.x) * dir.y - (w.y1 - o.y) * dir.x) / den; if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t); } return best < 1e9 ? best : 20; }
function tempColor(kelvin) { const t = Math.max(2700, Math.min(10000, kelvin)); const n = (t - 2700) / 7300; return `rgb(${Math.round(255 - n * 30)},${Math.round(146 + n * 80)},${Math.round(70 + n * 160)})`; }

function lightMount(light) {
  const value = (raw, fallback, min, max) => {
    const n = raw === undefined || raw === null || raw === '' ? fallback : Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  return { height: value(light.height, 2.6, 0, 30), pitch: value(light.pitch, 30, -90, 90) };
}
function lightPose(light, center = { x: 0, y: 0 }) {
  const { height, pitch } = lightMount(light);
  const radians = pitch * Math.PI / 180;
  const position = { x: light.x - center.x, y: height, z: light.y - center.y };
  // Plan x/y maps to Three.js x/z. Positive pitch points below the horizon.
  const direction = { x: Math.cos(light.a) * Math.cos(radians), y: -Math.sin(radians), z: Math.sin(light.a) * Math.cos(radians) };
  return { position, target: { x: position.x + direction.x, y: position.y + direction.y, z: position.z + direction.z } };
}
window.framePlanLightPose = lightPose;

// Both drawing and hit testing use CSS pixels, independent of room size/zoom.
function rotationHandleAt(p) {
  let nearest = null, distance = HANDLE_HIT_RADIUS;
  for (const entry of [{ id: 'camera', object: state.camera }, ...state.lights.map(l => ({ id: l.id, object: l }))]) {
    const center = toScreen(entry.object.x, entry.object.y);
    const x = center.x + Math.cos(entry.object.a) * HANDLE_LENGTH;
    const y = center.y + Math.sin(entry.object.a) * HANDLE_LENGTH;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < distance) { nearest = entry.id; distance = d; }
  }
  return nearest;
}
function drawRotationHandle(b, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 2 / b.s;
  ctx.beginPath(); ctx.moveTo(15 / b.s, 0); ctx.lineTo(HANDLE_LENGTH / b.s, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(HANDLE_LENGTH / b.s, 0, HANDLE_RADIUS / b.s, 0, Math.PI * 2);
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(HANDLE_LENGTH / b.s, 0, 2 / b.s, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
}
function drawLights(b) {
  for (const l of state.lights) {
    const range = Math.min(5.6, 1.8 + l.power / 190);
    const beam = l.beam * Math.PI / 180;
    const color = l.on ? lightColors[l.type] : '#9299a4';
    ctx.save(); ctx.globalAlpha = l.on ? .18 : .035; ctx.fillStyle = tempColor(l.temp);
    ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.arc(l.x, l.y, range, l.a - beam / 2, l.a + beam / 2); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.a);
    if (selected === l.id) {
      ctx.strokeStyle = color; ctx.lineWidth = 1.5 / b.s;
      ctx.beginPath(); ctx.arc(0, 0, 17 / b.s, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2 / b.s;
    ctx.beginPath(); ctx.moveTo(13 / b.s, 0); ctx.lineTo(4 / b.s, -7 / b.s); ctx.lineTo(-7 / b.s, -7 / b.s); ctx.lineTo(-7 / b.s, 7 / b.s); ctx.lineTo(4 / b.s, 7 / b.s); ctx.closePath(); ctx.fill(); ctx.stroke();
    drawRotationHandle(b, color); ctx.restore();
  }
}

function drawPlanLabels(view, theme) {
  const background = theme.getPropertyValue('--surface').trim() || '#fff';
  const border = theme.getPropertyValue('--line').trim() || '#deddd8';
  const ink = theme.getPropertyValue('--ink').trim() || '#292b2f';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  function label(text, x, y) {
    const width = Math.ceil(ctx.measureText(text).width) + 14;
    ctx.fillStyle = background;
    ctx.strokeStyle = border;
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - 11, width, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(text, x, y);
  }
  for (const light of state.lights) {
    const { height, pitch } = lightMount(light);
    const tilt = pitch > 0 ? '俯' : pitch < 0 ? '仰' : '水平';
    label(`${height.toFixed(1)} m · ${tilt} ${Math.abs(pitch)}°`,
      view.ox + light.x * view.s, view.oy + light.y * view.s - 31);
  }
  for (const { x1, y1, x2, y2 } of state.measurements) {
    const distance = Math.hypot(x2 - x1, y2 - y1);
    label(`${distance.toFixed(2)} m`, view.ox + (x1 + x2) * view.s / 2, view.oy + (y1 + y2) * view.s / 2 - 16);
  }
}

function drawPlan() {
  const { width, height } = canvas.getBoundingClientRect();
  if (width <= 0 || height <= 0) return;
  // Size the bitmap in device pixels and keep drawing and pointer coordinates in CSS pixels.
  const density = Math.min(window.devicePixelRatio || 1, 8192 / Math.max(width, height), Math.sqrt(16777216 / (width * height)));
  const pixelWidth = Math.max(1, Math.round(width * density));
  const pixelHeight = Math.max(1, Math.round(height * density));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const b = fit({ width, height });
  const theme = getComputedStyle(document.body);
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  ctx.save();
  ctx.fillStyle = theme.getPropertyValue('--canvas').trim() || '#eeede8';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(b.ox, b.oy);
  ctx.scale(b.s, b.s);
  ctx.fillStyle = theme.getPropertyValue('--surface').trim() || '#f8f7f2'; ctx.fillRect(0, 0, state.room.w, state.room.h);
  ctx.strokeStyle = theme.getPropertyValue('--grid').trim() || '#deddd7'; ctx.lineWidth = 1 / b.s; for (let x = 1; x < state.room.w; x++) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, state.room.h); ctx.stroke(); } for (let y = 1; y < state.room.h; y++) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(state.room.w, y); ctx.stroke(); }
  ctx.strokeStyle = theme.getPropertyValue('--ink').trim() || '#292b2f'; ctx.lineWidth = 6 / b.s; ctx.lineCap = 'square'; for (const w of state.walls) { ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); }
  drawLights(b);
  const c = state.camera, ang = fov() * Math.PI / 180; ctx.fillStyle = '#dce6ff'; ctx.globalAlpha = .35; ctx.beginPath(); ctx.moveTo(c.x, c.y); for (const sign of [-1, 1]) { const d = { x: Math.cos(c.a + sign * ang / 2), y: Math.sin(c.a + sign * ang / 2) }, len = rayHit(c, d); ctx.lineTo(c.x + d.x * len, c.y + d.y * len); } ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  for (const sign of [-1, 1]) { const d = { x: Math.cos(c.a + sign * ang / 2), y: Math.sin(c.a + sign * ang / 2) }, len = rayHit(c, d); ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + d.x * len, c.y + d.y * len); ctx.strokeStyle = '#7d9ee8'; ctx.lineWidth = 1.5 / b.s; ctx.setLineDash([5 / b.s, 4 / b.s]); ctx.stroke(); ctx.setLineDash([]); }
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a); ctx.fillStyle = '#2d65dc'; ctx.beginPath(); ctx.moveTo(13 / b.s, 0); ctx.lineTo(-8 / b.s, -8 / b.s); ctx.lineTo(-8 / b.s, 8 / b.s); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 4 / b.s, 0, Math.PI * 2); ctx.fill(); drawRotationHandle(b, '#2d65dc'); ctx.restore();
  for (const o of state.objects) { ctx.fillStyle = colors[o.type]; ctx.beginPath(); ctx.arc(o.x, o.y, 10 / b.s, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `${10 / b.s}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.type === 'person' ? 'P' : '◆', o.x, o.y); }
  ctx.strokeStyle = '#e38e35';
  ctx.lineWidth = 1.5 / b.s;
  ctx.setLineDash([3 / b.s, 3 / b.s]);
  for (const m of state.measurements) {
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  ctx.restore();
  drawPlanLabels(b, theme);
  ctx.restore();
}

function draw() {
  drawPlan();
  updateInspector();
  renderList();
  window.framePlanSelection = selected;
  window.dispatchEvent(new CustomEvent('frameplan:update'));
}

function updateInspector() {
  document.querySelector('#fov').textContent = fov().toFixed(1) + '°';
  document.querySelector('#viewWidth').textContent = (2 * 5 * Math.tan(fov() * Math.PI / 360)).toFixed(1) + 'm';
  document.querySelector('#zoomLabel').textContent = Math.round(zoom * 100) + '%';
  const person = state.objects.find(o => o.id === selected && o.type === 'person');
  const light = state.lights.find(l => l.id === selected);
  document.querySelector('#lightSelectionName').textContent = light ? `正在调整：${light.name}` : '未选中灯光：以下参数用于添加新灯';
  if (light) {
    const mount = lightMount(light);
    const fields = { lightType: light.type, lightPower: light.power, lightTemp: light.temp, lightBeam: light.beam,
      lightHeight: mount.height, lightHeightRange: mount.height, lightPitch: mount.pitch, lightPitchRange: mount.pitch };
    for (const [id, value] of Object.entries(fields)) {
      const input = document.querySelector(`#${id}`);
      // Preserve an unfinished number such as "2." while the user is typing.
      if (document.activeElement !== input) input.value = value;
    }
  }
  document.querySelector('#previewName').textContent = person ? person.name : '选择人物查看补光';
  const active = state.lights.filter(l => l.on), power = active.reduce((sum, l) => sum + l.power, 0);
  document.querySelector('#lightCount').textContent = `${active.length} 盏灯`;
  document.querySelector('#totalPower').textContent = `${power} W`;
  document.querySelector('#faceFill').textContent = person ? `${Math.min(100, Math.round(active.length * 22 + power / 90))}%` : '—';
  document.querySelector('#hairRim').textContent = person ? `${Math.min(100, Math.round(active.filter(l => l.type === 'spot').length * 27 + power / 120))}%` : '—';
}

function renderList() { const list = document.querySelector('#objectList'); const rows = [`<div class="object-row ${selected === 'camera' ? 'selected' : ''}" data-id="camera"><i class="obj-dot camera"></i>主相机<small>${state.camera.focal}mm</small></div>`]; state.objects.forEach(o => rows.push(`<div class="object-row ${selected === o.id ? 'selected' : ''}" data-id="${o.id}"><i class="obj-dot"></i>${o.name}<small>${o.x.toFixed(1)}, ${o.y.toFixed(1)}</small></div>`)); state.lights.forEach(l => rows.push(`<div class="object-row ${selected === l.id ? 'selected' : ''}" data-id="${l.id}"><i class="obj-dot light-dot ${l.on ? '' : 'off'}"></i>${l.name}<small>${l.power}W · ${l.temp}K</small></div>`)); list.innerHTML = rows.join(''); list.querySelectorAll('.object-row').forEach(r => r.onclick = () => { selected = r.dataset.id === 'camera' ? 'camera' : (state.lights.some(l => l.id === r.dataset.id) ? r.dataset.id : Number(r.dataset.id)); draw(); }); }
function resizeRoom(axis, value) { const next = Number(value); if (!Number.isFinite(next) || next <= 0) return; const ratio = next / state.room[axis]; state.walls.forEach(w => axis === 'w' ? (w.x1 *= ratio, w.x2 *= ratio) : (w.y1 *= ratio, w.y2 *= ratio)); state.room[axis] = next; draw(); }

canvas.addEventListener('pointerdown', e => { const p = pointer(e), w = toWorld(p.x, p.y); if (tool === 'measure') { if (!measureStart) measureStart = w; else { state.measurements.push({ x1: measureStart.x, y1: measureStart.y, x2: w.x, y2: w.y }); measureStart = null; draw(); } return; } if (['person', 'prop', 'light'].includes(tool)) { if (tool === 'light') { const type = document.querySelector('#lightType').value; const names = { spot: '聚光灯', panel: '面光源', tube: '条形灯', window: '窗光', ring: '环形灯' }; const mount = lightMount({ height: document.querySelector('#lightHeight').value, pitch: document.querySelector('#lightPitch').value }); const light = { id: `light-${Date.now()}`, type, name: `新${names[type]}`, x: w.x, y: w.y, a: -Math.PI / 2, power: Number(document.querySelector('#lightPower').value) || 300, temp: Number(document.querySelector('#lightTemp').value) || 5600, beam: Number(document.querySelector('#lightBeam').value) || 45, ...mount, on: true }; state.lights.push(light); selected = light.id; } else state.objects.push({ id: Date.now(), type: tool, name: tool === 'person' ? `人物 ${String(state.objects.filter(x => x.type === 'person').length + 1).padStart(2, '0')}` : '新物品', x: w.x, y: w.y }); tool = 'select'; document.querySelectorAll('.tool').forEach(x => x.classList.toggle('active', x.dataset.tool === 'select')); draw(); return; }
  const rotationTarget = rotationHandleAt(p);
  if (rotationTarget !== null) {
    selected = rotationTarget; drag = { rotate: rotationTarget };
    canvas.style.cursor = 'grabbing'; canvas.setPointerCapture(e.pointerId); draw(); return;
  }
  let hit = null;
  if (Math.hypot(w.x - state.camera.x, w.y - state.camera.y) < .55) hit = 'camera';
  else {
    for (const o of state.objects) if (Math.hypot(w.x - o.x, w.y - o.y) < .5) hit = o.id;
    for (const l of state.lights) if (Math.hypot(w.x - l.x, w.y - l.y) < .55) hit = l.id;
  }
  if (hit !== null) {
    selected = hit;
    const o = hit === 'camera' ? state.camera : (state.lights.find(l => l.id === hit) || state.objects.find(o => o.id === hit));
    drag = { hit, dx: w.x - o.x, dy: w.y - o.y };
    canvas.setPointerCapture(e.pointerId); draw();
  }
});
canvas.addEventListener('pointermove', e => {
  const p = pointer(e), w = toWorld(p.x, p.y);
  document.querySelector('#coords').textContent = `X ${w.x.toFixed(1)}m　Y ${w.y.toFixed(1)}m`;
  if (!drag) {
    const rotationTarget = rotationHandleAt(p);
    canvas.style.cursor = rotationTarget !== null ? 'grab' : 'default';
    canvas.title = rotationTarget !== null ? '拖动圆形手柄旋转方向' : '拖动设备本体移动位置';
    return;
  }
  if (drag.rotate !== undefined) {
    const o = drag.rotate === 'camera' ? state.camera : state.lights.find(l => l.id === drag.rotate);
    if (o && Math.hypot(w.x - o.x, w.y - o.y) > 1e-6) o.a = Math.atan2(w.y - o.y, w.x - o.x);
    draw(); return;
  }
  const o = drag.hit === 'camera' ? state.camera : (state.lights.find(l => l.id === drag.hit) || state.objects.find(x => x.id === drag.hit));
  if (!o) return;
  o.x = Math.max(.2, Math.min(state.room.w - .2, w.x - drag.dx));
  o.y = Math.max(.2, Math.min(state.room.h - .2, w.y - drag.dy)); draw();
});
function stopDrag() { drag = null; canvas.style.cursor = 'default'; }
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, stopDrag);
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(.65, Math.min(1.8, zoom * (e.deltaY < 0 ? 1.1 : .9))); draw(); }, { passive: false });

document.querySelector('#focal').oninput = e => { state.camera.focal = +e.target.value || 35; draw(); }; document.querySelector('#roomW').oninput = e => resizeRoom('w', e.target.value); document.querySelector('#roomH').oninput = e => resizeRoom('h', e.target.value);
document.querySelectorAll('[data-sensor]').forEach(b => b.onclick = () => { state.camera.sensor = +b.dataset.sensor; document.querySelectorAll('[data-sensor]').forEach(x => x.classList.toggle('selected', x === b)); draw(); });
document.querySelectorAll('.tool').forEach(b => b.onclick = () => { tool = b.dataset.tool; document.querySelectorAll('.tool').forEach(x => x.classList.toggle('active', x === b)); if (tool === 'measure') measureStart = null; });
document.querySelectorAll('.theme-btn').forEach(b => b.onclick = () => { document.body.dataset.theme = b.dataset.theme === 'dark' ? 'dark' : ''; document.querySelectorAll('.theme-btn').forEach(x => x.classList.toggle('active', x === b)); draw(); });

const previewCard = document.querySelector('#previewCard');
const previewBody = document.querySelector('#previewBody');
const previewHandle = document.querySelector('#previewDragHandle');
const collapsePreviewButton = document.querySelector('#collapsePreview');
const expandPreviewButton = document.querySelector('#expandPreview');
let previewDrag = null;

function placePreview(x, y) {
  const { clientWidth, clientHeight } = document.documentElement;
  const { width, height } = previewCard.getBoundingClientRect();
  const clamp = (value, max) => Math.max(8, Math.min(value, max - 8));
  previewCard.style.setProperty('--preview-x', `${clamp(x, clientWidth - width)}px`);
  previewCard.style.setProperty('--preview-y', `${clamp(y, clientHeight - height)}px`);
  previewCard.classList.add('positioned');
}

function keepPreviewInView() {
  if (previewCard.classList.contains('expanded') || !previewCard.classList.contains('positioned')) return;
  const { left, top } = previewCard.getBoundingClientRect();
  placePreview(left, top);
}

function setPreviewCollapsed(collapsed) {
  previewBody.hidden = collapsed;
  collapsePreviewButton.textContent = collapsed ? '展开' : '收起';
  collapsePreviewButton.title = collapsed ? '展开人物预览浮窗' : '收起人物预览浮窗';
  collapsePreviewButton.setAttribute('aria-expanded', String(!collapsed));
  keepPreviewInView();
}

function setPreviewExpanded(expanded) {
  previewCard.classList.toggle('expanded', expanded);
  expandPreviewButton.textContent = expanded ? '还原' : '放大';
  expandPreviewButton.title = expanded ? '还原为小浮窗' : '放大人物预览';
  expandPreviewButton.setAttribute('aria-expanded', String(expanded));
  collapsePreviewButton.hidden = expanded;
  previewHandle.disabled = expanded;
  if (expanded) setPreviewCollapsed(false);
  keepPreviewInView();
}

collapsePreviewButton.addEventListener('click', () => setPreviewCollapsed(!previewBody.hidden));
expandPreviewButton.addEventListener('click', () => setPreviewExpanded(!previewCard.classList.contains('expanded')));
previewHandle.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary) return;
  const { left, top } = previewCard.getBoundingClientRect();
  previewDrag = { id: event.pointerId, offsetX: event.clientX - left, offsetY: event.clientY - top };
  previewHandle.setPointerCapture(event.pointerId);
  previewCard.classList.add('dragging');
});
previewHandle.addEventListener('pointermove', event => {
  if (previewDrag?.id !== event.pointerId) return;
  placePreview(event.clientX - previewDrag.offsetX, event.clientY - previewDrag.offsetY);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  previewHandle.addEventListener(type, event => {
    if (previewDrag?.id !== event.pointerId) return;
    previewDrag = null;
    previewCard.classList.remove('dragging');
  });
}
const previewArrowSteps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
previewHandle.addEventListener('keydown', event => {
  const step = previewArrowSteps[event.key];
  if (!step) return;
  event.preventDefault();
  const { left, top } = previewCard.getBoundingClientRect();
  placePreview(left + step[0] * 16, top + step[1] * 16);
});
window.addEventListener('resize', keepPreviewInView);

document.querySelectorAll('.mode').forEach(b => b.onclick = () => {
  document.querySelectorAll('.mode').forEach(x => x.classList.toggle('active', x === b));
  const shouldExpand = b.textContent.trim() === '预览';
  if (previewCard.classList.contains('expanded') !== shouldExpand) setPreviewExpanded(shouldExpand);
});
document.querySelector('#allLights').onclick = () => { const next = state.lights.some(l => !l.on); state.lights.forEach(l => l.on = next); draw(); };
function updateSelectedLight(field, value) { const light = state.lights.find(l => l.id === selected); if (!light) return; light[field] = field === 'type' ? value : Number(value); draw(); }
document.querySelector('#lightType').onchange = e => updateSelectedLight('type', e.target.value); document.querySelector('#lightPower').oninput = e => updateSelectedLight('power', e.target.value); document.querySelector('#lightTemp').oninput = e => updateSelectedLight('temp', e.target.value); document.querySelector('#lightBeam').oninput = e => updateSelectedLight('beam', e.target.value);
function updateLightMount(field, raw) {
  if (String(raw).trim() === '' || !Number.isFinite(Number(raw))) return;
  const value = Math.max(field === 'height' ? 0 : -90, Math.min(field === 'height' ? 30 : 90, Number(raw)));
  const light = state.lights.find(l => l.id === selected);
  if (light) light[field] = value;
  const ids = field === 'height' ? ['lightHeight', 'lightHeightRange'] : ['lightPitch', 'lightPitchRange'];
  for (const id of ids) {
    const input = document.querySelector(`#${id}`);
    if (document.activeElement !== input || Number(input.value) !== value) input.value = value;
  }
  draw();
}
for (const [field, ids] of Object.entries({ height: ['lightHeight', 'lightHeightRange'], pitch: ['lightPitch', 'lightPitchRange'] })) {
  for (const id of ids) {
    const input = document.querySelector(`#${id}`);
    input.oninput = e => updateLightMount(field, e.target.value);
    input.onchange = e => { updateLightMount(field, e.target.value); if (String(e.target.value).trim() !== '') e.target.value = lightMount({ [field]: e.target.value })[field]; };
  }
}
document.querySelector('#clearObjects').onclick = () => { state.objects = []; draw(); }; document.querySelector('#deleteSelected').onclick = () => { if (selected !== 'camera') { state.objects = state.objects.filter(o => o.id !== selected); state.lights = state.lights.filter(l => l.id !== selected); selected = 'camera'; draw(); } }; document.querySelector('#resetBtn').onclick = () => location.reload();
document.querySelector('#saveBtn').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })); a.download = 'frameplan-scene.json'; a.click(); };
document.querySelector('#loadBtn').onclick = () => document.querySelector('#jsonFile').click(); document.querySelector('#jsonFile').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { Object.assign(state, JSON.parse(r.result)); state.lights.forEach(l => Object.assign(l, lightMount(l))); draw(); }; r.readAsText(f); };
document.querySelector('#importBtn').onclick = () => document.querySelector('#svgFile').click(); document.querySelector('#svgFile').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { const doc = new DOMParser().parseFromString(r.result, 'image/svg+xml'), els = [...doc.querySelectorAll('line,rect,polyline,polygon')]; state.walls = els.flatMap(el => { if (el.tagName === 'line') return [{ x1: +el.getAttribute('x1') || 0, y1: +el.getAttribute('y1') || 0, x2: +el.getAttribute('x2') || 0, y2: +el.getAttribute('y2') || 0 }]; const b = el.getBBox(); return [{ x1: b.x, y1: b.y, x2: b.x + b.width, y2: b.y }, { x1: b.x + b.width, y1: b.y, x2: b.x + b.width, y2: b.y + b.height }, { x1: b.x + b.width, y1: b.y + b.height, x2: b.x, y2: b.y + b.height }, { x1: b.x, y1: b.y + b.height, x2: b.x, y2: b.y }]; }); draw(); }; r.readAsText(f); };
function watchDisplayDensity() {
  const query = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`);
  query?.addEventListener('change', () => {
    drawPlan();
    watchDisplayDensity();
  }, { once: true });
}

window.addEventListener('resize', drawPlan);
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(drawPlan).observe(canvas.parentElement);
watchDisplayDensity();
draw();
