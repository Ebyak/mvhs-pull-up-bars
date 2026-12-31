// 3D scene of the proposal: turn the view, drag either set of bars, turn it by 90 degrees.
// Site metres: X along the walkway toward the track, Y toward the field, Z up.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const $ = id => document.getElementById(id), stage = $('stage'), cv = $('cv');
const V = (x, y, z = 0) => new THREE.Vector3(x, z, -y);
const D = {mean: {"gravel": [0.11152, 0.10348, 0.09537], "asphalt": [0.07037, 0.07014, 0.06741], "mulch": [0.16446, 0.11546, 0.09441], "grass": [0.04369, 0.07394, 0.01405]}};
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

// ------------------------------------------------------------ renderer and light
const R = new THREE.WebGLRenderer({canvas: cv, antialias: true});
R.toneMapping = THREE.NoToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.setClearColor(0x2a2c2e);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, .08, 600);
const orb = new OrbitControls(cam, cv);
Object.assign(orb, {enableDamping: true, dampingFactor: .09, maxPolarAngle: Math.PI * .485, minDistance: 3, maxDistance: 38, zoomSpeed: .8, rotateSpeed: .7, enablePan: true, screenSpacePanning: false, panSpeed: 1.4, enableZoom: false});
cv.style.touchAction = 'pan-y'; // one finger up or down still scrolls the page
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b6b0, 2.75));
const sun = new THREE.DirectionalLight(0xfff6ea, 1.15), sd = V(Math.cos(.84) * Math.cos(.75), Math.sin(.84) * Math.cos(.75), Math.sin(.75));
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow, {radius: 5, bias: -.0004, normalBias: .02, intensity: .8});
Object.assign(sun.shadow.camera, {left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90}); scene.add(sun, sun.target);

const TL = new THREE.TextureLoader(), aniso = Math.min(8, R.capabilities.getMaxAnisotropy()), GL = new GLTFLoader();
let total = 0, done = 0; const tick = () => { $('bar').style.width = 100 * ++done / total + '%'; };
function tex(n, {rep = true, flip = false} = {}) {
  total++; return new Promise((ok, no) => TL.load((window.__ASSETS || {})['tex/' + n] || 'tex/' + n, t => { t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.flipY = flip; tick(); ok(t); }, undefined, no));
}
async function glb(n) { total++; const g = await GL.parseAsync(Uint8Array.from(atob(window.__GLB[n]), c => c.charCodeAt(0)).buffer, ''); tick(); return g.scene; }

