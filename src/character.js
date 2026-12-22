import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { glowTexture } from './utils.js';

/* =====================================================================
   SOO — textured low-poly model (public/soo.glb).
   The mesh is a single 6k-triangle sculpt whose UVs are planar-projected
   from the reference character sheet (front) plus a painted back atlas,
   so it keeps the faceted cut-paper look of the photo.
   Public API is unchanged: { root, body, head, arms, legs, eyes,
   setEyesClosed, update }.
   ===================================================================== */

export function createSoo() {
  const root = new THREE.Group();
  root.name = 'Soo';

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 1.0),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.NormalBlending })
  );
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; shadow.scale.setScalar(0.95);
  root.add(shadow);

  const body = new THREE.Group();
  root.add(body);
  const head = new THREE.Group();
  body.add(head);

  const bones = {};
  const loader = new GLTFLoader();
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/';
  const hd = new THREE.TextureLoader().load(`${base}soo-atlas-hd.jpg`);
  hd.flipY = false;
  hd.colorSpace = THREE.SRGBColorSpace;
  loader.load(`${base}soo.glb?v=5`, (gltf) => {
    const model = gltf.scene;
    model.name = 'SooModel';
    model.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!mat) continue;
        mat.roughness = 0.86;
        mat.metalness = 0;
        if (mat.map) {
          mat.map = hd;
          mat.map.anisotropy = 4;
          mat.map.needsUpdate = true;
        }
      }
    });
    addKnees(model);
    body.add(model);
  }, undefined, (err) => {
    console.error('[Soo] failed to load soo.glb', err);
  });

  const legGroups = [new THREE.Group(), new THREE.Group()];
  const armGroups = [
    { group: new THREE.Group(), side: -1 },
    { group: new THREE.Group(), side: 1 }
  ];
  const eyes = [];

  let eyesClosed = false;

  function setEyesClosed(v) {
    eyesClosed = v;
  }

  const knees = [], last = new THREE.Vector3();
  let phase = 0, w = 0;

  function addKnees(model) {
    let mesh; model.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
    if (!mesh || !bones.LegL || !bones.LegR) return;
    const list = [...mesh.skeleton.bones];
    const pos = mesh.geometry.attributes.position;
    const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
    const [iL, iR] = [bones.LegL, bones.LegR].map((leg) => {
      const knee = new THREE.Bone();
      knee.position.y = -0.39; // joelho a ~0,45 do chão
      leg.add(knee); knees.push(knee);
      return list.indexOf(leg);
    });
    const iT = list.indexOf(bones.Torso);
    const iKL = list.push(knees[0]) - 1, iKR = list.push(knees[1]) - 1;

    // separa as pernas pela própria malha (abaixo da virilha elas não se tocam)
    const ids = new Map();
    const vid = Array.from({ length: pos.count }, (_, v) => {
      const key = [pos.getX(v), pos.getY(v), pos.getZ(v)].map((n) => n.toFixed(4)).join();
      if (!ids.has(key)) ids.set(key, ids.size);
      return ids.get(key);
    });
    const parent = Array.from({ length: ids.size }, (_, i) => i);
    const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
    const index = mesh.geometry.index;
    const total = index ? index.count : pos.count;
    for (let f = 0; f < total; f += 3) {
      const tri = [0, 1, 2].map((c) => (index ? index.getX(f + c) : f + c));
      if (tri.some((v) => pos.getY(v) >= 0.65)) continue;
      const root0 = find(vid[tri[0]]);
      parent[find(vid[tri[1]])] = root0;
      parent[find(vid[tri[2]])] = root0;
    }
    const sumX = new Map();
    for (let v = 0; v < pos.count; v++) {
      if (pos.getY(v) >= 0.65) continue;
      const c = find(vid[v]);
      sumX.set(c, (sumX.get(c) || 0) + pos.getX(v));
    }

    for (let v = 0; v < pos.count; v++) {
      let leg = 0;
      for (let c = 0; c < 4; c++) {
        const bone = si.getComponent(v, c);
        if (bone === iL || bone === iR) leg += sw.getComponent(v, c);
      }
      if (!leg) continue;
      const y = pos.getY(v);
      let right = THREE.MathUtils.smoothstep(pos.getX(v), -0.05, 0.05);
      if (y < 0.65) { leg = 1; right = sumX.get(find(vid[v])) > 0 ? 1 : 0; }
      const k = 1 - THREE.MathUtils.smoothstep(y, 0.37, 0.53); // dobra suave
      if (k > 0) {
        // abaixo de 0,53 cada vértice pertence a uma só perna: coxa + joelho
        si.setXYZW(v, right > 0.5 ? iR : iL, right > 0.5 ? iKR : iKL, iT, 0);
        sw.setXYZW(v, 1 - k, k, 0, 0);
      } else {
        si.setXYZW(v, iL, iR, iT, 0);
        sw.setXYZW(v, leg * (1 - right), leg * right, 1 - leg, 0);
      }
    }
    si.needsUpdate = sw.needsUpdate = true;
    model.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(list), mesh.bindMatrix);
  }

  function update(dt, moving, t) {
    // o passo segue a distância realmente andada, então o pé não "patina"
    const dist = Math.hypot(root.position.x - last.x, root.position.z - last.z);
    last.copy(root.position);
    const speed = moving && dt > 0 ? Math.min(dist / dt, 3) : 0;
    w = THREE.MathUtils.damp(w, Math.min(speed / 1.6, 1), 9, dt);
    phase += (speed * dt / 1.4) * Math.PI * 2;

    [bones.LegL, bones.LegR].forEach((leg, i) => {
      const p = phase + i * Math.PI;
      if (leg) leg.rotation.x = -0.42 * Math.sin(p) * w;
      if (knees[i]) knees[i].rotation.x = (0.08 + 0.9 * Math.max(0, Math.cos(p)) ** 2) * w;
    });
    const s = Math.sin(phase);
    if (bones.ArmL) bones.ArmL.rotation.x = 0.03 + 0.16 * s * w;
    if (bones.ArmR) bones.ArmR.rotation.x = 0.03 - 0.16 * s * w;
    if (bones.Torso) bones.Torso.rotation.y = 0.05 * s * w;

    body.position.y = w * (0.028 * Math.cos(phase) ** 2 - 0.018) + (1 - w) * Math.sin(t * 1.8) * 0.004;
    body.position.x = -0.014 * Math.cos(phase) * w; // peso vai para a perna de apoio
    body.rotation.z = 0.015 * Math.cos(phase) * w;
    body.rotation.x = 0.035 * w;
    shadow.material.opacity = 0.39 - 0.03 * w;
  }

  return { root, body, head, arms: armGroups, legs: legGroups, eyes, setEyesClosed, update };
}
