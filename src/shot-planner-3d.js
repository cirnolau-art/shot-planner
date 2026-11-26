import * as THREE from 'three';

const canvas = document.querySelector('#preview3d');
const status = document.querySelector('#previewStatus');

function showPreviewError(message, error) {
  if (canvas) canvas.dataset.state = 'error';
  if (status) { status.hidden = false; status.textContent = message; }
  console.error('FramePlan preview:', error);
}

function startPreview() {
  if (!canvas || !window.framePlanState) throw new Error('Scene is not ready');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#151b24');
  const camera = new THREE.PerspectiveCamera(28, 1, .1, 100);
  const target = new THREE.Vector3(0, 1.25, 0);
  const mannequin = new THREE.Group();
  scene.add(mannequin);
  const skin = new THREE.MeshStandardMaterial({ color: '#c88d70', roughness: .68 });
  const shirt = new THREE.MeshStandardMaterial({ color: '#35475b', roughness: .85 });
  const hair = new THREE.MeshStandardMaterial({ color: '#17151a', roughness: .55 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(.48, 32, 20), skin);
  head.position.y = 1.75; head.scale.set(.86, 1.08, .9); mannequin.add(head);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.18, .2, .28, 20), skin);
  neck.position.y = 1.28; mannequin.add(neck);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.52, 1.05, 8, 20), shirt);
  torso.position.y = .55; torso.scale.set(1.05, 1, .62); mannequin.add(torso);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(.53, 32, 18, 0, Math.PI * 2, 0, Math.PI * .45), hair);
  hairCap.position.set(0, 1.84, -.02); hairCap.scale.set(.94, 1.05, .97); mannequin.add(hairCap);
  // The back hair stays behind the face instead of wrapping across the front.
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(.54, 28, 16), hair);
  hairBack.position.set(0, 1.72, -.29); hairBack.scale.set(.92, 1.05, .47); mannequin.add(hairBack);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(.08, 16, 12), skin);
  nose.scale.set(.65, 1, 1.2); nose.position.set(0, 1.73, .4); mannequin.add(nose);
  const eyes = new THREE.MeshStandardMaterial({ color: '#27232a', roughness: .8 });
  for (const x of [-.14, .14]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 8), eyes);
    eye.position.set(x, 1.86, .38); mannequin.add(eye);
  }
  // Low studio ambient light makes an unlit model visible without hiding the rig.
  scene.add(new THREE.HemisphereLight('#b8c8df', '#34303a', 1.2));
  const rig = new THREE.Group(); scene.add(rig);
  let previewPersonId = null, lastLights = '', orbitPointer = null, frame = null;
  const orbit = { theta: .18, phi: 1.43, radius: 5.4 };
  const tempColor = k => {
    const n = Math.max(0, Math.min(1, (k - 2700) / 7300));
    return new THREE.Color(`rgb(${Math.round(255 - n * 30)},${Math.round(146 + n * 80)},${Math.round(70 + n * 160)})`);
  };
  function render() {
    frame = null;
    try {
      camera.position.set(Math.sin(orbit.phi) * Math.sin(orbit.theta) * orbit.radius,
        Math.cos(orbit.phi) * orbit.radius + 1.25,
        Math.sin(orbit.phi) * Math.cos(orbit.theta) * orbit.radius);
      camera.lookAt(target); renderer.render(scene, camera);
      canvas.dataset.state = 'ready'; status.hidden = true;
    } catch (error) { showPreviewError('3D 渲染失败，请刷新页面重试。', error); }
  }
  function requestRender() { if (frame === null) frame = requestAnimationFrame(render); }
  function syncLights() {
    const data = window.framePlanState;
    const people = (data.objects || []).filter(o => o.type === 'person');
    const person = people.find(o => o.id === window.framePlanSelection) || people.find(o => o.id === previewPersonId) || people[0];
    previewPersonId = person?.id ?? null;
    document.querySelector('#previewName').textContent = person ? `${person.name} · 3D 预览` : '基础人物 · 3D 预览';
    const center = person || { x: data.room.w / 2, y: data.room.h / 2 };
    const key = JSON.stringify([center.x, center.y, data.lights]);
    if (key !== lastLights) {
      lastLights = key;
      for (const object of [...rig.children]) { rig.remove(object); object.dispose?.(); }
      for (const item of data.lights || []) {
        if (!item.on) continue;
        // Preview intensity is illustrative; wattage alone is not photometric data.
        const light = new THREE.SpotLight(tempColor(item.temp), Math.max(0, item.power) / 6,
          30, THREE.MathUtils.degToRad(Math.max(5, Math.min(178, item.beam)) / 2), .65, 2);
        const pose = window.framePlanLightPose(item, center);
        light.position.set(pose.position.x, pose.position.y, pose.position.z);
        const aim = new THREE.Object3D();
        aim.position.set(pose.target.x, pose.target.y, pose.target.z);
        light.target = aim; rig.add(aim, light);
      }
    }
    requestRender();
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height;
    camera.updateProjectionMatrix(); requestRender();
  }
  canvas.addEventListener('pointerdown', e => { orbitPointer = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!orbitPointer) return;
    orbit.theta -= (e.clientX - orbitPointer.x) * .012;
    orbit.phi = Math.max(.72, Math.min(1.85, orbit.phi + (e.clientY - orbitPointer.y) * .008));
    orbitPointer = { x: e.clientX, y: e.clientY }; requestRender();
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, () => { orbitPointer = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); orbit.radius = Math.max(3, Math.min(8, orbit.radius + e.deltaY * .003)); requestRender(); }, { passive: false });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); showPreviewError('WebGL 图形上下文已丢失，请刷新页面恢复预览。', 'context lost'); });
  canvas.addEventListener('webglcontextrestored', () => { resize(); syncLights(); });
  window.addEventListener('frameplan:update', syncLights);
  window.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(canvas.parentElement);
  syncLights(); resize();
}

try { startPreview(); }
catch (error) { showPreviewError('无法启动 3D 预览。请使用支持 WebGL 2 的浏览器，并检查硬件加速设置。', error); }