// ------------------------------------------------------------ ground: photo colour map x tiling photo detail
function groundMat(macro, det, mean) {
  const m = new THREE.MeshStandardMaterial({...(macro.isTexture ? {map: macro} : {color: macro}), roughness: 1, metalness: 0, envMapIntensity: 0});
  m.onBeforeCompile = s => {
    s.uniforms.tD = {value: det}; s.uniforms.uMean = {value: new THREE.Vector3(...mean)};
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=(modelMatrix*vec4(position,1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vG; uniform sampler2D tD; uniform vec3 uMean;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`)
     .replace('#include <map_fragment>', `#include <map_fragment>
vec2 g=vG/2.56; vec3 a=texture2D(tD,g).rgb, b=texture2D(tD,mat2(.8,.6,-.6,.8)*g*.93+.37).rgb;
float k=smoothstep(.42,.58,ns(vG*.55)); diffuseColor.rgb*=mix(a,b,k)/uMean;`);
  };
  return m;
}


const dome = new THREE.Mesh(new THREE.SphereGeometry(140, 96, 40, 0, Math.PI * 2, 0, Math.PI * 100 / 180), new THREE.MeshBasicMaterial({side: THREE.BackSide})); dome.position.copy(V(22, 3, 1.6)); scene.add(dome);

// ------------------------------------------------------------ the two sets of bars
// the three spots: 1 where the gravel tables are, 2 by the track fence, 3 beside the courts
const SPOTS = {1: [{x: -10.5, y: 4.36, r: 90}, {x: -10.1, y: 11.542, r: 0}], 2: [{x: 32.5, y: 4.36, r: 90}, {x: 32.5, y: 11.542, r: 0}], 3: [{x: -18.45, y: -10.35, r: 90}, {x: -23.5, y: -9.3, r: 90}]};
let spot = SPOTS[window.__spot] ? +window.__spot : 1, START = SPOTS[spot]; const gone = []; // what has to leave for spot 1
const sets = [{L: 10.656, W: 5.716, top: 2.7}, {L: 4.974, W: 3.708, top: 1.6}].map((o, i) => ({...o, ...START[i], g: new THREE.Group(), a: START[i].r}));
const mats = {}, bins = [], picks = []; let sel = null, moved = false, dirty = 3, fly = null, site;
const YARD = [-13.4, 36.95, -1.05, 14.15]; // the gravel, inside its edges
const TABLES = [[-1.75, 6.1, 0], [-8.6, 9.1, 1], [-8.6, 6.1, 1]].map(([x, y, r]) => [x, -1.1 + (y + 1.1) * 1.0775, r ? .86 : 1.2, r ? 1.2 : .86]);
const BED = (x, y) => x > -25.6 && x < -15.05 && y > (x > -22.6 && x < -18.3 ? -15.95 : x < -23 ? -12.45 : -18.1) && y < (x < -20 ? -4.45 + (x + 20) * .357 : -4.45 + (x + 20) * .24); // planting bed past the last court, without the cobbles and the concrete
const half = o => o.r % 180 ? [o.W / 2, o.L / 2] : [o.L / 2, o.W / 2];
function fits(o, x, y) {
  const [a, b] = half(o), e = .01, apart = (cx, cy, ha, hb) => Math.abs(x - cx) > a + ha - e || Math.abs(y - cy) > b + hb - e, n = sets[1 - sets.indexOf(o)];
  if (!apart(n.x, n.y, ...half(n))) return false;
  if (spot === 3) return [-1, 0, 1].every(i => [-1, 0, 1].every(j => BED(x + a * i, y + b * j)));
  return x - a > YARD[0] && x + a < YARD[1] && y - b > YARD[2] && y + b < YARD[3] && TABLES.every((t, i) => spot === 1 && i || apart(...t));
}
function put() {
  for (const o of sets) { o.g.position.copy(V(o.x, o.y, .012)); o.g.rotation.y = o.a * Math.PI / 180; }
  const m = V((sets[0].x + sets[1].x) / 2, (sets[0].y + sets[1].y) / 2); sun.target.position.copy(m); sun.position.copy(m).addScaledVector(sd, 40); sun.target.updateMatrixWorld();
  for (const b of bins) { const {x, y} = b.userData, inn = sets.some(o => { const [a, c] = half(o); return Math.abs(x - o.x) < a + .35 && Math.abs(y - o.y) < c + .35; }); b.position.x = inn ? (x > 35.4 ? 36.55 : 36.5) - x : 0; b.position.z = inn && x > 35.4 ? -.15 : 0; }
  $('reset').hidden = !(moved = sets.some((o, i) => o.x !== START[i].x || o.y !== START[i].y || o.r !== START[i].r)); dirty = 3;
}
function turn(o) { // quarter turn; if it does not fit here, slide to the nearest free place
  const r0 = o.r; o.r = (o.r + 90) % 360; let best = null;
  for (let d = 0; d <= 12 && !best; d += .25) for (let i = 0; i < 24; i++) { const t = i * Math.PI / 12, x = o.x + d * Math.cos(t), y = o.y + d * Math.sin(t); if (fits(o, x, y)) { best = [x, y]; break; } }
  if (!best) { o.r = r0; return; } [o.x, o.y] = best; o.to = o.a + 90; if (calm) o.a = o.to = o.r; put();
}
const pick = o => { sel = o; $('turn').hidden = !o; dirty = 3; };

// ------------------------------------------------------------ views
const VIEWS = {
  above: () => { if (spot === 3) return [[-10.4, -.4, 8.6], [-19.9, -10.2, .7], 48]; const [a, b] = sets, mx = a.x * .62 + b.x * .38, my = a.y * .62 + b.y * .38, s = mx > 8 ? -1 : 1, k = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y) / 11); return [[mx + s * 10.2 * k, Math.min(my + 8.8, 19), 6.9 * k], [mx, my - .3, .9], 46]; },
  walk: () => { if (spot === 3) return [[-10.6, -2.6, 1.65], [-19.2, -9.6, 1.2], 58]; const o = sets[0], s = o.x > 14 ? -1 : 1; return [[o.x + s * 10.5, -2.7, 1.65], [o.x, o.y + .4, 1.35], 54]; },
  // standing just behind the table nearest the bars and a step to its side, so the table is in the frame; the turning point is beside the table, so dragging walks around it
  tables: () => { const [a, b] = sets, [tx, ty] = spot === 3 ? [-14.6, 6.55] : TABLES[0]; let x = a.x * .75 + b.x * .25, y = a.y * .75 + b.y * .25; if (Math.hypot(x - tx, y - ty) < 6) [x, y] = [a.x, a.y];
    const d = Math.hypot(x - tx, y - ty), c = (x - tx) / d, n = (y - ty) / d, px = tx - c * 3.2 - n * 1.3, py = ty - n * 3.2 + c * 1.3, l = Math.hypot(x - px, y - py);
    return [[px, py, 1.62], [px + (x - px) / l * 3.2, py + (y - py) / l * 3.2, 1.38], Math.max(40, Math.min(54, 2 * Math.atan(7.5 / l) * 180 / Math.PI))]; },
  under: () => { const o = sets[0], t = o.r * Math.PI / 180, c = Math.cos(t), n = Math.sin(t); return [[o.x - 5.2 * c - .5 * n, o.y - 5.2 * n + .5 * c, 1.6], [o.x + .4 * c, o.y + .4 * n, 1.9], 66]; }
};
const press = k => document.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === k));
function go(k, now) {
  const [p, t, f] = VIEWS[k](), b = {p: V(...p), t: V(...t), f: cam.aspect < 1.1 ? Math.min(80, f * 1.38) : f}; press(k); pick(null);
  if (now || calm) { cam.position.copy(b.p); orb.target.copy(b.t); cam.fov = b.f; cam.updateProjectionMatrix(); orb.update(); dirty = 3; } else fly = {a: {p: cam.position.clone(), t: orb.target.clone(), f: cam.fov}, b, s: performance.now()};
}

// ------------------------------------------------------------ input
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); let grab = null, fingers = 0;
const aim = e => { const r = cv.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ptr, cam); };
const under = () => { const h = ray.intersectObjects(picks, false)[0]; return h ? sets[h.object.userData.set] : null; };
const ground = () => ray.ray.intersectPlane(floor, new THREE.Vector3());
const tip = t => { $('tip').textContent = t || ''; $('tip').classList.toggle('show', !!t); }; let tips = 0;
cv.addEventListener('touchstart', e => { aim(e.touches[0]); if (e.touches.length > 1 || under()) e.preventDefault(); }, {passive: false});
cv.addEventListener('pointerdown', e => {
  fingers++; orb.enableZoom = true; fly = null; aim(e); const o = fingers < 2 && e.button === 0 ? under() : null; pick(o); if (fingers > 1) grab = null;
  if (o) { const h = ground(); if (h) { grab = {o, dx: h.x - o.x, dy: -h.z - o.y}; orb.enabled = false; cv.setPointerCapture(e.pointerId); } }
}, true);
cv.addEventListener('pointermove', e => {
  if (grab) { aim(e); const h = ground(), o = grab.o; if (!h || h.distanceTo(cam.position) > 80) return; const x = h.x - grab.dx, y = -h.z - grab.dy; let hit = false;
    for (let i = 0; i < 8; i++) { const nx = o.x + (x - o.x) / (8 - i), ny = o.y + (y - o.y) / (8 - i); if (fits(o, nx, ny)) { o.x = nx; o.y = ny; hit = true; } else if (fits(o, nx, o.y)) { o.x = nx; hit = true; } else if (fits(o, o.x, ny)) { o.y = ny; hit = true; } }
    if (hit) { if (tips < 2) { tips = 2; tip(); } put(); } return; }
  if (e.pointerType === 'mouse' && !e.buttons) { aim(e); cv.style.cursor = under() ? 'move' : 'grab'; }
});
const up = () => { fingers = Math.max(0, fingers - 1); if (grab || !fingers) { grab = null; orb.enabled = true; dirty = 3; } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('pointerleave', () => { if (!fingers) orb.enableZoom = false; }); // the wheel scrolls the page until the model is clicked
// moving across the site: right button or two fingers; the turning point stays on the site
const keep = () => { const t = orb.target, x = Math.max(-26, Math.min(37, t.x)), z = Math.max(-15, Math.min(17, t.z)); if (x === t.x && z === t.z) return; cam.position.x += x - t.x; cam.position.z += z - t.z; t.x = x; t.z = z; dirty = 2; };
const side = new THREE.Vector3(), ahead = new THREE.Vector3(); let pad = false, wheelAt = -1e4;
function slide(dx, dy) {
  const q = 2 * cam.position.distanceTo(orb.target) * Math.tan(cam.fov * Math.PI / 360) / cv.clientHeight * orb.panSpeed;
  side.setFromMatrixColumn(cam.matrix, 0); ahead.crossVectors(cam.up, side); side.multiplyScalar(dx * q).addScaledVector(ahead, -dy * q);
  cam.position.add(side); orb.target.add(side); keep(); dirty = 3;
}
// a touchpad swipe moves, a pinch or a mouse wheel zooms
cv.addEventListener('wheel', e => {
  if (e.ctrlKey) { orb.enableZoom = true; return; } if (!orb.enableZoom) return;
  if (e.timeStamp - wheelAt > 250) pad = false; wheelAt = e.timeStamp;
  pad = pad || e.deltaMode === 0 && (e.deltaX !== 0 || (e.wheelDeltaY || 0) % 120 !== 0); if (!pad) return;
  e.preventDefault(); e.stopImmediatePropagation(); fly = null; press(); slide(e.deltaX, e.deltaY);
}, {capture: true, passive: false});
cv.addEventListener('keydown', e => { const a = {ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.08], ArrowDown: [0, .08]}[e.key]; if (!a) return; e.preventDefault(); fly = null; const s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(orb.target)); s.theta += a[0]; s.phi = Math.max(.15, Math.min(orb.maxPolarAngle, s.phi + a[1])); cam.position.setFromSpherical(s).add(orb.target); press(); orb.update(); dirty = 3; });
orb.addEventListener('change', () => { dirty = Math.max(dirty, 1); });
orb.addEventListener('start', () => { press(); if (!tips) { tips = 1; setTimeout(() => { if (tips === 1) tip('Now try dragging the bars'); setTimeout(() => { if (tips === 1) tip(); }, 6000); }, 1200); } });
document.querySelectorAll('[data-v]').forEach(b => { b.onclick = () => go(b.dataset.v); });
$('turn').onclick = () => { if (sel) turn(sel); };
const home = () => { sets.forEach((o, i) => { Object.assign(o, START[i]); o.a = o.r; o.to = null; }); put(); go('above'); };
$('reset').onclick = home;
const clear = () => gone.forEach(o => { o.visible = spot !== 1; });
addEventListener('spot', e => { spot = e.detail; START = SPOTS[spot]; clear(); tips = Math.max(tips, 1); tip(); home(); });
const size = () => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = 3; };

// ------------------------------------------------------------ load
const [macro, gr, as, mu, gs, west, pano, chain, perf, grate, cob, sA, sB, sC, sid, shi, wood, rub, s, k, p, dk] = await Promise.all([tex('macro.jpg', {rep: false}), tex('gravel.jpg'), tex('asphalt.jpg'), tex('mulch.jpg'), tex('grass.jpg'), tex('west.webp', {rep: false}), tex('pano.jpg', {flip: true}), tex('chain.webp'), tex('perf.webp'), tex('d_grate.webp', {rep: false}), tex('d_cobble.webp', {rep: false}), tex('shedA.jpg', {rep: false}), tex('shedB.jpg', {rep: false}), tex('shedC.jpg', {rep: false}), tex('siding.jpg'), tex('shingle.jpg'), tex('wood2.jpg'), tex('rubber.jpg'), glb('site.glb'), glb('station.glb'), glb('people.glb'), glb('dips.glb')]);
  // panorama: image column = azimuth from +X towards +Y; rows 90..-10 deg
  { const g = dome.geometry, pos = g.attributes.position, uv = g.attributes.uv; const sg = 96; for (let i = 0; i < pos.count; i++) { const row = Math.floor(i / (sg + 1)), c = i % (sg + 1), th = c / sg; uv.setXY(i, 1 - th, 1 - row / 40); const phi = -th * Math.PI * 2, el = Math.PI / 2 - row / 40 * Math.PI * 100 / 180; pos.setXYZ(i, 140 * Math.cos(el) * Math.cos(-phi), 140 * Math.sin(el), 140 * Math.cos(el) * Math.sin(-phi)); } g.computeBoundingSphere(); dome.material.side = THREE.DoubleSide; pano.wrapS = THREE.RepeatWrapping; dome.material.map = pano; dome.material.needsUpdate = true; }
  { const pm = new THREE.PMREMGenerator(R), es = new THREE.Scene(), d = dome.clone(); d.position.set(0, 0, 0); es.add(d); es.add(new THREE.Mesh(new THREE.CircleGeometry(139, 32).rotateX(-Math.PI / 2).translate(0, -20, 0), new THREE.MeshBasicMaterial({color: 0x6f6d6a}))); scene.environment = pm.fromScene(es, .02, .1, 300).texture; scene.environmentIntensity = .55; }
  const G = {G_gravel: gr, G_asphalt: as, G_mulch: mu, G_grass: gs}, gm = {}; for (const n in G) gm[n] = groundMat(macro, G[n], D.mean[n.slice(2)]);
  const cut = (t, o = {}) => ({map: t, transparent: false, alphaTest: .5, ...o}), maps = {S_wood: wood, S_siding: sid, S_shingle: shi, F_shedA: sA, F_shedB: sB, F_shedC: sC, P_rubber: rub};
  const fix = o => { if (!o.isMesh) return; let m = o.material; const n = m.name; if (!gm[n] && /^S_(turf|yard|plaza|road|conc|track)$/.test(n) && /Ground/.test(o.name + (o.parent ? o.parent.name : ''))) gm[n] = groundMat(m.color.clone(), n === 'S_turf' || n === 'S_yard' ? gs : as, D.mean[n === 'S_turf' || n === 'S_yard' ? 'grass' : 'asphalt']); if (gm[n] && !(n[0] === 'S' && !/Ground/.test(o.name))) { o.material = gm[n]; o.receiveShadow = true; return; }
    if (!mats[n]) { mats[n] = m; m.envMapIntensity = /^K_|S_glass|S_solar$/.test(n) ? 1 : 0; if (maps[n]) { m.map = maps[n]; m.color.set(0xffffff); }
      if (n === 'S_chainlink') Object.assign(m, {map: chain, transparent: true, alphaTest: 0, depthWrite: false, side: THREE.DoubleSide}), m.color.set(0xffffff);
      if (n === 'S_table_mesh') Object.assign(m, {map: perf, transparent: true, alphaTest: .02, side: THREE.DoubleSide}), m.color.set(0xffffff);
      if (n === 'D_d_grate' || n === 'D_d_cobble') Object.assign(m, {map: n === 'D_d_grate' ? grate : cob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), m.color.set(0xffffff);
      if (n === 'B_west') { mats[n] = new THREE.MeshBasicMaterial({map: west, transparent: true, alphaTest: .04, side: THREE.FrontSide, toneMapped: false}); mats[n].name = n; }
      if (n === 'S_line_white') Object.assign(m, {polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3});
      if (n === 'S_windscreen' || n === 'S_solar_under') m.side = THREE.DoubleSide; }
    o.material = mats[n]; const t = /chainlink|D_d|B_west|line|solar/.test(n); o.castShadow = !t; o.receiveShadow = n !== 'B_west'; };
  const flipV = t => t; s.traverse(fix); k.traverse(fix); p.traverse(fix); dk.traverse(fix); site = s; scene.add(s);

for (const [i, x, y] of [[2, 35.2, .1], [3, 35.55, .95]]) for (const n of ['Bin_' + i, 'Bin_' + i + '_Rim']) { const o = s.getObjectByName(n); o.userData.x = x; o.userData.y = y; bins.push(o); }
// the two gravel tables are part of one mesh with the others: cut them out so spot 1 can clear them
for (const n of ['Tables_Mesh_Tops', 'Tables_Rims', 'Tables_Legs']) {
  const o = s.getObjectByName(n), g = o.geometry, ix = g.index.array, ps = g.attributes.position, a = [], b = [];
  for (let i = 0; i < ix.length; i += 3) { const x = (ps.getX(ix[i]) + ps.getX(ix[i + 1]) + ps.getX(ix[i + 2])) / 3; (x > -10.4 && x < -6.8 ? a : b).push(ix[i], ix[i + 1], ix[i + 2]); }
  const t = o.clone(); t.geometry = g.clone(); t.geometry.setIndex(a); g.setIndex(b); o.parent.add(t); gone.push(t);
}
gone.push(s.getObjectByName('Bin_0'), s.getObjectByName('Bin_0_Rim')); clear();
[k, dk].forEach((m, i) => { sets[i].g.add(m); m.traverse(o => { if (o.isMesh && /Pad|aluminium/.test(o.name)) { o.userData.set = i; picks.push(o); } }); scene.add(sets[i].g); });
const who = (n, i, x, y, a) => { const o = p.getObjectByName(n); o.position.set(x, 0, -y); o.rotation.y = a; sets[i].g.add(o); };
who('Person_Hanging', 0, -3.228, 0, Math.PI / 2); who('Person_Standing_175cm', 0, .4, -1.95, .5); who('Person_Dipping', 1, 0, 0, -Math.PI / 2);
mats.K_post.color.set(0xd9dbdd); mats.K_post.metalness = .55; mats.K_post.roughness = .42; mats.P_rubber.color.set(0xffffff); mats.P_border.color.set(0xd6a11c);
size(); new ResizeObserver(size).observe(stage); put(); go('above', true);

let seen = true; new IntersectionObserver(e => { seen = e[0].isIntersecting; dirty = 3; }).observe(stage);
const pt = new THREE.Vector3();
function frame(t) {
  if (fly) { const u = Math.min(1, (t - fly.s) / 1100), e = u * u * (3 - 2 * u), {a, b} = fly; cam.position.lerpVectors(a.p, b.p, e); orb.target.lerpVectors(a.t, b.t, e); cam.fov = a.f + (b.f - a.f) * e; cam.updateProjectionMatrix(); cam.lookAt(orb.target); dirty = 2; if (u >= 1) { fly = null; orb.update(); } } else { orb.update(); keep(); }
  for (const o of sets) if (o.to != null && o.a !== o.to) { o.a = o.to - o.a < 1 ? o.to : o.a + (o.to - o.a) * .16; if (o.a === o.to) { o.a = o.r; o.to = null; } put(); }
  if (dirty > 0) { dirty--; R.render(scene, cam);
    if (sel) { pt.copy(V(sel.x, sel.y, sel.top)).project(cam); const b = $('turn'), w = stage.clientWidth, h = stage.clientHeight; b.style.transform = `translate(${Math.max(8, Math.min(w - b.offsetWidth - 8, (pt.x + 1) / 2 * w - b.offsetWidth / 2))}px,${Math.max(8, Math.min(h - 52, (1 - pt.y) / 2 * h - 62))}px)`; } }
}
const loop = t => { if (seen) frame(t); if (!window.__TEST) requestAnimationFrame(loop); };
frame(performance.now()); stage.classList.add('on'); window.__s = {frame, go, sets, put, turn, pick, cam, orb, fits}; if (!window.__TEST) requestAnimationFrame(loop); window.__ready = 1;
