import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  woodFloorTexture, plaidTexture, rugTexture, nightWindowTexture, labelTexture,
  glowTexture, snowParticleTexture, starTexture, gradientOverlayTexture, makeStringLights,
  canvasTexture
} from './utils.js';

const _stdCache = new Map();
const std = (color, opts = {}) => {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = _stdCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...opts });
    _stdCache.set(key, m);
  }
  return m;
};

function optimizeStaticMeshes(root, excludeRoots = []) {
  root.updateMatrixWorld(true);
  const excluded = new Set();
  for (const r of excludeRoots) r.traverse(o => excluded.add(o));
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const removeList = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || excluded.has(o)) return;
    const mat = o.material;
    if (!mat || Array.isArray(mat)) return;
    if (mat.transparent || mat.depthWrite === false) return;
    if (!(mat.isMeshStandardMaterial || mat.isMeshBasicMaterial)) return;
    const geo = o.geometry;
    if (!geo || !geo.getAttribute('position')) return;
    if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return;
    const key = mat.uuid + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + '|' + (o.renderOrder || 0);
    let b = buckets.get(key);
    if (!b) {
      b = { mat, castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder || 0, geos: [] };
      buckets.set(key, b);
    }
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const pos = g.getAttribute('position');
    if (!pos) return;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    g.morphAttributes = {};
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    b.geos.push(g);
    removeList.push(o);
  });
  if (!removeList.length) return;
  for (const o of removeList) o.parent.remove(o);
  for (const b of buckets.values()) {
    if (!b.geos.length) continue;
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.renderOrder = b.renderOrder;
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
  }
}

function box(w, h, d, material, x, y, z, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = opts.castShadow !== false;
  m.receiveShadow = opts.receiveShadow !== false;
  return m;
}

function makeWindowPanel({ width, height, nightTex, snowCount = 150, frameColor = 0xf1e7d6, curtainColor = 0x7a1d22, facing = 'x+' }) {
  // Build a window in local XY plane facing +Z, then caller rotates/positions it.
  const g = new THREE.Group();
  const skyMat = new THREE.MeshBasicMaterial({ map: nightTex });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(width, height), skyMat);
  sky.position.z = 0;
  g.add(sky);

  const frameMat = std(frameColor, { roughness: 0.65 });
  const frameD = 0.11, frameW = 0.09;
  // outer frame
  g.add(box(width + frameW * 2, frameW, frameD, frameMat, 0, height / 2 + frameW / 2, 0.06));
  g.add(box(width + frameW * 2, frameW, frameD, frameMat, 0, -height / 2 - frameW / 2, 0.06));
  g.add(box(frameW, height, frameD, frameMat, -width / 2 - frameW / 2, 0, 0.06));
  g.add(box(frameW, height, frameD, frameMat, width / 2 + frameW / 2, 0, 0.06));
  // muntins
  g.add(box(0.055, height, 0.07, frameMat, 0, 0, 0.07));
  g.add(box(width, 0.055, 0.07, frameMat, 0, 0.08, 0.07));
  // sill
  g.add(box(width + frameW * 3, 0.08, 0.25, frameMat, 0, -height / 2 - frameW - 0.03, 0.12));
  // curtains
  const curtainMat = std(curtainColor, { roughness: 0.95 });
  for (const side of [-1, 1]) {
    const cur = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, height + 0.55, 10, 1, true), curtainMat);
    cur.scale.z = 0.34;
    cur.position.set(side * (width / 2 + 0.13), -0.06, 0.13);
    cur.castShadow = true;
    g.add(cur);
    // curtain tie
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 6, 14), std(0xe0bb6b, { metalness: 0.6, roughness: 0.4 }));
    tie.rotation.x = Math.PI / 2; tie.scale.z = 0.48; tie.position.set(side * (width / 2 + 0.13), -height * 0.15, 0.14);
    g.add(tie);
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, width + 0.75, 8), std(0x9b7b45, { metalness: 0.7, roughness: 0.35 }));
  rod.rotation.z = Math.PI / 2; rod.position.set(0, height / 2 + 0.15, 0.14);
  g.add(rod);

  // Snow particles just in front of sky plane
  const snow = createSnowField({ count: snowCount, w: width * 0.95, h: height * 0.95, d: 0.05, size: 0.025, speed: 0.22 });
  snow.points.position.z = 0.015;
  g.add(snow.points);
  g.userData.snow = snow;
  return g;
}

export function createSnowField({ count = 180, w = 2, h = 1.6, d = 0.1, size = 0.03, speed = 0.25, color = 0xffffff }) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * w;
    pos[i * 3 + 1] = (Math.random() - 0.5) * h;
    pos[i * 3 + 2] = (Math.random() - 0.5) * d;
    seeds[i] = Math.random() * Math.PI * 2;
    speeds[i] = speed * (0.6 + Math.random() * 0.9);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    map: snowParticleTexture(), size, transparent: true, opacity: 0.85, depthWrite: false,
    blending: THREE.AdditiveBlending, color, sizeAttenuation: true
  });
  const points = new THREE.Points(geo, mat);
  let t = 0;
  function update(dt) {
    t += dt;
    const arr = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] -= speeds[i] * dt;
      arr[i * 3] += Math.sin(t * 0.8 + seeds[i]) * 0.05 * dt;
      if (arr[i * 3 + 1] < -h / 2) {
        arr[i * 3 + 1] = h / 2;
        arr[i * 3] = (Math.random() - 0.5) * w;
      }
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { points, update };
}

function buildStringLightCurve(points2D, group, palette, baseTransform) {
  const pts = [];
  for (const [x, y, z] of points2D) {
    const v = new THREE.Vector3(x, y, z);
    if (baseTransform) v.applyMatrix4(baseTransform);
    pts.push(v);
  }
  const lights = makeStringLights(pts, palette);
  group.add(lights);
  return lights;
}

function makeGiftBox(w, h, d, color, ribbonColor, opts = {}) {
  const g = new THREE.Group();
  const paper = std(color, { roughness: opts.roughness ?? 0.55, metalness: opts.metalness ?? 0.05 });
  const ribbon = std(ribbonColor, { roughness: 0.35, metalness: 0.35, emissive: new THREE.Color(ribbonColor).multiplyScalar(0.12), emissiveIntensity: 0.35 });
  g.add(box(w, h, d, paper, 0, h / 2, 0));
  // ribbons wrapping front/back and sides
  const rw = 0.075 * Math.max(w, 0.3) / 0.5;
  const ry = h / 2;
  g.add(box(rw, h + 0.008, d + 0.008, ribbon, 0, ry, 0));
  g.add(box(w + 0.008, h + 0.008, rw, ribbon, 0, ry, 0));
  // bow
  const bow = new THREE.Group();
  const loopGeo = new THREE.TorusGeometry(0.085, 0.028, 6, 14);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, ribbon);
    loop.scale.set(1.2, 0.75, 1); loop.position.set(s * 0.085, 0.06, 0.01); loop.rotation.y = s * 0.5; loop.rotation.z = s * 0.3; bow.add(loop);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.16, 4, 6), ribbon);
    tail.position.set(s * 0.05, -0.02, 0.09); tail.rotation.z = s * 0.5; tail.rotation.x = -0.4; bow.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), ribbon); knot.position.y = 0.045; bow.add(knot);
  bow.position.y = h + 0.02;
  g.add(bow);
  g.userData.bow = bow;
  return g;
}

function buildChristmasTree() {
  const g = new THREE.Group();
  // tree skirt
  const skirtTex = rugTexture('#8e1a1f', '#e2bd77', '#7a1519', 'snow');
  // use plain circular red velvet skirt
  const skirt = new THREE.Mesh(new THREE.CircleGeometry(2.15, 48), std(0x7d181c, { roughness: 0.98 }));
  skirt.rotation.x = -Math.PI / 2; skirt.position.y = 0.018; skirt.receiveShadow = true; g.add(skirt);
  const skirtTrim = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.035, 8, 48), std(0xe2bd77, { roughness: 0.5, metalness: 0.35 }));
  skirtTrim.rotation.x = Math.PI / 2; skirtTrim.position.y = 0.035; g.add(skirtTrim);
  // trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.27, 0.95, 12), std(0x4b2e1b, { roughness: 0.95 }));
  trunk.position.y = 0.5; trunk.castShadow = true; trunk.receiveShadow = true; g.add(trunk);

  // layered foliage
  const greens = [0x0c3320, 0x10402a, 0x0b2c1c, 0x145033, 0x0e3a25];
  const layers = 11;
  const bottomY = 0.9, totalH = 4.0;
  const layerCones = [];
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const r = 1.95 * (1 - t * 0.84) + 0.06;
    const h = 0.86 - t * 0.22;
    const y = bottomY + t * totalH;
    const geo = new THREE.ConeGeometry(r, h, 13, 1, false);
    const m = new THREE.Mesh(geo, std(greens[i % greens.length], { roughness: 0.93, flatShading: true }));
    m.position.y = y + h * 0.28;
    m.rotation.y = i * 0.7;
    m.castShadow = i < 6; m.receiveShadow = true;
    g.add(m); layerCones.push(m);
  }
  const treeTop = bottomY + totalH + 0.14;

  // ornaments: instanced baubles
  const ornGeo = new THREE.SphereGeometry(1, 12, 10);
  const ornMat = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.65, color: 0xffffff });
  const ornCount = 72;
  const ornMesh = new THREE.InstancedMesh(ornGeo, ornMat, ornCount);
  const dummy = new THREE.Object3D();
  const palette = [0xd42a2a, 0xe7c05a, 0xb01f2d, 0x2f7a4d, 0xc9d3dc, 0xd42a2a, 0xf2b64c, 0xe7c05a];
  const col = new THREE.Color();
  for (let i = 0; i < ornCount; i++) {
    // pick height biased lower
    const t = Math.pow(Math.random(), 0.9);
    const y = 1.05 + t * (treeTop - 1.1);
    const frac = (y - 1.05) / (treeTop - 1.05);
    const rAt = (1.78 * (1 - frac * 0.86) + 0.04) * (0.68 + Math.random() * 0.3);
    const a = Math.random() * Math.PI * 2;
    const r = 0.06 + Math.random() * 0.04;
    dummy.position.set(Math.cos(a) * rAt, y, Math.sin(a) * rAt);
    dummy.scale.setScalar(r);
    dummy.updateMatrix();
    ornMesh.setMatrixAt(i, dummy.matrix);
    col.setHex(palette[i % palette.length]);
    ornMesh.setColorAt(i, col);
  }
  ornMesh.castShadow = true;
  g.add(ornMesh);

  // flocked snow on branches (instanced small white blobs)
  const snowGeo = new THREE.IcosahedronGeometry(1, 0);
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.95 });
  const snowCount = 68;
  const snowMesh = new THREE.InstancedMesh(snowGeo, snowMat, snowCount);
  for (let i = 0; i < snowCount; i++) {
    const t = Math.random();
    const y = 1.0 + t * (treeTop - 1.2);
    const frac = (y - 1.05) / (treeTop - 1.05);
    const rAt = (1.8 * (1 - frac * 0.86) + 0.03) * (0.82 + Math.random() * 0.18);
    const a = Math.random() * Math.PI * 2;
    dummy.position.set(Math.cos(a) * rAt, y, Math.sin(a) * rAt);
    dummy.scale.set(0.03 + Math.random() * 0.025, 0.012 + Math.random() * 0.012, 0.035 + Math.random() * 0.03);
    dummy.rotation.set(Math.random(), Math.random(), Math.random());
    dummy.updateMatrix(); snowMesh.setMatrixAt(i, dummy.matrix);
  }
  g.add(snowMesh);

  // tree lights as additive points
  const lightCount = 170;
  const pos = new Float32Array(lightCount * 3);
  const cols = new Float32Array(lightCount * 3);
  const lightCols = [0xffd27a, 0xffb36b, 0xfff3c4, 0xff8d7a, 0xa8d8ff, 0xffe08a];
  for (let i = 0; i < lightCount; i++) {
    const t = Math.pow(Math.random(), 0.85);
    const y = 1.02 + t * (treeTop - 1.05);
    const frac = (y - 1.05) / (treeTop - 1.0);
    const rAt = (1.78 * (1 - frac * 0.86) + 0.04) * (0.78 + Math.random() * 0.24);
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * rAt; pos[i * 3 + 1] = y; pos[i * 3 + 2] = Math.sin(a) * rAt;
    col.setHex(lightCols[i % lightCols.length]);
    cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b;
  }
  const lightGeo = new THREE.BufferGeometry();
  lightGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  lightGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const lightMat = new THREE.PointsMaterial({
    map: glowTexture(), size: 0.26, vertexColors: true, transparent: true, opacity: 0.95,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  const lights = new THREE.Points(lightGeo, lightMat);
  g.add(lights);

  // gold star topper
  const starShape = new THREE.Shape();
  const spikes = 5, outer = 0.32, inner = 0.135;
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 });
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xffab2e, emissiveIntensity: 1.65, metalness: 0.65, roughness: 0.25 });
  const star = new THREE.Mesh(starGeo, starMat);
  star.position.set(0, treeTop + 0.28, 0); star.rotation.z = 0;
  g.add(star);
  const starGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc24a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  starGlow.scale.setScalar(1.5); starGlow.position.copy(star.position); g.add(starGlow);
  const starLight = new THREE.PointLight(0xffcf7a, 1.8, 6, 2);
  starLight.position.set(0, treeTop + 0.25, 0.4); g.add(starLight);

  // warm lights embedded in tree
  const tl1 = new THREE.PointLight(0xffc06e, 2.5, 7, 2); tl1.position.set(0.8, 2.2, 0.8); g.add(tl1);

  return { group: g, star, starGlow, starLight, lights, treeTop };
}

function buildSpecialGift() {
  const root = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe8c15c, metalness: 0.65, roughness: 0.28, emissive: 0x4a3208, emissiveIntensity: 0.5 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xa81418, roughness: 0.34, metalness: 0.08, emissive: 0x2a0304, emissiveIntensity: 0.35 });
  const redLidMat = new THREE.MeshStandardMaterial({ color: 0xb5181c, roughness: 0.3, metalness: 0.1, emissive: 0x2c0405, emissiveIntensity: 0.35 });

  // base body
  const w = 0.7, h = 0.5, d = 0.7;
  const body = new THREE.Group(); root.add(body);
  const boxMesh = box(w, h, d, redMat, 0, h / 2, 0, { castShadow: true });
  body.add(boxMesh);
  // ribbon around body (front/back vertical + sides horizontal)
  const rw = 0.1, rt = 0.012;
  body.add(box(rw, h + 0.01, d + 0.02, goldMat, 0, h / 2, 0));
  body.add(box(w + 0.02, h + 0.01, rw, goldMat, 0, h / 2, 0));
  // gold corner trims (thin bars)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, h, 6), goldMat);
    bar.position.set(sx * (w / 2 - 0.012), h / 2, sz * (d / 2 - 0.012)); body.add(bar);
  }
  // tag "TO: SOO ❤️" on front
  const tagTex = labelTexture('FOR SOO');
  const tagMat = new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide });
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), tagMat);
  tag.position.set(-0.15, 0.33, d / 2 + 0.031); tag.rotation.z = -0.07; body.add(tag);
  // tag hole/string
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.26, 5), std(0xd9b56a, { metalness: 0.4 }));
  string.position.set(0.02, 0.425, d / 2 + 0.03); string.rotation.z = -1.05; body.add(string);

  // lid group
  const lid = new THREE.Group();
  lid.position.y = h; root.add(lid);
  const lidMesh = box(w + 0.07, 0.13, d + 0.07, redLidMat, 0, 0.065, 0, { castShadow: true });
  lid.add(lidMesh);
  // lid ribbon cross
  lid.add(box(rw, 0.02, d + 0.085, goldMat, 0, 0.135, 0));
  lid.add(box(w + 0.085, 0.02, rw, goldMat, 0, 0.135, 0));
  // lid trim
  const lidEdge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.09, 0.025, d + 0.09), goldMat);
  lidEdge.position.y = 0.005; lid.add(lidEdge);

  // bow
  const bow = new THREE.Group();
  bow.position.y = 0.15;
  const loopGeo = new THREE.TorusGeometry(0.12, 0.036, 8, 22);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, goldMat);
    loop.scale.set(1.25, 0.78, 0.55); loop.position.set(s * 0.115, 0.07, 0); loop.rotation.y = s * 0.35; loop.rotation.z = s * 0.28; loop.castShadow = true; bow.add(loop);
    const loop2 = new THREE.Mesh(loopGeo, goldMat);
    loop2.scale.set(1.05, 0.62, 0.5); loop2.position.set(s * 0.08, 0.095, 0.02); loop2.rotation.y = s * -0.25; loop2.rotation.z = s * 0.2; bow.add(loop2);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.22, 5, 8), goldMat);
    tail.position.set(s * 0.075, -0.05, 0.09); tail.rotation.z = s * 0.58; tail.rotation.x = -0.45; bow.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), goldMat);
  knot.scale.set(1.1, 0.9, 0.9); knot.position.y = 0.075; bow.add(knot);
  lid.add(bow);

  // inner glow plane inside box (revealed when lid lifts)
  const innerGlowMat = new THREE.MeshBasicMaterial({ map: gradientOverlayTexture(['#fffbe6', '#ffd27a', '#c87a24']), transparent: true, opacity: 0.0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const innerGlow = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, d * 0.9), innerGlowMat);
  innerGlow.rotation.x = -Math.PI / 2; innerGlow.position.set(0, h - 0.02, 0); root.add(innerGlow);
  const innerLight = new THREE.PointLight(0xffd070, 0, 7, 2);
  innerLight.position.set(0, h + 0.1, 0); root.add(innerLight);

  // ambient golden glow sprite behind/under
  const auraMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffcf70, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  const aura = new THREE.Sprite(auraMat);
  aura.scale.setScalar(1.7); aura.position.set(0, 0.45, 0.05); root.add(aura);

  // golden light beam + rays revealed while opening
  const beamMat = new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.52, 2.4, 20, 1, true), beamMat);
  beam.position.set(0, h + 1.05, 0);
  beam.visible = false; beam.renderOrder = 3;
  root.add(beam);
  const raysMat = new THREE.SpriteMaterial({ map: raysTexture(), color: 0xffd88a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const rays = new THREE.Sprite(raysMat);
  rays.position.set(0, h + 0.28, 0.02);
  rays.scale.setScalar(0.2);
  rays.visible = false; rays.renderOrder = 2;
  root.add(rays);

  // particle burst system
  const pCount = 320;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(pCount * 3);
  const pVel = new Float32Array(pCount * 3);
  const pLife = new Float32Array(pCount);
  const pSeed = new Float32Array(pCount);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = 0; pPos[i * 3 + 1] = -5; pPos[i * 3 + 2] = 0;
    pLife[i] = 0; pSeed[i] = Math.random();
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ map: glowTexture(), size: 0.11, color: 0xffd985, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const particles = new THREE.Points(pGeo, pMat);
  particles.frustumCulled = false; root.add(particles);
  let pActive = 0;
  function burst(n = 120, power = 1) {
    pMat.opacity = 0.95;
    const arr = pGeo.attributes.position.array;
    let spawned = 0;
    for (let i = 0; i < pCount && spawned < n; i++) {
      if (pLife[i] > 0) continue;
      arr[i * 3] = (Math.random() - 0.5) * w * 0.8;
      arr[i * 3 + 1] = h * 0.55 + (Math.random() - 0.5) * 0.2;
      arr[i * 3 + 2] = (Math.random() - 0.5) * d * 0.8;
      const a = Math.random() * Math.PI * 2, up = 0.6 + Math.random() * 1.6;
      const rad = (0.35 + Math.random() * 0.9) * power;
      pVel[i * 3] = Math.cos(a) * rad * 0.55;
      pVel[i * 3 + 1] = up * (0.7 + Math.random() * 0.8) * power;
      pVel[i * 3 + 2] = Math.sin(a) * rad * 0.55;
      pLife[i] = 1.1 + Math.random() * 1.4;
      spawned++;
    }
    pActive = spawned;
    pGeo.attributes.position.needsUpdate = true;
  }
  function updateParticles(dt, t) {
    let alive = 0;
    const arr = pGeo.attributes.position.array;
    for (let i = 0; i < pCount; i++) {
      if (pLife[i] <= 0) continue;
      alive++;
      pLife[i] -= dt;
      pVel[i * 3 + 1] -= 0.25 * dt;
      arr[i * 3] += pVel[i * 3] * dt + Math.sin(t * 3 + pSeed[i] * 6.28) * 0.04 * dt;
      arr[i * 3 + 1] += pVel[i * 3 + 1] * dt;
      arr[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      if (pLife[i] <= 0) arr[i * 3 + 1] = -5;
    }
    if (alive === 0 && pMat.opacity > 0) pMat.opacity = Math.max(0, pMat.opacity - dt * 1.5);
    else pGeo.attributes.position.needsUpdate = true;
    if (beam.visible) beam.rotation.y += dt * 0.55;
    if (rays.visible) rays.material.rotation += dt * 0.28;
  }

  // invisible hit volume for taps
  const hitbox = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.15, 1.25), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
  hitbox.position.set(0, 0.55, 0); root.add(hitbox);

  return { root, body, lid, bow, tag, innerGlow, innerLight, aura, beam, rays, burst, updateParticles, hitbox, particles, pMat, baseHeight: h };
}

// ---------- Bedroom decor helpers (matching the reference sheet) ----------
let _bowGeos = null;
function getBowGeos() {
  if (_bowGeos) return _bowGeos;
  const tf = (geo, x, y, z, rz, sx = 1, sy = 1, sz = 1) => {
    const g2 = geo.clone();
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz));
    g2.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(sx, sy, sz)));
    return g2;
  };
  const coneGeo = new THREE.ConeGeometry(0.075, 0.14, 5);
  const boxGeo = new THREE.BoxGeometry(0.045, 0.15, 0.015);
  const knotGeo = new THREE.SphereGeometry(0.032, 6, 5);
  const loops = [];
  const darks = [];
  for (const s of [-1, 1]) {
    loops.push(tf(coneGeo, s * 0.07, 0, 0, s * Math.PI / 2, 1, 1, 0.5));
    darks.push(tf(boxGeo, s * 0.05, -0.09, 0.005, s * 0.35));
  }
  darks.push(tf(knotGeo, 0, 0, 0, 0, 1, 1, 0.65));
  coneGeo.dispose(); boxGeo.dispose(); knotGeo.dispose();
  _bowGeos = { loops: mergeGeometries(loops, false), darks: mergeGeometries(darks, false) };
  return _bowGeos;
}
function makeBow(scale = 1, color = 0xb4202a) {
  const g = new THREE.Group();
  const geos = getBowGeos();
  const m = std(color, { roughness: 0.82 });
  const md = std(0x851a1f, { roughness: 0.86 });
  const loops = new THREE.Mesh(geos.loops, m);
  const darks = new THREE.Mesh(geos.darks, md);
  loops.castShadow = false; darks.castShadow = false;
  g.add(loops, darks);
  g.scale.setScalar(scale);
  return g;
}

function samplePolyline(pts, step) {
  const out = [];
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    let t = carry;
    while (t < seg) {
      const k = t / seg;
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
      t += step;
    }
    carry = t - seg;
  }
  return out;
}

function addGarland(group, points, { step = 0.11, scale = 1, bows = [], zJitter = 0.03, lights = true, seed = 1 } = {}) {
  const mats = [std(0x1d4529, { roughness: 0.95 }), std(0x27593a, { roughness: 0.95 }), std(0x163a23, { roughness: 0.95 })];
  let rnd = seed;
  const rand = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };
  const samples = samplePolyline(points, step);
  const tuftXf = [[], [], []];
  const sprigXf = [[], [], []];
  const bulbPos = [];
  const dummy = new THREE.Object3D();
  const pushXf = (arr, x, y, z, rx, ry, rz, sx, sy, sz) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    arr.push(dummy.matrix.clone());
  };
  samples.forEach(([x, y, z], i) => {
    const s = (0.075 + rand() * 0.045) * scale;
    const jx = (rand() - 0.5) * 0.03, jy = (rand() - 0.5) * 0.06, jz = (rand() - 0.5) * zJitter;
    const rx = rand() * 3, ry = rand() * 3, rz = rand() * 3;
    pushXf(tuftXf[i % 3], x + jx, y + jy, z + jz, rx, ry, rz, s * 1.25, s * 0.85, s * 0.9);
    if (i % 3 === 0) {
      const sx = x + (rand() - 0.5) * 0.05;
      pushXf(sprigXf[(i + 1) % 3], sx, y - s * 0.7, z, 0, 0, (rand() - 0.5) * 1.2, s, s * 2.6, s);
    }
    if (lights && i % 4 === 2) bulbPos.push([x, y - 0.02, z + 0.05]);
  });
  const tuftGeo = new THREE.IcosahedronGeometry(1, 0);
  const sprigGeo = new THREE.ConeGeometry(0.5, 1, 4);
  for (let k = 0; k < 3; k++) {
    if (tuftXf[k].length) {
      const im = new THREE.InstancedMesh(tuftGeo, mats[k], tuftXf[k].length);
      tuftXf[k].forEach((mat4, idx) => im.setMatrixAt(idx, mat4));
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      group.add(im);
    }
    if (sprigXf[k].length) {
      const sm = new THREE.InstancedMesh(sprigGeo, mats[k], sprigXf[k].length);
      sprigXf[k].forEach((mat4, idx) => sm.setMatrixAt(idx, mat4));
      sm.instanceMatrix.needsUpdate = true;
      sm.castShadow = false; sm.receiveShadow = false; sm.frustumCulled = false;
      group.add(sm);
    }
  }
  if (lights && bulbPos.length) {
    const bulbGeo = new THREE.SphereGeometry(0.02, 6, 5);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd88e });
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbPos.length);
    const posArr = new Float32Array(bulbPos.length * 3);
    bulbPos.forEach(([x, y, z], idx) => {
      dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
      posArr[idx * 3] = x; posArr[idx * 3 + 1] = y; posArr[idx * 3 + 2] = z;
    });
    bulbs.instanceMatrix.needsUpdate = true;
    bulbs.frustumCulled = false;
    group.add(bulbs);
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const glowMat = new THREE.PointsMaterial({ map: glowTexture(), color: 0xffc172, size: 0.2, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
    const glows = new THREE.Points(glowGeo, glowMat);
    glows.frustumCulled = false;
    group.add(glows);
  }
  for (const [x, y, z, s, ry] of bows) {
    const b = makeBow(s || 1.0);
    b.position.set(x, y, z);
    if (ry) b.rotation.y = ry;
    group.add(b);
  }
}

function makeWreath(radius = 0.27) {
  const g = new THREE.Group();
  const greenMats = [std(0x22553a, { roughness: 0.95 }), std(0x1a4229, { roughness: 0.95 }), std(0x2b6040, { roughness: 0.95 })];
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.05, 6, 18), greenMats[0]);
  ring.castShadow = false; g.add(ring);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const tuft = new THREE.Mesh(new THREE.IcosahedronGeometry(0.058, 0), greenMats[i % 3]);
    tuft.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0.012);
    tuft.rotation.set(a, a * 1.7, 0);
    tuft.scale.set(1.15, 0.9, 0.8);
    tuft.castShadow = false;
    g.add(tuft);
  }
  const bow = makeBow(1.15, 0xb32128);
  bow.position.set(0, radius + 0.01, 0.09);
  g.add(bow);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  const bulbGeo = new THREE.SphereGeometry(0.018, 6, 5);
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc978, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0.08);
    bulb.castShadow = false; g.add(bulb);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(0.15); glow.position.copy(bulb.position); g.add(glow);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.7 + 0.5;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.016, 5, 4), std(0xb21f25, { roughness: 0.5 }));
    berry.position.set(Math.cos(a) * (radius + 0.02), Math.sin(a) * (radius + 0.02), 0.06);
    berry.castShadow = false; g.add(berry);
  }
  return g;
}

function makePottedPlant({ size = 1, trailing = 0, potColor = 0xb8794e, potTop = 0.1, potBottom = 0.075, potH = 0.14, leafColor = 0x2f6b3a } = {}) {
  const g = new THREE.Group();
  const potMat = std(potColor, { roughness: 0.85 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(potTop, potBottom, potH, 10), potMat);
  pot.position.y = potH / 2; pot.castShadow = false; g.add(pot);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(potTop * 1.07, potTop * 1.07, 0.02, 10), potMat);
  rim.position.y = potH; g.add(rim);
  const soils = new THREE.Mesh(new THREE.CylinderGeometry(potTop * 0.9, potTop * 0.9, 0.015, 10), std(0x3a2a1c, { roughness: 1 }));
  soils.position.y = potH + 0.004; g.add(soils);
  const leafMat = std(leafColor, { roughness: 0.9 });
  const leafMat2 = std(0x245530, { roughness: 0.9 });
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 2) * 0.3;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.045 * size, 0.26 * size, 5), i % 2 ? leafMat : leafMat2);
    leaf.position.set(Math.cos(a) * 0.055 * size, potH + 0.11 * size, Math.sin(a) * 0.055 * size);
    leaf.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
    leaf.castShadow = false;
    g.add(leaf);
  }
  if (trailing > 0) {
    for (let i = 0; i < trailing; i++) {
      const vine = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.06, 3, 5), i % 2 ? leafMat : leafMat2);
      vine.position.set(0.035 * Math.sin(i * 0.8), potH - (i + 0.6) * 0.075, 0.075);
      g.add(vine);
      for (const s of [-1, 1]) {
        const tiny = new THREE.Mesh(new THREE.SphereGeometry(0.024, 5, 4), leafMat);
        tiny.scale.set(1, 0.55, 0.7);
        tiny.position.set(s * 0.03 + 0.02 * Math.sin(i), potH - (i + 0.6) * 0.075, 0.08);
        g.add(tiny);
      }
    }
  }
  return g;
}

function makeBasketPlant() {
  const g = new THREE.Group();
  const baskMat = std(0xa9793f, { roughness: 0.9, side: THREE.DoubleSide });
  const bask = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.265, 0.3, 12, 1, true), baskMat);
  bask.position.y = 0.15; bask.castShadow = true; g.add(bask);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.265, 12), baskMat);
  bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.004; g.add(bottom);
  for (const yy of [0.07, 0.15, 0.23]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.243 - yy * 0.09, 0.012, 4, 14), std(0x8a6030, { roughness: 0.9 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = yy; ring.castShadow = false; g.add(ring);
  }
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 12), std(0x3a2a1c, { roughness: 1 }));
  soil.position.y = 0.3; g.add(soil);
  const leafMat = std(0x2e6a3c, { roughness: 0.9 });
  const leafMat2 = std(0x235433, { roughness: 0.9 });
  const stems = 10;
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * Math.PI * 2 + i * 0.4;
    const h = 0.42 + (i % 3) * 0.17;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, h, 5), std(0x2e5a34, { roughness: 0.9 }));
    stem.position.set(Math.cos(a) * 0.08, 0.3 + h / 2, Math.sin(a) * 0.08);
    stem.rotation.z = Math.cos(a) * 0.24; stem.rotation.x = Math.sin(a) * 0.24;
    stem.castShadow = false; g.add(stem);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 5), i % 2 ? leafMat : leafMat2);
    leaf.scale.set(1.25, 0.28, 0.85);
    leaf.position.set(Math.cos(a) * (0.16 + (i % 2) * 0.1), 0.3 + h + 0.02, Math.sin(a) * (0.16 + (i % 2) * 0.1));
    leaf.rotation.y = -a; leaf.rotation.z = Math.cos(a) * 0.5; leaf.rotation.x = Math.sin(a) * 0.4;
    leaf.castShadow = false; g.add(leaf);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.016, 5, 5), new THREE.MeshBasicMaterial({ color: 0xffd68a }));
    bulb.position.set(Math.cos(a) * 0.18, 0.27 + (i % 2) * 0.035, Math.sin(a) * 0.18);
    bulb.castShadow = false; g.add(bulb);
  }
  return g;
}

let _candleRes = null;
function makeCandle(h = 0.1, r = 0.02) {
  const g = new THREE.Group();
  if (!_candleRes) {
    _candleRes = {
      flameGeo: new THREE.ConeGeometry(0.012, 0.036, 5),
      flameMat: new THREE.MeshBasicMaterial({ color: 0xffcf7a }),
      glowMat: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffbf6a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
    };
  }
  const candle = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 8), std(0xf0e4cb, { roughness: 0.85 }));
  candle.position.y = h / 2; candle.castShadow = false; g.add(candle);
  const flame = new THREE.Mesh(_candleRes.flameGeo, _candleRes.flameMat);
  flame.position.y = h + 0.02; g.add(flame);
  const glow = new THREE.Sprite(_candleRes.glowMat);
  glow.scale.setScalar(0.16); glow.position.y = h + 0.02; g.add(glow);
  return g;
}

function makeCandyCane(s = 1) {
  const g = new THREE.Group();
  const white = std(0xf3eee4, { roughness: 0.55 });
  const red = std(0xc22a2f, { roughness: 0.55 });
  const stick = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.24, 4, 7), white);
  stick.position.set(0.065, 0.12, 0); g.add(stick);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.018, 5, 10, Math.PI), white);
  hook.position.set(0, 0.27, 0); g.add(hook);
  for (const yy of [0.05, 0.12, 0.19]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.0195, 0.006, 4, 8), red);
    band.position.set(0.065, yy, 0); band.rotation.x = Math.PI / 2; g.add(band);
  }
  const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.006, 4, 8, Math.PI * 0.55), red);
  band2.position.set(0, 0.27, 0); band2.rotation.z = 0.55; g.add(band2);
  g.scale.setScalar(s);
  return g;
}

function makePlush() {
  const g = new THREE.Group();
  const brown = std(0x8a5a34, { roughness: 0.95 });
  const creamP = std(0xf0e6d4, { roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 7), brown); body.scale.set(1, 1.15, 0.9); body.position.y = 0.085; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 7), brown); head.position.set(0, 0.2, 0.01); g.add(head);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), creamP); snout.position.set(0, 0.185, 0.055); g.add(snout);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), brown); ear.position.set(s * 0.055, 0.25, 0); ear.scale.set(0.8, 1, 0.6); g.add(ear);
    const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.07, 4), std(0x6b4a2c, { roughness: 0.9 })); antler.position.set(s * 0.03, 0.285, 0); antler.rotation.z = s * -0.3; g.add(antler);
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), brown); arm.scale.set(0.8, 1.2, 0.8); arm.position.set(s * 0.08, 0.11, 0.01); g.add(arm);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), brown); foot.position.set(s * 0.05, 0.035, 0.035); g.add(foot);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.008, 5, 4), new THREE.MeshBasicMaterial({ color: 0x17110e })); eye.position.set(s * 0.024, 0.21, 0.055); g.add(eye);
  }
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 4, 8), std(0xb32128, { roughness: 0.85 })); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.162; g.add(scarf);
  return g;
}

function posterTexture() {
  return canvasTexture(512, 640, (ctx, w, h) => {
    ctx.fillStyle = '#f4ecd8'; ctx.fillRect(0, 0, w, h);
    const grd = ctx.createRadialGradient(w / 2, h * 0.4, 40, w / 2, h * 0.4, w * 0.8);
    grd.addColorStop(0, 'rgba(255,255,245,0.6)'); grd.addColorStop(1, 'rgba(220,205,175,0.28)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(70,55,40,0.55)'; ctx.lineWidth = 6; ctx.strokeRect(26, 26, w - 52, h - 52);
    ctx.fillStyle = '#2f2a24'; ctx.textAlign = 'center';
    ctx.font = '600 78px Georgia, "Times New Roman", serif';
    ctx.fillText('Good', w / 2, 150);
    ctx.fillText('Things', w / 2, 236);
    ctx.fillText('Take', w / 2, 322);
    ctx.fillText('Time', w / 2, 408);
    const trees = [[0.24, 520, 40], [0.4, 500, 30], [0.52, 528, 46], [0.66, 506, 32], [0.78, 522, 36]];
    for (const [tx, ty, s] of trees) {
      ctx.fillStyle = '#27452f';
      ctx.beginPath(); ctx.moveTo(w * tx, ty - s * 1.9); ctx.lineTo(w * tx + s * 0.7, ty); ctx.lineTo(w * tx - s * 0.7, ty); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a2a1c'; ctx.fillRect(w * tx - 3, ty, 6, s * 0.35);
      ctx.fillStyle = 'rgba(250,250,245,0.85)';
      ctx.beginPath(); ctx.moveTo(w * tx, ty - s * 1.9); ctx.lineTo(w * tx + s * 0.35, ty - s * 0.8); ctx.lineTo(w * tx - s * 0.1, ty - s * 0.95); ctx.closePath(); ctx.fill();
    }
  });
}

function makeFramedArt(w, h, tex, frameColor = 0x4a2f1c) {
  const g = new THREE.Group();
  const frame = std(frameColor, { roughness: 0.65 });
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
  art.position.z = 0.012; g.add(art);
  g.add(box(w + 0.07, 0.045, 0.035, frame, 0, h / 2 + 0.022, 0.008, { castShadow: false }));
  g.add(box(w + 0.07, 0.045, 0.035, frame, 0, -h / 2 - 0.022, 0.008, { castShadow: false }));
  g.add(box(0.045, h + 0.02, 0.035, frame, -w / 2 - 0.022, 0, 0.008, { castShadow: false }));
  g.add(box(0.045, h + 0.02, 0.035, frame, w / 2 + 0.022, 0, 0.008, { castShadow: false }));
  return g;
}

function addShelf(group, { x, y, z, width, depth = 0.22, along = 'x' } = {}) {
  const wood = std(0x4a2f1c, { roughness: 0.72 });
  const bracket = std(0x35200f, { roughness: 0.8 });
  if (along === 'x') {
    group.add(box(width, 0.045, depth, wood, x, y, z, { castShadow: false }));
    for (const dx of [-width / 2 + 0.12, width / 2 - 0.12]) group.add(box(0.04, 0.12, 0.04, bracket, x + dx, y - 0.075, z - 0.02, { castShadow: false }));
  } else {
    group.add(box(depth, 0.045, width, wood, x, y, z, { castShadow: false }));
    for (const dz of [-width / 2 + 0.12, width / 2 - 0.12]) group.add(box(0.04, 0.12, 0.04, bracket, x - 0.02, y - 0.075, z + dz, { castShadow: false }));
  }
}

function addBooks(group, { x, y, z, count = 4, along = 'x', colors = [0x7b2a2a, 0x27405a, 0x4c5b3a, 0xc9b28a, 0x5a3a24, 0x8a6a3d], size = 1, dir = 1 } = {}) {
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const thick = (0.034 + ((i * 7) % 4) * 0.01) * size;
    const h = (0.17 + ((i * 5) % 4) * 0.025) * size;
    const depth = 0.135 * size;
    const m = std(colors[i % colors.length], { roughness: 0.86 });
    if (along === 'x') {
      group.add(box(thick, h, depth, m, x + dir * (cursor + thick / 2), y + h / 2, z, { castShadow: false }));
    } else {
      group.add(box(depth, h, thick, m, x, y + h / 2, z + dir * (cursor + thick / 2), { castShadow: false }));
    }
    cursor += thick + 0.006;
  }
  return cursor;
}

export function buildBedroom() {
  const group = new THREE.Group();
  const updaters = [];
  const colliders = [];
  const bounds = { minX: -3.32, maxX: 3.32, minZ: 0.32, maxZ: 5.7 };

  // Floor
  const floorTex = woodFloorTexture();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 9.2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.66, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 4.1); floor.receiveShadow = true; group.add(floor);

  // Ceiling
  const ceilingMat = std(0x2f2620, { roughness: 0.95 });
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 9.2), ceilingMat);
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, 3.05, 4.1); group.add(ceiling);
  for (const z of [1.6, 3.6, 5.6]) group.add(box(7.5, 0.14, 0.16, std(0x3a2a1e, { roughness: 0.9 }), 0, 2.97, z));

  // Walls
  const wallMat = std(0xe8d6ba, { roughness: 0.92 });
  const trimMat = std(0xf1e8d8, { roughness: 0.7 });
  const wallH = 3.05, wt = 0.14;
  // far wall z=0 with doorway opening x:1.12..2.16 y<2.16
  group.add(box(4.82, wallH, wt, wallMat, -1.29, wallH / 2, -wt / 2));
  group.add(box(1.54, wallH, wt, wallMat, 2.93, wallH / 2, -wt / 2));
  group.add(box(1.04, wallH - 2.16, wt, wallMat, 1.64, 2.16 + (wallH - 2.16) / 2, -wt / 2));
  // left wall x=-3.7
  group.add(box(wt, wallH, 9.2, wallMat, -3.74, wallH / 2, 4.1));
  // right wall x=3.7
  group.add(box(wt, wallH, 9.2, wallMat, 3.74, wallH / 2, 4.1));
  // wainscot paneling + baseboards
  const wainMat = std(0xe9dfcd, { roughness: 0.85 });
  for (const x of [-3.65, 3.65]) group.add(box(0.03, 0.86, 9.1, wainMat, x - Math.sign(x) * 0.0, 0.45, 4.1));
  // far wall wainscot pieces
  group.add(box(4.8, 0.86, 0.03, wainMat, -1.3, 0.45, 0.01));
  group.add(box(1.52, 0.86, 0.03, wainMat, 2.94, 0.45, 0.01));
  // baseboards
  group.add(box(4.82, 0.12, 0.05, trimMat, -1.29, 0.08, 0.02));
  group.add(box(1.54, 0.12, 0.05, trimMat, 2.93, 0.08, 0.02));
  group.add(box(0.05, 0.12, 9.1, trimMat, -3.66, 0.08, 4.1));
  group.add(box(0.05, 0.12, 9.1, trimMat, 3.66, 0.08, 4.1));

  // Window on left wall above bed
  const winTex = nightWindowTexture(0);
  const winPanel = makeWindowPanel({ width: 2.05, height: 1.52, nightTex: winTex, snowCount: 170, curtainColor: 0x7a1c21 });
  winPanel.rotation.y = Math.PI / 2;
  winPanel.position.set(-3.655, 1.88, 2.78);
  group.add(winPanel);
  updaters.push(winPanel.userData.snow.update);

  // Bed
  const bedX = -2.52, bedZ = 3.12;
  const woodMat = std(0x5a3a24, { roughness: 0.72 });
  const woodDark = std(0x3f2817, { roughness: 0.8 });
  // frame + legs
  group.add(box(1.52, 0.26, 2.3, woodMat, bedX, 0.23, bedZ));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    group.add(box(0.11, 0.26, 0.11, woodDark, bedX + sx * 0.68, 0.13, bedZ + sz * 1.07));
  }
  // headboard
  group.add(box(1.6, 0.98, 0.1, woodMat, bedX, 0.72, bedZ - 1.17));
  group.add(box(1.68, 0.12, 0.16, woodDark, bedX, 1.23, bedZ - 1.17));
  // mattress
  const mattressMat = std(0xf0e7da, { roughness: 0.95 });
  group.add(box(1.44, 0.24, 2.2, mattressMat, bedX, 0.44, bedZ));
  // plaid blanket on lower part
  const plaid = plaidTexture();
  const blanketMat = new THREE.MeshStandardMaterial({ map: plaid, roughness: 0.96 });
  const blanket = box(1.47, 0.075, 1.34, blanketMat, bedX, 0.675, 3.6, { castShadow: false });
  group.add(blanket);
  // folded blanket edge
  const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.45, 10), std(0x8f1f1f, { roughness: 0.95 }));
  fold.rotation.z = Math.PI / 2; fold.position.set(bedX, 0.72, 2.93); group.add(fold);
  // pillows
  for (const px of [-0.36, 0.36]) {
    const pill = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), std(px < 0 ? 0xf3ede2 : 0xd9d0c2, { roughness: 0.96 }));
    pill.scale.set(1.22, 0.42, 0.72); pill.position.set(bedX + px, 0.63, 2.26); pill.rotation.y = px * 0.3; pill.castShadow = true; group.add(pill);
  }
  // small bed throw pillow
  const redPillow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), std(0x7e1a1e, { roughness: 0.95 }));
  redPillow.scale.set(1.05, 0.46, 0.8); redPillow.position.set(bedX - 0.35, 0.73, 2.65); group.add(redPillow);
  // footboard + posts (dark wood sleigh-style like the reference)
  group.add(box(1.58, 0.62, 0.09, woodMat, bedX, 0.53, bedZ + 1.19));
  group.add(box(1.7, 0.1, 0.13, woodDark, bedX, 0.88, bedZ + 1.19));
  for (const sx of [-1, 1]) group.add(box(0.11, 0.95, 0.11, woodDark, bedX + sx * 0.76, 0.475, bedZ + 1.19));
  // white duvet on the upper half
  group.add(box(1.45, 0.11, 0.95, std(0xf3ece0, { roughness: 0.96 }), bedX, 0.63, 2.62, { castShadow: false }));
  // plaid cushion leaning against the white pillows
  group.add(box(0.4, 0.38, 0.12, blanketMat, bedX + 0.3, 0.8, 2.62, { rx: -0.32, rz: 0.08, castShadow: false }));
  // red knit throw folded over the foot and draping down the room-facing side
  group.add(box(1.49, 0.07, 0.5, std(0x9a2426, { roughness: 0.98 }), bedX, 0.73, 3.95, { castShadow: false }));
  group.add(box(0.07, 0.62, 0.5, std(0x8f2022, { roughness: 0.98 }), bedX + 0.74, 0.46, 3.95, { castShadow: false }));
  const throwRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.49, 8), std(0xa62a2c, { roughness: 0.98 }));
  throwRoll.rotation.z = Math.PI / 2; throwRoll.position.set(bedX, 0.72, 2.99); group.add(throwRoll);
  colliders.push({ type: 'box', minX: bedX - 0.82, maxX: bedX + 0.82, minZ: bedZ - 1.22, maxZ: bedZ + 1.2 });

  // Nightstand
  const nsX = -1.18, nsZ = 1.55;
  group.add(box(0.56, 0.52, 0.46, woodMat, nsX, 0.27, nsZ));
  group.add(box(0.6, 0.045, 0.5, woodDark, nsX, 0.55, nsZ));
  for (const yy of [0.36, 0.19]) group.add(box(0.05, 0.03, 0.03, std(0xd9b36a, { metalness: 0.6, roughness: 0.35 }), nsX + 0.23, yy, nsZ + 0.24));
  // lamp
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.06, 14), std(0x8a6a3d, { metalness: 0.6, roughness: 0.35 }));
  lampBase.position.set(nsX, 0.6, nsZ); group.add(lampBase);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.24, 10), std(0x8a6a3d, { metalness: 0.6, roughness: 0.35 }));
  lampStem.position.set(nsX, 0.74, nsZ); group.add(lampStem);
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0xf3d9ad, emissive: 0xffae5c, emissiveIntensity: 1.15, roughness: 0.85, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.24, 16, 1, true), shadeMat);
  shade.position.set(nsX, 0.93, nsZ); group.add(shade);
  const lampLight = new THREE.PointLight(0xffbf80, 3.8, 8, 2);
  lampLight.position.set(nsX, 0.94, nsZ); group.add(lampLight);
  // mug + book
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 10), std(0xe8e2d7, { roughness: 0.6 }));
  mug.position.set(nsX + 0.15, 0.63, nsZ + 0.13); group.add(mug);
  group.add(box(0.2, 0.035, 0.14, std(0x27384a, { roughness: 0.8 }), nsX - 0.11, 0.60, nsZ + 0.14, { ry: 0.25 }));
  // candy cane leaning against the lamp + little potted plant
  const candy = makeCandyCane(1.0);
  candy.position.set(nsX - 0.21, 0.575, nsZ - 0.04); candy.rotation.set(0, 0.35, -0.16); group.add(candy);
  const nsPlant = makePottedPlant({ size: 0.72, potTop: 0.058, potBottom: 0.044, potH: 0.085 });
  nsPlant.position.set(nsX + 0.19, 0.575, nsZ - 0.13); group.add(nsPlant);
  // mini wrapped gift now sits on the dresser
  const miniGift = makeGiftBox(0.16, 0.12, 0.16, 0xd8c7a8, 0xa41d24);
  miniGift.position.set(3.14, 0.93, 3.0); group.add(miniGift);
  colliders.push({ type: 'box', minX: nsX - 0.32, maxX: nsX + 0.32, minZ: nsZ - 0.27, maxZ: nsZ + 0.27 });

  // Rug
  const rugTex = rugTexture('#7e1d22', '#d9b06c', '#e8dac3', 'diamond');
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.3), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2; rug.rotation.z = 0.04; rug.position.set(0.35, 0.015, 3.65); rug.receiveShadow = true; group.add(rug);

  // Dresser on right wall
  const drX = 3.28, drZ = 3.0;
  group.add(box(0.78, 0.86, 1.35, woodMat, drX, 0.45, drZ));
  group.add(box(0.82, 0.05, 1.4, woodDark, drX, 0.9, drZ));
  for (const yy of [0.66, 0.42, 0.18]) {
    group.add(box(0.02, 0.015, 1.2, std(0x2a1a0e, { roughness: 0.9 }), drX - 0.39, yy, drZ));
    for (const zz of [-0.32, 0.32]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), std(0xd9b36a, { metalness: 0.6, roughness: 0.3 }));
      knob.position.set(drX - 0.405, yy + 0.09, drZ + zz); group.add(knob);
    }
  }
  // table lamp on dresser
  const dLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2e4c8, emissive: 0xffbf77, emissiveIntensity: 0.5, roughness: 0.9, side: THREE.DoubleSide }));
  dLamp.position.set(drX, 1.12, drZ + 0.38); group.add(dLamp);
  const dLampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.14, 10), std(0x9b7a44, { metalness: 0.6, roughness: 0.35 }));
  dLampBase.position.set(drX, 0.99, drZ + 0.38); group.add(dLampBase);
  // snow globe
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: 0xbfd9ee, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.1 }));
  globe.position.set(drX, 1.06, drZ - 0.35); group.add(globe);
  const globeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.07, 12), std(0x5a3a24, { roughness: 0.6 }));
  globeBase.position.set(drX, 0.96, drZ - 0.35); group.add(globeBase);
  const globeTree = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 8), std(0x145033, { roughness: 0.8 }));
  globeTree.position.set(drX, 1.05, drZ - 0.35); group.add(globeTree);
  colliders.push({ type: 'box', minX: drX - 0.45, maxX: drX + 3.72, minZ: drZ - 0.72, maxZ: drZ + 0.72 });

  // Framed winter picture on far wall
  const artTex = nightWindowTexture(1);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.72), new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.7 }));
  art.position.set(-1.95, 1.95, 0.012); group.add(art);
  group.add(box(1.17, 0.06, 0.05, std(0x5a3a24, { roughness: 0.6 }), -1.95, 2.33, 0.04));
  group.add(box(1.17, 0.06, 0.05, std(0x5a3a24, { roughness: 0.6 }), -1.95, 1.57, 0.04));
  group.add(box(0.06, 0.82, 0.05, std(0x5a3a24, { roughness: 0.6 }), -2.52, 1.95, 0.04));
  group.add(box(0.06, 0.82, 0.05, std(0x5a3a24, { roughness: 0.6 }), -1.38, 1.95, 0.04));

  // Door frame and door
  const doorFrameMat = trimMat;
  const dfX = 1.64;
  // frame trims around opening
  group.add(box(0.11, 2.3, 0.2, doorFrameMat, 1.06, 1.15, 0.025));
  group.add(box(0.11, 2.3, 0.2, doorFrameMat, 2.22, 1.15, 0.025));
  group.add(box(1.27, 0.11, 0.2, doorFrameMat, 1.64, 2.245, 0.025));
  // doorway glow plane (behind door)
  const glowMat = new THREE.MeshBasicMaterial({ map: gradientOverlayTexture(['#fff2c2', '#ffc66c', '#7c3a1c']), color: 0xffffff });
  const doorwayGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 2.12), glowMat);
  doorwayGlow.position.set(dfX, 1.06, -0.04); group.add(doorwayGlow);
  // light spill
  const doorLight = new THREE.PointLight(0xffc878, 0.0, 5, 2);
  doorLight.position.set(dfX, 1.35, -0.35); group.add(doorLight);

  // door slab pivot at hinge left (x=1.13)
  const doorGroup = new THREE.Group();
  doorGroup.position.set(1.13, 0, 0.03);
  const doorMat = std(0x2f4a3a, { roughness: 0.58, metalness: 0.05 });
  const doorPanel = box(1.02, 2.12, 0.06, doorMat, 0.51, 1.06, 0);
  doorGroup.add(doorPanel);
  // panel molding
  const moldMat = std(0x243a2d, { roughness: 0.6 });
  for (const yy of [0.62, 1.52]) {
    doorGroup.add(box(0.7, 0.62, 0.02, moldMat, 0.51, yy, 0.035));
  }
  // knob brass
  const knobMat = std(0xe2bf70, { metalness: 0.8, roughness: 0.25 });
  for (const zz of [0.05, -0.05]) {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), knobMat);
    knob.position.set(0.9, 1.03, zz); doorGroup.add(knob);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 12), knobMat);
    plate.rotation.x = Math.PI / 2; plate.position.set(0.9, 1.03, zz * 0.7); doorGroup.add(plate);
  }
  // Christmas wreath on the door (swings with it)
  const wreath = makeWreath(0.26);
  wreath.position.set(0.51, 1.52, 0.08);
  doorGroup.add(wreath);
  group.add(doorGroup);

  // garland string lights along far wall and around window
  const farPts = [];
  for (let i = 0; i <= 46; i++) {
    const x = -3.45 + (i / 46) * 6.9;
    const sag = Math.sin((i / 46) * Math.PI * 3) * 0.06;
    farPts.push([x, 2.82 - Math.abs(Math.sin((i / 46) * Math.PI * 3)) * 0.16, 0.095]);
  }
  // convert world-ish far wall points: makeStringLights expects Vector3? we pass [x,y,z]
  buildStringLightCurve(farPts, group, ['#ffd27a', '#ffb36b', '#fff3c4', '#ff9c9c']);

  // window frame lights (local along left wall): along top, bottom, sides
  const winPts = [];
  for (let i = 0; i <= 12; i++) {
    const zz = 1.76 + (i / 12) * 2.04;
    winPts.push([-3.61, 2.73 - Math.sin((i / 12) * Math.PI) * 0.05, zz]);
  }
  buildStringLightCurve(winPts, group, ['#fff3c4', '#ffd27a', '#ffb36b']);

  // ---------- Reference-sheet decor (cozy Christmas bedroom) ----------
  // crown molding, chair rail and wainscot panels
  const crownMat = std(0x3a2a1c, { roughness: 0.85 });
  group.add(box(7.42, 0.1, 0.12, crownMat, 0, 2.99, 0.06, { castShadow: false }));
  group.add(box(0.12, 0.1, 9.2, crownMat, -3.68, 2.99, 4.1, { castShadow: false }));
  group.add(box(0.12, 0.1, 9.2, crownMat, 3.68, 2.99, 4.1, { castShadow: false }));
  group.add(box(4.82, 0.05, 0.035, trimMat, -1.29, 0.9, 0.025, { castShadow: false }));
  group.add(box(1.54, 0.05, 0.035, trimMat, 2.93, 0.9, 0.025, { castShadow: false }));
  for (let i = 0; i < 9; i++) {
    const x = -3.45 + i * 0.86;
    if (x > 0.9 && x < 2.3) continue;
    group.add(box(0.03, 0.8, 0.02, trimMat, x, 0.46, 0.022, { castShadow: false }));
  }
  for (const sideX of [-3.64, 3.64]) for (let i = 0; i < 6; i++) {
    group.add(box(0.02, 0.8, 0.03, trimMat, sideX, 0.46, 0.35 + i * 1.35, { castShadow: false }));
  }
  // light switch next to the door
  group.add(box(0.1, 0.15, 0.012, trimMat, 0.78, 1.24, 0.025, { castShadow: false }));
  group.add(box(0.018, 0.05, 0.02, std(0xd8cdb8, { roughness: 0.6 }), 0.78, 1.24, 0.035, { castShadow: false }));

  // pine garland with warm fairy lights and red bows along the far wall
  const garlandPts = [];
  for (let i = 0; i <= 48; i++) {
    const x = -3.45 + (i / 48) * 6.9;
    const t = i / 48;
    garlandPts.push([x, 2.66 - Math.abs(Math.sin(t * Math.PI * 3)) * 0.14, 0.1]);
  }
  const garlandBows = [
    [-2.9, 2.6, 0.16, 1.0], [-1.75, 2.56, 0.16, 1.05], [-0.45, 2.54, 0.16, 1.1],
    [0.95, 2.56, 0.16, 1.0], [2.35, 2.6, 0.16, 1.05]
  ];
  addGarland(group, garlandPts, { step: 0.1, scale: 1.0, bows: garlandBows, lights: true, seed: 7 });

  // "Good Things Take Time" poster between the painting and the door
  const poster = makeFramedArt(0.62, 0.8, posterTexture(), 0x4a2f1c);
  poster.position.set(-0.16, 1.95, 0.03);
  group.add(poster);

  // shelf pair on the far wall (left of the painting)
  const sh1Y = 2.445, sh2Y = 2.005;
  addShelf(group, { x: -2.99, y: 2.42, z: 0.14, width: 0.82, depth: 0.22, along: 'x' });
  addShelf(group, { x: -2.99, y: 1.98, z: 0.14, width: 0.82, depth: 0.22, along: 'x' });
  addBooks(group, { x: -3.33, y: sh1Y, z: 0.15, count: 5, along: 'x' });
  const shelfPlant1 = makePottedPlant({ size: 0.72, trailing: 4 });
  shelfPlant1.position.set(-2.72, sh1Y, 0.16); shelfPlant1.rotation.y = 0.2; group.add(shelfPlant1);
  const candle1 = makeCandle(0.1, 0.018); candle1.position.set(-2.9, sh1Y, 0.16); group.add(candle1);
  const miniFrame = makeFramedArt(0.17, 0.21, nightWindowTexture(0), 0x8a6a3d);
  miniFrame.position.set(-2.72, sh2Y + 0.125, 0.12); miniFrame.rotation.x = -0.08; group.add(miniFrame);
  const whiteTree = new THREE.Group();
  const wt1 = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), std(0xf1ece0, { roughness: 0.85 })); wt1.position.y = 0.08; whiteTree.add(wt1);
  const wt2 = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.1, 6), std(0xf1ece0, { roughness: 0.85 })); wt2.position.y = 0.13; whiteTree.add(wt2);
  whiteTree.position.set(-3.02, sh2Y, 0.15); group.add(whiteTree);
  addBooks(group, { x: -3.29, y: sh2Y, z: 0.15, count: 3, along: 'x', colors: [0x27405a, 0xc9b28a, 0x7b2a2a] });
  const candle2 = makeCandle(0.08, 0.016); candle2.position.set(-2.57, sh2Y, 0.15); group.add(candle2);

  // coat rack right of the door: beige coat, plaid scarf and tree-print tote
  {
    const rx = 2.95, ry = 1.78, rz = 0.06;
    const wd = std(0x5a3a24, { roughness: 0.7 });
    group.add(box(0.95, 0.09, 0.045, wd, rx, ry, rz, { castShadow: false }));
    for (const dx of [-0.34, 0, 0.34]) {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.1, 8), std(0xd9b36a, { metalness: 0.5, roughness: 0.4 }));
      peg.rotation.x = Math.PI / 2; peg.position.set(rx + dx, ry, rz + 0.06); peg.castShadow = false; group.add(peg);
    }
    const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.5, 4, 7), std(0xcbb798, { roughness: 0.95 }));
    coat.position.set(rx - 0.34, ry - 0.33, rz + 0.1); coat.scale.set(1.0, 1.25, 0.42); coat.castShadow = false; group.add(coat);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.42, 4, 6), std(0xbea888, { roughness: 0.95 }));
    sleeve.position.set(rx - 0.41, ry - 0.3, rz + 0.14); sleeve.scale.set(0.9, 1.15, 0.4); sleeve.castShadow = false; group.add(sleeve);
    const coatPlaid = new THREE.MeshStandardMaterial({ map: plaidTexture(), roughness: 0.95 });
    group.add(box(0.11, 0.62, 0.03, coatPlaid, rx, ry - 0.33, rz + 0.09, { rz: 0.05, castShadow: false }));
    group.add(box(0.09, 0.4, 0.03, coatPlaid, rx - 0.03, ry - 0.2, rz + 0.12, { rz: -0.12, castShadow: false }));
    group.add(box(0.22, 0.3, 0.06, std(0xd8c7a6, { roughness: 0.95 }), rx + 0.34, ry - 0.42, rz + 0.1, { castShadow: false }));
    for (const s of [-1, 1]) group.add(box(0.02, 0.26, 0.02, std(0xbda986, { roughness: 0.9 }), rx + 0.34 + s * 0.07, ry - 0.19, rz + 0.11, { castShadow: false }));
    const printTree = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 5), std(0x2f5b3a, { roughness: 0.9 }));
    printTree.position.set(rx + 0.34, ry - 0.42, rz + 0.14); printTree.castShadow = false; group.add(printTree);
  }

  // big leafy plant in a woven basket (right of the door / corner)
  const basketPlant = makeBasketPlant();
  basketPlant.position.set(3.14, 0, 1.06);
  group.add(basketPlant);
  colliders.push({ type: 'circle', x: 3.14, z: 1.06, r: 0.27 });

  // floating shelves above the dresser (right wall) with books, plants, candles and a frame
  addShelf(group, { x: 3.58, y: 1.98, z: 2.98, width: 1.25, depth: 0.22, along: 'z' });
  addShelf(group, { x: 3.58, y: 2.46, z: 2.98, width: 1.25, depth: 0.22, along: 'z' });
  const rsh1Y = 2.005, rsh2Y = 2.485;
  addBooks(group, { x: 3.6, y: rsh1Y, z: 2.43, count: 5, along: 'z', colors: [0x5a3a24, 0x7b2a2a, 0x27405a, 0xc9b28a, 0x4c5b3a] });
  const rPlant = makePottedPlant({ size: 0.78, trailing: 5 });
  rPlant.position.set(3.55, rsh1Y, 3.28); rPlant.rotation.y = -0.3; group.add(rPlant);
  const rc1 = makeCandle(0.1, 0.018); rc1.position.set(3.55, rsh1Y, 3.5); group.add(rc1);
  const rFrame = makeFramedArt(0.26, 0.32, nightWindowTexture(1), 0x8a6a3d);
  rFrame.position.set(3.62, rsh2Y + 0.2, 2.62); rFrame.rotation.y = -Math.PI / 2; group.add(rFrame);
  addBooks(group, { x: 3.6, y: rsh2Y, z: 2.96, count: 3, along: 'z', colors: [0x27405a, 0xc9b28a, 0x7b2a2a] });
  const rp2 = makePottedPlant({ size: 0.68, trailing: 3 });
  rp2.position.set(3.55, rsh2Y, 3.38); rp2.rotation.y = -0.4; group.add(rp2);

  // dresser top: candle + small plant (lamp and snow globe already there)
  const drCandle = makeCandle(0.12, 0.02); drCandle.position.set(drX - 0.15, 0.93, drZ + 0.02); group.add(drCandle);
  const drPlant = makePottedPlant({ size: 0.8, trailing: 2 });
  drPlant.position.set(drX - 0.02, 0.93, drZ - 0.08); drPlant.rotation.y = 0.3; group.add(drPlant);

  // lights for room
  const hemi = new THREE.HemisphereLight(0xe6d2b4, 0x5a4232, 0.8);
  group.add(hemi);
  const moon = new THREE.DirectionalLight(0xb8ccf2, 1.25);
  moon.position.set(-5.5, 4.2, 3.4);
  moon.target.position.set(0, 0.8, 3.6); group.add(moon.target);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -5; moon.shadow.camera.right = 5; moon.shadow.camera.top = 5; moon.shadow.camera.bottom = -5;
  moon.shadow.camera.near = 0.5; moon.shadow.camera.far = 15; moon.shadow.bias = -0.0005;
  group.add(moon);
  // soft warm fill
  const warmFill = new THREE.PointLight(0xffd0a0, 1.8, 10, 2);
  warmFill.position.set(0.5, 2.4, 4.2); group.add(warmFill);
  // garland wash + lamp glow bloom
  const garlandWash = new THREE.PointLight(0xffc98a, 0.9, 8, 2);
  garlandWash.position.set(0.2, 2.55, 0.8); group.add(garlandWash);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc078, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  lampGlow.scale.setScalar(1.1); lampGlow.position.set(nsX, 0.96, nsZ + 0.05); group.add(lampGlow);
  // window glow sprite
  const winGlowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0x9fc3ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
  const winGlow = new THREE.Sprite(winGlowMat); winGlow.scale.setScalar(3.0); winGlow.position.set(-3.4, 1.9, 2.8); group.add(winGlow);

  // Textured blue knitted plush (provided GLB + image texture), sitting by the pillows
  {
    const base = (import.meta.env && import.meta.env.BASE_URL) || '/';
    const plushTex = new THREE.TextureLoader().load(`${base}soo-plush-texture.jpg`);
    plushTex.colorSpace = THREE.SRGBColorSpace;
    plushTex.anisotropy = 4;
    const plushMat = new THREE.MeshStandardMaterial({ map: plushTex, roughness: 0.94, metalness: 0 });
    new GLTFLoader().load(`${base}soo-plush.glb`, (gltf) => {
      const model = gltf.scene;
      const bbox = new THREE.Box3().setFromObject(model);
      const min = bbox.min, max = bbox.max;
      // The photo texture has white margins: map the model bbox onto the plush content bounds.
      const uMin = 1 / 940, uMax = 938 / 940;
      const vBottom = 1 - 1509 / 1673, vTop = 1 - 196 / 1673;
      model.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry;
        if (!geo.getAttribute('normal')) geo.computeVertexNormals();
        const pos = geo.getAttribute('position');
        const uv = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          const u = (pos.getX(i) - min.x) / (max.x - min.x);
          const v = (pos.getY(i) - min.y) / (max.y - min.y);
          uv[i * 2] = uMin + THREE.MathUtils.clamp(u, 0, 1) * (uMax - uMin);
          uv[i * 2 + 1] = vBottom + THREE.MathUtils.clamp(v, 0, 1) * (vTop - vBottom);
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        o.material = plushMat;
        o.castShadow = true;
        o.receiveShadow = false;
      });
      const scale = 0.30;
      const holder = new THREE.Group();
      holder.position.set(bedX - 0.02, 0.69, 2.9);
      holder.rotation.y = 0.24;
      model.scale.setScalar(scale);
      model.position.set(-((min.x + max.x) / 2) * scale, -min.y * scale, -((min.z + max.z) / 2) * scale);
      holder.add(model);
      group.add(holder);
    }, undefined, (err) => console.error('[plush] failed to load', err));
  }

  optimizeStaticMeshes(group, [doorGroup]);

  return {
    group, updaters, colliders, bounds,
    door: { group: doorGroup, light: doorLight, open: false, position: new THREE.Vector3(dfX, 0, 0), glow: doorwayGlow },
    introView: { pos: new THREE.Vector3(1.55, 1.72, 6.25), look: new THREE.Vector3(-1.75, 0.92, 2.9) },
    spawn: new THREE.Vector3(-0.55, 0, 3.35)
  };
}

// ---------- Living room decor helpers ----------
function drawHeart(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.85);
  ctx.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.75, y - s * 1.1, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.75, y - s * 1.1, x + s * 1.5, y - s * 0.2, x, y + s * 0.85);
  ctx.fill();
}

function livingArtTexture(kind = 'better') {
  return canvasTexture(512, 680, (ctx, w, h) => {
    ctx.fillStyle = '#f3ead6'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 30, w * 0.5, h * 0.42, w * 0.75);
    g.addColorStop(0, 'rgba(255,252,240,0.7)'); g.addColorStop(1, 'rgba(214,198,166,0.35)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(120,96,64,0.35)'; ctx.lineWidth = 5; ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.textAlign = 'center';
    if (kind === 'better') {
      ctx.fillStyle = '#27452f';
      for (const [yy, ww] of [[210, 150], [285, 205], [370, 260]]) {
        ctx.beginPath(); ctx.moveTo(w / 2, yy - 140); ctx.lineTo(w / 2 + ww / 2, yy); ctx.lineTo(w / 2 - ww / 2, yy); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#5a3a24'; ctx.fillRect(w / 2 - 18, 370, 36, 60);
      ctx.fillStyle = '#d9a441';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const r = i % 2 ? 10 : 24; ctx.lineTo(w / 2 + Math.cos(a) * r, 68 + Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2f2a24'; ctx.font = '600 62px Georgia, "Times New Roman", serif';
      ctx.fillText('Better', w / 2, 520);
      ctx.fillText('Together', w / 2, 588);
      drawHeart(ctx, w / 2, 640, 20, '#b32128');
    } else {
      ctx.fillStyle = '#d9a441';
      ctx.beginPath(); ctx.arc(w / 2, 190, 52, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(217,164,65,0.6)'; ctx.lineWidth = 6;
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(w / 2 + Math.cos(a) * 72, 190 + Math.sin(a) * 72); ctx.lineTo(w / 2 + Math.cos(a) * 102, 190 + Math.sin(a) * 102); ctx.stroke(); }
      ctx.fillStyle = '#2f2a24'; ctx.font = '600 56px Georgia, "Times New Roman", serif';
      ctx.fillText('A', w / 2, 368);
      ctx.fillText('Brighter', w / 2, 440);
      ctx.fillText('Tomorrow', w / 2, 512);
      drawHeart(ctx, w / 2, 588, 20, '#b32128');
    }
  });
}

function stoneTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#7a6a58'; ctx.fillRect(0, 0, w, h);
    const rows = 8, bh = h / rows;
    for (let r = 0; r < rows; r++) {
      const bw = w / 5, off = (r % 2) * bw * 0.5;
      for (let c = -1; c < 6; c++) {
        const x = c * bw + off + 2, y = r * bh + 2;
        const tone = Math.random();
        ctx.fillStyle = `rgb(${112 + tone * 34},${94 + tone * 28},${76 + tone * 24})`;
        ctx.fillRect(x, y, bw - 4, bh - 4);
        ctx.fillStyle = 'rgba(40,28,18,0.32)';
        ctx.fillRect(x, y + bh - 8, bw - 4, 4);
        ctx.strokeStyle = 'rgba(38,26,18,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(x, y, bw - 4, bh - 4);
      }
    }
  }, { repeat: [2, 2] });
}

function ceilingWoodTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#4a3120'; ctx.fillRect(0, 0, w, h);
    const planks = 8;
    for (let i = 0; i < planks; i++) {
      const y = i * h / planks;
      ctx.fillStyle = `rgb(${76 + (i * 13) % 20},${52 + (i * 7) % 14},${34 + (i * 5) % 10})`;
      ctx.fillRect(0, y, w, h / planks - 2);
      ctx.fillStyle = 'rgba(20,10,4,0.55)'; ctx.fillRect(0, y + h / planks - 3, w, 4);
    }
    for (let k = 0; k < 260; k++) {
      ctx.strokeStyle = `rgba(24,12,5,${0.05 + Math.random() * 0.08})`; ctx.lineWidth = 1;
      ctx.beginPath(); const yy = Math.random() * h; ctx.moveTo(Math.random() * w, yy); ctx.lineTo(Math.random() * w, yy + (Math.random() - 0.5) * 4); ctx.stroke();
    }
  }, { repeat: [3, 3] });
}

function snowflakeRugTexture() {
  return canvasTexture(1024, 768, (ctx, w, h) => {
    ctx.fillStyle = '#efe6d2'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4500; i++) {
      ctx.fillStyle = `rgba(180,165,140,${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    const inset = 30;
    ctx.strokeStyle = '#7c1c22'; ctx.lineWidth = 26; ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    ctx.strokeStyle = '#2c4a37'; ctx.lineWidth = 18; ctx.strokeRect(inset + 30, inset + 30, w - (inset + 30) * 2, h - (inset + 30) * 2);
    ctx.strokeStyle = '#8a2026'; ctx.lineWidth = 8; ctx.strokeRect(inset + 50, inset + 50, w - (inset + 50) * 2, h - (inset + 50) * 2);
    ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = 6; ctx.strokeRect(inset + 62, inset + 62, w - (inset + 62) * 2, h - (inset + 62) * 2);
    const drawFlake = (cx, cy, r, alpha = 0.85) => {
      ctx.save(); ctx.translate(cx, cy);
      ctx.strokeStyle = `rgba(255,255,255,${alpha})`; ctx.lineWidth = r * 0.12; ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(150,160,170,0.45)'; ctx.shadowBlur = r * 0.25;
      for (let k = 0; k < 6; k++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r); ctx.stroke();
        for (const d of [0.45, 0.72]) {
          ctx.beginPath();
          ctx.moveTo(0, -r * d); ctx.lineTo(r * 0.22, -r * (d + 0.16));
          ctx.moveTo(0, -r * d); ctx.lineTo(-r * 0.22, -r * (d + 0.16));
          ctx.stroke();
        }
      }
      ctx.restore();
    };
    const flakes = [
      [0.2, 0.25, 58], [0.42, 0.5, 74], [0.66, 0.28, 60], [0.82, 0.62, 68], [0.28, 0.72, 66],
      [0.56, 0.76, 52], [0.74, 0.82, 44], [0.14, 0.52, 46], [0.5, 0.18, 40], [0.9, 0.3, 38], [0.08, 0.82, 42]
    ];
    for (const [fx, fy, r] of flakes) drawFlake(w * fx, h * fy, r, 0.8);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.35})`;
      ctx.beginPath(); ctx.arc(w * (0.07 + Math.random() * 0.86), h * (0.07 + Math.random() * 0.86), 1 + Math.random() * 2.5, 0, Math.PI * 2); ctx.fill();
    }
  });
}

function beamTexture() {
  return canvasTexture(64, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, 'rgba(255,250,220,0.95)');
    g.addColorStop(0.35, 'rgba(255,214,120,0.65)');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const eg = ctx.createLinearGradient(0, 0, w, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0.9)');
    eg.addColorStop(0.3, 'rgba(0,0,0,0)');
    eg.addColorStop(0.7, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = eg; ctx.fillRect(0, 0, w, h);
  });
}

function raysTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 14; i++) {
      ctx.save();
      ctx.rotate((i / 14) * Math.PI * 2);
      const len = i % 2 ? 108 : 122;
      const rg = ctx.createLinearGradient(0, 0, 0, -len);
      rg.addColorStop(0, 'rgba(255,244,200,0.85)');
      rg.addColorStop(0.5, 'rgba(255,206,110,0.35)');
      rg.addColorStop(1, 'rgba(255,180,70,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(-5, 0); ctx.lineTo(0, -len); ctx.lineTo(5, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, 46);
    cg.addColorStop(0, 'rgba(255,252,235,0.95)');
    cg.addColorStop(0.5, 'rgba(255,214,130,0.45)');
    cg.addColorStop(1, 'rgba(255,180,70,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill();
  });
}

function tartanTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8f1c22'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = i * 64;
      ctx.fillStyle = 'rgba(22,50,36,0.9)'; ctx.fillRect(x + 6, 0, 22, h);
      ctx.fillStyle = 'rgba(20,20,22,0.5)'; ctx.fillRect(x + 34, 0, 6, h);
      ctx.fillStyle = 'rgba(245,228,200,0.75)'; ctx.fillRect(x + 48, 0, 4, h);
      ctx.fillStyle = 'rgba(245,228,200,0.4)'; ctx.fillRect(x + 55, 0, 2, h);
    }
    ctx.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 4; i++) {
      const y = i * 64;
      ctx.fillStyle = 'rgba(24,58,40,0.75)'; ctx.fillRect(0, y + 6, w, 22);
      ctx.fillStyle = 'rgba(25,20,20,0.55)'; ctx.fillRect(0, y + 34, w, 6);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 4; i++) {
      const y = i * 64;
      ctx.fillStyle = 'rgba(245,228,200,0.5)'; ctx.fillRect(0, y + 48, w, 4);
      ctx.fillStyle = 'rgba(165,45,45,0.35)'; ctx.fillRect(0, y + 55, w, 3);
    }
  });
}

function fireFlameTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, 'rgba(255,236,170,1)');
    grad.addColorStop(0.35, 'rgba(255,160,52,0.95)');
    grad.addColorStop(0.75, 'rgba(220,70,18,0.55)');
    grad.addColorStop(1, 'rgba(140,30,8,0)');
    const flame = (x, base, ww, hh, sway) => {
      ctx.beginPath();
      ctx.moveTo(x - ww / 2, base);
      ctx.bezierCurveTo(x - ww * 0.7, base - hh * 0.35, x - ww * 0.15 + sway, base - hh * 0.65, x + sway, base - hh);
      ctx.bezierCurveTo(x + ww * 0.2 + sway, base - hh * 0.62, x + ww * 0.7, base - hh * 0.3, x + ww / 2, base);
      ctx.closePath(); ctx.fill();
    };
    ctx.fillStyle = grad;
    flame(w * 0.5, h * 0.97, w * 0.62, h * 0.86, 10);
    ctx.globalCompositeOperation = 'lighter';
    flame(w * 0.34, h * 0.97, w * 0.36, h * 0.62, -12);
    flame(w * 0.68, h * 0.97, w * 0.38, h * 0.72, 14);
    ctx.fillStyle = 'rgba(255,248,214,0.9)';
    flame(w * 0.5, h * 0.97, w * 0.28, h * 0.5, 4);
  });
}

function snowflakeTexture(color = 'rgba(255,255,255,0.95)') {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(11, -35); ctx.moveTo(0, -24); ctx.lineTo(-11, -35); ctx.stroke();
    }
  });
}

function makeStocking(color, decalColor = 'rgba(255,255,255,0.95)') {
  const g = new THREE.Group();
  const m = std(color, { roughness: 0.95 });
  const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 5, 8), m);
  leg.scale.set(0.72, 1, 1); leg.position.set(0, -0.12, 0); g.add(leg);
  const foot = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), m);
  foot.scale.set(0.72, 0.82, 1.35); foot.position.set(0, -0.3, 0.075); g.add(foot);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 0.1, 10), std(0xf4efe4, { roughness: 1 }));
  cuff.scale.z = 0.85; cuff.position.set(0, 0.06, 0); g.add(cuff);
  const decMat = new THREE.MeshBasicMaterial({ map: snowflakeTexture(decalColor), transparent: true, depthWrite: false });
  const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), decMat);
  dec.position.set(0, -0.13, 0.09); g.add(dec);
  const dec2 = dec.clone(); dec2.position.set(0, -0.31, 0.205); dec2.scale.setScalar(0.85); g.add(dec2);
  return g;
}

function makeSnowGlobe() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.07, 12), std(0x5a3a24, { roughness: 0.55 }));
  base.position.y = 0.035; g.add(base);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), new THREE.MeshStandardMaterial({ color: 0xcfe4f5, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.1, depthWrite: false }));
  glass.position.y = 0.15; g.add(glass);
  const snowBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.03, 12), std(0xf4f7fb, { roughness: 0.9 }));
  snowBase.position.y = 0.085; g.add(snowBase);
  const tree = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 7), std(0x1e5a38, { roughness: 0.9 }));
  tree.position.y = 0.155; g.add(tree);
  g.add(box(0.045, 0.04, 0.04, std(0x9a3a2a), 0.035, 0.115, 0.02));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xbfe0ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(0.4); glow.position.y = 0.15; g.add(glow);
  return g;
}

function makeLantern(scale = 1) {
  const g = new THREE.Group();
  const wood = std(0x3f2a1a, { roughness: 0.7 });
  const metal = std(0x8a6a3d, { metalness: 0.6, roughness: 0.4 });
  g.add(box(0.17, 0.03, 0.17, wood, 0, 0.015, 0));
  g.add(box(0.16, 0.025, 0.16, wood, 0, 0.26, 0));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.2, 0.13), new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa94d, emissiveIntensity: 0.9, transparent: true, opacity: 0.42, roughness: 0.2 }));
  glass.position.y = 0.14; g.add(glass);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.018, 0.23, 0.018, metal, sx * 0.078, 0.145, sz * 0.078));
  const candle = makeCandle(0.09, 0.02); candle.position.y = 0.04; g.add(candle);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.01, 5, 12, Math.PI), metal);
  handle.position.y = 0.28; g.add(handle);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.08, 4), wood);
  roof.position.y = 0.31; roof.rotation.y = Math.PI / 4; g.add(roof);
  g.scale.setScalar(scale);
  return g;
}

function makeMiniHouse() {
  const g = new THREE.Group();
  g.add(box(0.12, 0.1, 0.1, std(0xb45a3a, { roughness: 0.8 }), 0, 0.05, 0));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.085, 4), std(0xf0e8da, { roughness: 0.85 }));
  roof.rotation.y = Math.PI / 4; roof.position.y = 0.14; g.add(roof);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.035), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    w.position.set(sx * 0.03, 0.06, 0.051); g.add(w);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffb45e, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(0.28); glow.position.y = 0.06; g.add(glow);
  return g;
}

function makeSnowman() {
  const g = new THREE.Group();
  const white = std(0xf4f1ea, { roughness: 0.9 });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), white); b1.position.y = 0.07; g.add(b1);
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), white); b2.position.y = 0.155; g.add(b2);
  const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), white); b3.position.y = 0.215; g.add(b3);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.045, 10), std(0x1f1c1a)); hat.position.y = 0.255; g.add(hat);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 5, 10), std(0xb32328)); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.19; g.add(scarf);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.03, 6), std(0xe07a2c)); nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.215, 0.05); g.add(nose);
  return g;
}

function makeBookshelf({ width = 1.3, height = 2.2, depth = 0.34 } = {}) {
  const g = new THREE.Group();
  const wood = std(0x3d2a1b, { roughness: 0.8 });
  const woodDark = std(0x281a11, { roughness: 0.86 });
  g.add(box(width, height, 0.04, woodDark, 0, height / 2, -depth / 2 + 0.02));
  g.add(box(0.07, height, depth, wood, -width / 2 + 0.035, height / 2, 0));
  g.add(box(0.07, height, depth, wood, width / 2 - 0.035, height / 2, 0));
  const shelfYs = [0.06, 0.6, 1.12, 1.64, 2.16];
  for (const y of shelfYs) g.add(box(width, 0.055, depth, wood, 0, y, 0));
  g.userData.shelfYs = shelfYs;
  return g;
}

export function buildLivingRoom() {
  const group = new THREE.Group();
  const updaters = [];
  const colliders = [];
  const bounds = { minX: -4.45, maxX: 4.45, minZ: -8.15, maxZ: 3.35 };
  const roomW = 10, roomD = 18.5;
  const floorCenterZ = -0.3;
  const wallH = 3.28, wt = 0.14;

  // floor
  const floorTex = woodFloorTexture();
  floorTex.repeat.set(3, 5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), new THREE.MeshStandardMaterial({ map: floorTex, color: 0xd8b090, roughness: 0.46, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, floorCenterZ); floor.receiveShadow = true; group.add(floor);

  // ceiling + beams
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), new THREE.MeshStandardMaterial({ map: ceilingWoodTexture(), roughness: 0.88 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, wallH, floorCenterZ); group.add(ceiling);
  const beamMat = std(0x4a3120, { roughness: 0.85 });
  for (const z of [4.6, 2.4, 0.2, -2.0, -4.2, -6.4, -8.6]) {
    group.add(box(roomW - 0.1, 0.18, 0.2, beamMat, 0, wallH - 0.09, z, { castShadow: false }));
  }

  // walls
  const wallMat = std(0x4a5940, { roughness: 0.94 });
  const wainMat = std(0x2e3f30, { roughness: 0.9 });
  const trimMat = std(0xe9dcc2, { roughness: 0.72 });
  const railMat = std(0x4a3220, { roughness: 0.75 });
  group.add(box(roomW, wallH, wt, wallMat, 0, wallH / 2, -9.56, { castShadow: false }));
  group.add(box(wt, wallH, roomD, wallMat, -5.06, wallH / 2, floorCenterZ, { castShadow: false }));
  group.add(box(wt, wallH, roomD, wallMat, 5.06, wallH / 2, floorCenterZ, { castShadow: false }));
  // wainscot
  group.add(box(roomW - 0.08, 0.98, 0.04, wainMat, 0, 0.49, -9.48, { castShadow: false }));
  group.add(box(0.04, 0.98, roomD - 0.08, wainMat, -4.98, 0.49, floorCenterZ, { castShadow: false }));
  group.add(box(0.04, 0.98, roomD - 0.08, wainMat, 4.98, 0.49, floorCenterZ, { castShadow: false }));
  group.add(box(roomW - 0.04, 0.07, 0.06, railMat, 0, 1.0, -9.46, { castShadow: false }));
  group.add(box(0.06, 0.07, roomD - 0.04, railMat, -4.95, 1.0, floorCenterZ, { castShadow: false }));
  group.add(box(0.06, 0.07, roomD - 0.04, railMat, 4.95, 1.0, floorCenterZ, { castShadow: false }));
  const battenMat = std(0x263528, { roughness: 0.9 });
  for (let i = 0; i < 8; i++) {
    group.add(box(0.035, 0.82, 0.025, battenMat, -4.3 + i * 1.23, 0.47, -9.455, { castShadow: false }));
  }
  for (let i = 0; i < 14; i++) {
    const z = 3.6 - i * 1.0;
    for (const sx of [-1, 1]) group.add(box(0.025, 0.82, 0.035, battenMat, sx * 4.955, 0.47, z, { castShadow: false }));
  }
  // baseboards
  group.add(box(roomW, 0.14, 0.06, trimMat, 0, 0.07, -9.44, { castShadow: false }));
  group.add(box(0.06, 0.14, roomD, trimMat, -4.94, 0.07, floorCenterZ, { castShadow: false }));
  group.add(box(0.06, 0.14, roomD, trimMat, 4.94, 0.07, floorCenterZ, { castShadow: false }));
  // crown
  group.add(box(roomW, 0.12, 0.09, trimMat, 0, wallH - 0.08, -9.43, { castShadow: false }));
  group.add(box(0.09, 0.12, roomD, trimMat, -4.93, wallH - 0.08, floorCenterZ, { castShadow: false }));
  group.add(box(0.09, 0.12, roomD, trimMat, 4.93, wallH - 0.08, floorCenterZ, { castShadow: false }));

  // Window on right wall
  const winTex = nightWindowTexture(0);
  const winPanel = makeWindowPanel({ width: 2.35, height: 1.72, nightTex: winTex, snowCount: 200, curtainColor: 0x8a1c22 });
  winPanel.rotation.y = -Math.PI / 2;
  winPanel.position.set(4.94, 1.86, -4.55);
  group.add(winPanel);
  updaters.push(winPanel.userData.snow.update);

  // Fireplace on left wall
  const fpZ = -2.75;
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.9 });
  const stoneDark = std(0x5a4c3e, { roughness: 0.92 });
  group.add(box(0.46, wallH, 2.24, stoneMat, -4.79, wallH / 2, fpZ));
  group.add(box(0.82, 0.13, 2.42, stoneMat, -4.46, 0.065, fpZ));
  // firebox opening
  group.add(box(0.14, 1.0, 1.2, std(0x120d0a, { roughness: 1 }), -4.53, 0.56, fpZ));
  group.add(box(0.2, 1.16, 0.13, stoneDark, -4.52, 0.58, fpZ - 0.66));
  group.add(box(0.2, 1.16, 0.13, stoneDark, -4.52, 0.58, fpZ + 0.66));
  group.add(box(0.2, 0.15, 1.45, stoneDark, -4.52, 1.16, fpZ));
  // mantel shelf
  const mantelMat = std(0x5a3d27, { roughness: 0.62 });
  group.add(box(0.62, 0.13, 2.52, mantelMat, -4.55, 1.71, fpZ));
  group.add(box(0.5, 0.09, 2.36, std(0x46301f, { roughness: 0.7 }), -4.6, 1.62, fpZ));
  // flames
  const flames = [];
  const flameTex = fireFlameTexture();
  for (const [yy, zz, ww, hh, op] of [[0.58, 0, 1.02, 0.94, 0.95], [0.52, -0.28, 0.56, 0.68, 0.8], [0.54, 0.26, 0.58, 0.72, 0.8]]) {
    const fm = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), fm);
    fp.rotation.y = Math.PI / 2; fp.position.set(-4.38, yy, fpZ + zz); group.add(fp); flames.push(fp);
  }
  // logs + embers
  const logMat = std(0x352016, { roughness: 0.95 });
  for (const [yy, zz, rot] of [[0.21, 0.2, 0.12], [0.21, -0.18, -0.1], [0.31, 0.02, 0.04]]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.62, 10), logMat);
    log.rotation.x = Math.PI / 2; log.rotation.z = rot; log.position.set(-4.3, yy, fpZ + zz); log.castShadow = false; group.add(log);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff8a30 }));
    ember.position.set(-4.3, yy + 0.03, fpZ + zz + 0.1); group.add(ember);
  }
  const fireLight = new THREE.PointLight(0xff9447, 4.8, 12, 2);
  fireLight.position.set(-4.05, 0.85, fpZ); group.add(fireLight);
  const emberGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff9a45, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  emberGlow.scale.setScalar(1.9); emberGlow.position.set(-4.2, 0.5, fpZ); group.add(emberGlow);

  // mantel garland + lights + bows
  const mantelPts = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    mantelPts.push([-4.24 - Math.sin(t * Math.PI * 3) * 0.02, 1.93 - Math.abs(Math.sin(t * Math.PI * 3)) * 0.14, fpZ - 1.12 + t * 2.24]);
  }
  addGarland(group, mantelPts, {
    step: 0.09, scale: 0.85, zJitter: 0.02, lights: true, seed: 21,
    bows: [
      [-4.18, 1.92, fpZ - 0.78, 1.15, Math.PI / 2],
      [-4.18, 1.92, fpZ, 1.15, Math.PI / 2],
      [-4.18, 1.92, fpZ + 0.78, 1.15, Math.PI / 2]
    ]
  });
  const mantelLightPts = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    mantelLightPts.push([-4.2, 1.95 - Math.abs(Math.sin(t * Math.PI * 3)) * 0.12, fpZ - 1.1 + t * 2.2]);
  }
  buildStringLightCurve(mantelLightPts, group, ['#ffd27a', '#ffb36b', '#fff3c4']);

  // stockings on the mantel
  const stockCols = [0x1f6a45, 0xf2ede1, 0xa8232a];
  for (let i = 0; i < 3; i++) {
    const st = makeStocking(stockCols[i], i === 1 ? 'rgba(170,32,38,0.95)' : 'rgba(255,255,255,0.95)');
    st.position.set(-4.25, 1.58, fpZ - 0.68 + i * 0.68);
    st.rotation.y = Math.PI / 2;
    st.scale.setScalar(1.15);
    group.add(st);
  }
  // mantel decor
  const mCandle1 = makeCandle(0.2, 0.03); mCandle1.position.set(-4.5, 1.775, fpZ - 1.08); group.add(mCandle1);
  const mCandle2 = makeCandle(0.13, 0.024); mCandle2.position.set(-4.42, 1.775, fpZ - 0.96); group.add(mCandle2);
  const globe = makeSnowGlobe(); globe.position.set(-4.52, 1.775, fpZ - 0.42); group.add(globe);
  const mPlant = makePottedPlant({ size: 0.8, trailing: 5, potTop: 0.062, potBottom: 0.046, potH: 0.095 });
  mPlant.position.set(-4.5, 1.775, fpZ + 0.42); mPlant.rotation.y = Math.PI / 2; group.add(mPlant);
  const mHouse = makeMiniHouse(); mHouse.position.set(-4.5, 1.775, fpZ + 0.95); mHouse.rotation.y = Math.PI / 2; group.add(mHouse);
  const betterArt = makeFramedArt(0.78, 1.02, livingArtTexture('better'), 0x3a2618);
  betterArt.rotation.y = Math.PI / 2;
  betterArt.position.set(-4.545, 2.56, fpZ);
  group.add(betterArt);
  // hearth candles + plants
  const hCandle1 = makeCandle(0.24, 0.042); hCandle1.position.set(-4.22, 0.13, -1.74); hCandle1.scale.setScalar(1.15); group.add(hCandle1);
  const hCandle2 = makeCandle(0.16, 0.036); hCandle2.position.set(-4.34, 0.13, -1.56); group.add(hCandle2);
  const hPlant1 = makePottedPlant({ size: 1.0, potTop: 0.07, potBottom: 0.052, potH: 0.1 });
  hPlant1.position.set(-4.26, 0.13, -3.68); group.add(hPlant1);
  const hPlant2 = makePottedPlant({ size: 0.82, trailing: 4, potTop: 0.06, potBottom: 0.045, potH: 0.085 });
  hPlant2.position.set(-4.42, 0.13, -3.48); hPlant2.rotation.y = Math.PI / 2; group.add(hPlant2);
  colliders.push({ type: 'box', minX: -5.2, maxX: -3.95, minZ: fpZ - 1.25, maxZ: fpZ + 1.25 });

  // built-in shelves on the left wall past the fireplace
  const lshX = -4.84;
  {
    const shW = 1.55, shCz = -5.65;
    for (const yy of [0.9, 1.35, 1.8, 2.25, 2.68]) addShelf(group, { x: lshX, y: yy, z: shCz, width: shW, depth: 0.26, along: 'z' });
    const woodD = std(0x33241a, { roughness: 0.85 });
    for (const dz of [-shW / 2, shW / 2]) group.add(box(0.28, 1.86, 0.06, woodD, lshX, 1.79, shCz + dz, { castShadow: false }));
    group.add(box(0.025, 1.86, shW, woodD, -4.935, 1.79, shCz, { castShadow: false }));
    const y0 = 0.923, y1 = 1.373, y2 = 1.823, y3 = 2.273, y4 = 2.703;
    addBooks(group, { x: lshX, y: y0, z: -6.34, count: 4, along: 'z', colors: [0x7b2a2a, 0x27405a, 0x4c5b3a, 0xc9b28a], size: 0.9 });
    const h1 = makeMiniHouse(); h1.position.set(lshX, y0, -5.92); h1.rotation.y = Math.PI / 2; group.add(h1);
    const sm1 = makeSnowman(); sm1.position.set(lshX, y0, -5.7); sm1.rotation.y = Math.PI / 2; sm1.scale.setScalar(1.15); group.add(sm1);
    const c1 = makeCandle(0.09, 0.018); c1.position.set(lshX, y0, -5.48); group.add(c1);
    const p1 = makePottedPlant({ size: 0.72, trailing: 4, potTop: 0.058, potBottom: 0.044, potH: 0.08 });
    p1.position.set(lshX, y0, -5.1); p1.rotation.y = Math.PI / 2; group.add(p1);

    addBooks(group, { x: lshX, y: y1, z: -6.32, count: 5, along: 'z', colors: [0x5a3a24, 0x7b2a2a, 0x27405a, 0xc9b28a, 0x4c5b3a], size: 0.9 });
    const c2 = makeCandle(0.11, 0.02); c2.position.set(lshX, y1, -5.55); group.add(c2);
    const p2 = makePottedPlant({ size: 0.78, trailing: 5, potTop: 0.06, potBottom: 0.045, potH: 0.085 });
    p2.position.set(lshX, y1, -5.12); p2.rotation.y = Math.PI / 2; group.add(p2);

    addBooks(group, { x: lshX, y: y2, z: -6.34, count: 3, along: 'z', colors: [0x27405a, 0xc9b28a, 0x7b2a2a], size: 0.9 });
    const p3 = makePottedPlant({ size: 0.86, potTop: 0.07, potBottom: 0.052, potH: 0.1 });
    p3.position.set(lshX, y2, -5.74); group.add(p3);
    const c3 = makeCandle(0.1, 0.018); c3.position.set(lshX, y2, -5.36); group.add(c3);
    const sm2 = makeSnowman(); sm2.position.set(lshX, y2, -5.08); sm2.rotation.y = Math.PI / 2; sm2.scale.setScalar(0.95); group.add(sm2);

    addBooks(group, { x: lshX, y: y3, z: -6.32, count: 4, along: 'z', colors: [0x4c5b3a, 0x7b2a2a, 0x5a3a24, 0x27405a], size: 0.9 });
    const h2 = makeMiniHouse(); h2.position.set(lshX, y3, -5.94); h2.rotation.y = Math.PI / 2; h2.scale.setScalar(0.9); group.add(h2);
    const p4 = makePottedPlant({ size: 0.76, trailing: 6, potTop: 0.06, potBottom: 0.045, potH: 0.085 });
    p4.position.set(lshX, y3, -5.32); p4.rotation.y = Math.PI / 2; group.add(p4);
    const c4 = makeCandle(0.09, 0.018); c4.position.set(lshX, y3, -4.98); group.add(c4);

    const p5 = makePottedPlant({ size: 0.8, trailing: 7, potTop: 0.062, potBottom: 0.046, potH: 0.088 });
    p5.position.set(lshX, y4, -6.05); p5.rotation.y = Math.PI / 2; group.add(p5);
    const c5 = makeCandle(0.12, 0.022); c5.position.set(lshX, y4, -5.55); group.add(c5);
    const sm3 = makeSnowman(); sm3.position.set(lshX, y4, -5.3); sm3.rotation.y = Math.PI / 2; sm3.scale.setScalar(0.9); group.add(sm3);
  }

  // Wreath on the back wall left of the tree
  const wreath = makeWreath(0.3);
  wreath.scale.setScalar(1.65);
  wreath.position.set(-2.95, 2.2, -9.4);
  group.add(wreath);

  // back wall pine garland with lights & bows
  const backPts = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64;
    const swag = Math.abs(Math.sin(t * Math.PI * 5));
    backPts.push([-4.78 + t * 9.56, 2.76 - swag * 0.16, -9.39]);
  }
  addGarland(group, backPts, {
    step: 0.12, scale: 1.15, lights: true, seed: 31,
    bows: [
      [-4.2, 2.76, -9.33, 1.85, 0], [-2.3, 2.76, -9.33, 1.85, 0], [-0.4, 2.76, -9.33, 1.9, 0],
      [1.5, 2.76, -9.33, 1.85, 0], [3.4, 2.76, -9.33, 1.85, 0], [4.5, 2.76, -9.33, 1.65, 0]
    ]
  });

  // perimeter ceiling garland (left, back, right)
  {
    const topBack = [];
    for (let i = 0; i <= 46; i++) {
      const t = i / 46;
      topBack.push([-4.82 + t * 9.64, 3.04 - Math.abs(Math.sin(t * Math.PI * 5)) * 0.08, -9.3]);
    }
    addGarland(group, topBack, {
      step: 0.16, scale: 1.35, zJitter: 0.04, lights: true, seed: 41,
      bows: [[-4.0, 3.02, -9.24, 2.05, 0], [-2.0, 3.02, -9.24, 2.05, 0], [0, 3.02, -9.24, 2.1, 0], [2.0, 3.02, -9.24, 2.05, 0], [4.0, 3.02, -9.24, 2.05, 0]]
    });
    const topLeft = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      topLeft.push([-4.84, 3.04 - Math.abs(Math.sin(t * Math.PI * 6)) * 0.08, 3.1 - t * 12.4]);
    }
    addGarland(group, topLeft, {
      step: 0.16, scale: 1.35, zJitter: 0.03, lights: true, seed: 42,
      bows: [[-4.76, 3.02, 1.6, 2.0, Math.PI / 2], [-4.76, 3.02, -1.8, 2.0, Math.PI / 2], [-4.76, 3.02, -5.2, 2.0, Math.PI / 2], [-4.76, 3.02, -8.4, 2.0, Math.PI / 2]]
    });
    const topRight = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      topRight.push([4.84, 3.04 - Math.abs(Math.sin(t * Math.PI * 6)) * 0.08, 3.1 - t * 12.4]);
    }
    addGarland(group, topRight, {
      step: 0.16, scale: 1.35, zJitter: 0.03, lights: true, seed: 43,
      bows: [[4.76, 3.02, 1.6, 2.0, -Math.PI / 2], [4.76, 3.02, -1.8, 2.0, -Math.PI / 2], [4.76, 3.02, -5.2, 2.0, -Math.PI / 2], [4.76, 3.02, -8.4, 2.0, -Math.PI / 2]]
    });
  }

  // bookshelf right of the tree
  {
    const bsX = 2.62, bsZ = -9.3;
    const shelf = makeBookshelf({ width: 1.34, height: 2.2, depth: 0.34 });
    shelf.position.set(bsX, 0, bsZ);
    group.add(shelf);
    const ys = shelf.userData.shelfYs.map(y => y + 0.03);
    addBooks(group, { x: bsX - 0.56, y: ys[0], z: bsZ + 0.01, count: 6, size: 0.92 });
    const bc1 = makeCandle(0.12, 0.022); bc1.position.set(bsX + 0.34, ys[0], bsZ + 0.03); group.add(bc1);
    addBooks(group, { x: bsX - 0.56, y: ys[1], z: bsZ + 0.01, count: 4, size: 0.92, colors: [0x7b2a2a, 0xc9b28a, 0x27405a, 0x4c5b3a] });
    const bc2 = makeCandle(0.1, 0.02); bc2.position.set(bsX + 0.02, ys[1], bsZ + 0.03); group.add(bc2);
    const bp1 = makePottedPlant({ size: 0.76, trailing: 4, potTop: 0.06, potBottom: 0.045, potH: 0.085 });
    bp1.position.set(bsX + 0.38, ys[1], bsZ + 0.02); bp1.rotation.y = Math.PI / 2; group.add(bp1);
    addBooks(group, { x: bsX - 0.56, y: ys[2], z: bsZ + 0.01, count: 5, size: 0.95, colors: [0x27405a, 0x4c5b3a, 0x7b2a2a, 0x5a3a24, 0xc9b28a] });
    const bc3 = makeCandle(0.11, 0.02); bc3.position.set(bsX + 0.42, ys[2], bsZ + 0.03); group.add(bc3);
    addBooks(group, { x: bsX - 0.56, y: ys[3], z: bsZ + 0.01, count: 4, size: 0.9, colors: [0x8a6a3d, 0x27405a, 0x7b2a2a, 0x4c5b3a] });
    const bc4 = makeCandle(0.14, 0.024); bc4.position.set(bsX + 0.18, ys[3], bsZ + 0.03); group.add(bc4);
    const bc5 = makeCandle(0.09, 0.018); bc5.position.set(bsX + 0.32, ys[3], bsZ + 0.03); group.add(bc5);
    const bp2 = makePottedPlant({ size: 0.7, trailing: 5, potTop: 0.056, potBottom: 0.042, potH: 0.08 });
    bp2.position.set(bsX + 0.5, ys[3], bsZ + 0.02); bp2.rotation.y = Math.PI / 2; group.add(bp2);
    // top: reindeer plush + trailing greenery
    const deer = makePlush(); deer.scale.setScalar(0.82); deer.position.set(bsX + 0.06, 2.19, bsZ + 0.02); deer.rotation.y = 0.18; group.add(deer);
    const bp3 = makePottedPlant({ size: 0.74, trailing: 5, potTop: 0.058, potBottom: 0.044, potH: 0.082 });
    bp3.position.set(bsX - 0.46, 2.19, bsZ + 0.02); bp3.rotation.y = Math.PI / 2; group.add(bp3);
  }

  // tripod floor lamp
  const flX = 3.5, flZ = -6.95;
  const legMat = std(0x5a3d27, { roughness: 0.65 });
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3 + 0.4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.024, 1.54, 8), legMat);
    leg.position.set(flX + Math.cos(a) * 0.13, 0.74, flZ + Math.sin(a) * 0.13);
    leg.rotation.z = -Math.cos(a) * 0.17; leg.rotation.x = Math.sin(a) * 0.17;
    leg.castShadow = false; group.add(leg);
  }
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.2, 8), std(0x8a6a3d, { metalness: 0.6, roughness: 0.35 }));
  lampStem.position.set(flX, 1.55, flZ); group.add(lampStem);
  const flShade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.32, 0.36, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xf3e2c0, emissive: 0xffbf77, emissiveIntensity: 1.15, roughness: 0.9, side: THREE.DoubleSide }));
  flShade.position.set(flX, 1.78, flZ); group.add(flShade);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc078, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }));
  lampGlow.scale.setScalar(1.25); lampGlow.position.set(flX, 1.74, flZ); group.add(lampGlow);
  const flLight = new THREE.PointLight(0xffc27a, 3.2, 8, 2);
  flLight.position.set(flX, 1.72, flZ); group.add(flLight);
  colliders.push({ type: 'circle', x: flX, z: flZ, r: 0.34 });

  // "A Brighter Tomorrow" framed art on right wall
  const brightArt = makeFramedArt(0.66, 0.86, livingArtTexture('bright'), 0x3a2618);
  brightArt.rotation.y = -Math.PI / 2;
  brightArt.position.set(4.978, 2.18, -1.7);
  group.add(brightArt);

  // big leafy plant in a basket near sofa/window + small window-sill plant
  const bigPlant = makeBasketPlant();
  bigPlant.scale.setScalar(1.75);
  bigPlant.position.set(4.42, 0, -0.18);
  group.add(bigPlant);
  colliders.push({ type: 'circle', x: 4.42, z: -0.18, r: 0.42 });
  const sillPlant = makePottedPlant({ size: 0.9, trailing: 5, potTop: 0.066, potBottom: 0.05, potH: 0.095 });
  sillPlant.position.set(4.78, 0.92, -3.58); sillPlant.rotation.y = -Math.PI / 2; group.add(sillPlant);

  // snowflake rug with red & green border stripes
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 4.4), new THREE.MeshStandardMaterial({ map: snowflakeRugTexture(), roughness: 0.97 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0.75, 0.014, -4.35); rug.receiveShadow = true; group.add(rug);

  // Christmas tree
  const tree = buildChristmasTree();
  tree.group.position.set(0, 0, -7.05);
  tree.group.scale.set(0.96, 0.54, 0.96);
  group.add(tree.group);
  // red ribbon spiralling around the tree
  {
    const ribbonMat = std(0xb01f2a, { roughness: 0.55, metalness: 0.08 });
    const pts = [];
    const localTop = 5.04;
    for (let i = 0; i <= 96; i++) {
      const t = i / 96;
      const localY = 1.35 + t * 3.2;
      const frac = THREE.MathUtils.clamp((localY - 1.05) / (localTop - 1.05), 0, 1);
      const rr = (1.78 * (1 - frac * 0.86) + 0.04) * 1.12;
      const ang = 0.6 + t * Math.PI * 2 * 2.35;
      pts.push(new THREE.Vector3(Math.cos(ang) * rr, localY, Math.sin(ang) * rr));
    }
    const ribbon = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.065, 6, false), ribbonMat);
    ribbon.castShadow = false;
    tree.group.add(ribbon);
  }
  colliders.push({ type: 'circle', x: 0, z: -7.05, r: 1.78 });

  // gifts around the tree
  const giftDefs = [
    [-0.62, -5.15, 0.4, 0.3, 0.38, 0x35598a, 0xe2bd77, 0.2],
    [0.0, -5.12, 0.34, 0.26, 0.34, 0xd8a63a, 0x8e1a1f, 0.45],
    [-1.15, -5.4, 0.46, 0.34, 0.42, 0xa8232a, 0xf1e7d2, 0.35],
    [-1.65, -5.72, 0.44, 0.3, 0.4, 0xf1e7d2, 0xa8232a, -0.2],
    [-1.85, -5.32, 0.4, 0.28, 0.36, 0x2c6b48, 0xe2bd77, 0.1],
    [-2.15, -6.4, 0.52, 0.4, 0.48, 0x2c6b48, 0xe2bd77, 0.25],
    [-2.22, -7.1, 0.44, 0.34, 0.4, 0x7a1830, 0xe2bd77, -0.2],
    [1.95, -5.45, 0.46, 0.34, 0.42, 0xf1e7d2, 0xa8232a, 0.25],
    [2.15, -6.25, 0.44, 0.32, 0.4, 0x2c6b48, 0xe2bd77, -0.2],
    [2.0, -6.95, 0.42, 0.3, 0.38, 0x35598a, 0xe2bd77, 0.3],
    [2.56, -7.2, 0.5, 0.36, 0.44, 0xa8232a, 0xe2bd77, 0.05],
    [1.65, -6.0, 0.36, 0.28, 0.34, 0xa8232a, 0xf1e7d2, -0.35]
  ];
  for (const [gx, gz, gw, gh, gd, col, rib, rot] of giftDefs) {
    const gift = makeGiftBox(gw, gh, gd, col, rib);
    gift.position.set(gx, 0.02, gz); gift.rotation.y = rot; group.add(gift);
  }

  // Special "FOR SOO" gift in front of the tree
  const sgPos = new THREE.Vector3(0.86, 0, -5.2);
  const special = buildSpecialGift();
  special.root.scale.setScalar(1.12);
  special.root.position.set(sgPos.x, 0.02, sgPos.z);
  special.root.rotation.y = -0.16;
  group.add(special.root);
  colliders.push({ type: 'circle', x: sgPos.x, z: sgPos.z, r: 0.58 });

  // Sofa on the right, facing the fireplace/tree
  const sofa = new THREE.Group();
  const sofaMat = std(0xdcd4c5, { roughness: 0.95 });
  const cushionMat = std(0xe6dfd2, { roughness: 0.97 });
  const sofaDark = std(0x4a3a2a, { roughness: 0.8 });
  const throwTex = tartanTexture();
  throwTex.wrapS = throwTex.wrapT = THREE.RepeatWrapping;
  throwTex.repeat.set(1.3, 1.3);
  throwTex.needsUpdate = true;
  const throwMat = new THREE.MeshStandardMaterial({ map: throwTex, roughness: 0.95 });
  for (const z of [-1.0, 1.0]) for (const x of [-0.45, 0.45]) sofa.add(box(0.1, 0.14, 0.1, sofaDark, x, 0.07, z));
  sofa.add(box(1.12, 0.34, 2.3, sofaMat, 0, 0.31, 0));
  sofa.add(box(0.28, 0.84, 2.32, sofaMat, 0.44, 0.78, 0));
  for (const s of [-1, 1]) {
    sofa.add(box(1.12, 0.42, 0.24, sofaMat, 0, 0.62, s * 1.16));
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.06, 12), sofaMat);
    roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.82, s * 1.16); roll.castShadow = true; sofa.add(roll);
  }
  for (const z of [-0.53, 0.53]) {
    sofa.add(box(0.84, 0.17, 1.03, cushionMat, -0.06, 0.565, z));
    sofa.add(box(0.2, 0.58, 1.02, cushionMat, 0.33, 0.92, z, { rz: -0.12 }));
  }
  // plaid throw draped over the backrest near the near arm
  sofa.add(box(0.36, 0.05, 0.7, throwMat, 0.40, 1.23, -0.92));
  sofa.add(box(0.05, 0.72, 0.7, throwMat, 0.6, 0.86, -0.92));
  sofa.add(box(0.05, 0.74, 0.7, throwMat, 0.18, 0.84, -0.92));
  sofa.add(box(0.62, 0.05, 0.7, throwMat, -0.08, 0.665, -0.92));
  // throw pillows
  sofa.add(box(0.16, 0.4, 0.42, throwMat, 0.1, 0.83, 0.34, { rz: -0.2, ry: 0.12 }));
  sofa.add(box(0.16, 0.38, 0.4, std(0x2c5a40, { roughness: 0.95 }), 0.12, 0.82, -0.35, { rz: -0.22, ry: -0.16 }));
  sofa.position.set(3.55, 0, -2.05);
  group.add(sofa);
  colliders.push({ type: 'box', minX: 2.9, maxX: 4.25, minZ: -3.35, maxZ: -0.78 });

  // Coffee table
  const ctX = 1.62, ctZ = -2.9;
  group.add(box(1.15, 0.06, 0.64, std(0x4a3220, { roughness: 0.55 }), ctX, 0.44, ctZ));
  group.add(box(1.02, 0.05, 0.52, std(0x3a2618, { roughness: 0.7 }), ctX, 0.16, ctZ));
  for (const sx of [-0.5, 0.5]) for (const sz of [-0.25, 0.25]) group.add(box(0.06, 0.41, 0.06, std(0x3a2618, { roughness: 0.7 }), ctX + sx, 0.205, ctZ + sz));
  // mug with snowflake
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.12, 12), std(0xf2ece0, { roughness: 0.5 }));
  mug.position.set(ctX - 0.32, 0.53, ctZ + 0.04); group.add(mug);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 6, 12, Math.PI * 1.2), std(0xf2ece0, { roughness: 0.5 }));
  handle.position.set(ctX - 0.255, 0.53, ctZ + 0.04); handle.rotation.z = -0.5; group.add(handle);
  const mugDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07), new THREE.MeshBasicMaterial({ map: snowflakeTexture('rgba(46,90,64,0.9)'), transparent: true, depthWrite: false }));
  mugDecal.position.set(ctX - 0.32, 0.53, ctZ + 0.102); group.add(mugDecal);
  // cookie plate
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.02, 18), std(0xf0e8da, { roughness: 0.45 }));
  plate.position.set(ctX + 0.02, 0.48, ctZ - 0.08); group.add(plate);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.014, 10), std(0xa9743f, { roughness: 0.9 }));
    cookie.position.set(ctX + 0.02 + Math.cos(a) * 0.065, 0.5, ctZ - 0.08 + Math.sin(a) * 0.055); group.add(cookie);
  }
  // lantern + small plant
  const lantern = makeLantern(0.9);
  lantern.position.set(ctX + 0.36, 0.47, ctZ - 0.02); group.add(lantern);
  const ctPlant = makePottedPlant({ size: 0.72, potTop: 0.056, potBottom: 0.042, potH: 0.08 });
  ctPlant.position.set(ctX + 0.36, 0.47, ctZ + 0.2); group.add(ctPlant);
  colliders.push({ type: 'circle', x: ctX, z: ctZ, r: 0.62 });

  // lights
  const hemi = new THREE.HemisphereLight(0xffe2c0, 0x4a3828, 1.05);
  group.add(hemi);
  const mainSpot = new THREE.SpotLight(0xffd8ae, 5.1, 22, Math.PI / 3.6, 0.7, 1.2);
  mainSpot.position.set(0.8, 3.14, -0.6);
  mainSpot.target.position.set(0.2, 1.0, -6.0); group.add(mainSpot); group.add(mainSpot.target);
  mainSpot.castShadow = true; mainSpot.shadow.mapSize.set(1024, 1024);
  mainSpot.shadow.camera.near = 0.5; mainSpot.shadow.camera.far = 16; mainSpot.shadow.bias = -0.0008;
  const winFill = new THREE.PointLight(0xa9c7f2, 1.15, 9, 2);
  winFill.position.set(4.3, 1.9, -4.55); group.add(winFill);
  const ceilingFill = new THREE.PointLight(0xffd2a2, 2.2, 17, 2);
  ceilingFill.position.set(0, 2.85, 0.8); group.add(ceilingFill);
  const garlandWash = new THREE.PointLight(0xffbe7a, 1.6, 10, 2);
  garlandWash.position.set(0.2, 2.8, -7.8); group.add(garlandWash);

  let time = 0;
  function update(dt) {
    time += dt;
    const flick = Math.sin(time * 9) * 0.3 + Math.sin(time * 23.7) * 0.2 + Math.sin(time * 4.1) * 0.16;
    fireLight.intensity = 4.7 + flick;
    for (let i = 0; i < flames.length; i++) {
      const fp = flames[i];
      fp.scale.y = 1 + Math.sin(time * (6.5 + i * 1.3) + i) * 0.09;
      fp.scale.x = 1 + Math.sin(time * (4.8 + i) + i * 2) * 0.05;
    }
    emberGlow.material.opacity = 0.5 + Math.sin(time * 8) * 0.08;
    tree.star.rotation.y = Math.sin(time * 0.7) * 0.22;
    tree.starGlow.material.opacity = 0.72 + Math.sin(time * 2.2) * 0.12;
    tree.starGlow.scale.setScalar(1.05 + Math.sin(time * 2.2) * 0.06);
    tree.starLight.intensity = 2.0 + Math.sin(time * 2.2) * 0.25;
    tree.lights.material.opacity = 0.9 + Math.sin(time * 3) * 0.08;
    special.aura.material.opacity = 0.3 + Math.sin(time * 2.6) * 0.08;
    special.updateParticles(dt, time);
    for (const u of updaters) u(dt);
  }

  optimizeStaticMeshes(group, [special.root, tree.star, ...flames]);

  return {
    group, updaters, colliders, bounds, update,
    gift: { ...special, position: new THREE.Vector3(sgPos.x, 0.02, sgPos.z), focusAnchor: new THREE.Vector3(sgPos.x, 0.62, sgPos.z) },
    spawn: new THREE.Vector3(0, 0, 2.2)
  };
}
