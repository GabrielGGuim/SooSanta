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
          mat.map.anisotropy = 4;
          mat.map.needsUpdate = true;
        }
      }
    });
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

  let walkPhase = 0;
  let eyesClosed = false;

  function setEyesClosed(v) {
    eyesClosed = v;
  }

  function update(dt, moving, t) {
    if (moving) walkPhase += dt * 9.2;
    const sw = moving ? Math.sin(walkPhase) : 0;
    // whole-body bob + gentle lean/sway (single mesh keeps the baked sculpt)
    body.position.y = moving ? Math.abs(Math.sin(walkPhase)) * 0.032 : Math.sin(t * 1.8) * 0.008;
    body.rotation.z = moving ? Math.sin(walkPhase) * 0.03 : Math.sin(t * 1.1) * 0.006;
    body.rotation.x = moving ? 0.04 : 0;
    body.rotation.y = 0;
    // skeletal walk cycle: legs swing from the hips, arms counter-swing
    if (bones.LegL) bones.LegL.rotation.x = sw * 0.52;
    if (bones.LegR) bones.LegR.rotation.x = -sw * 0.52;
    // arms hang naturally with the torso (sleeves stay intact; no shoulder seam tear)
    if (bones.ArmL) bones.ArmL.rotation.x = 0.03;
    if (bones.ArmR) bones.ArmR.rotation.x = 0.03;
    shadow.material.opacity = 0.36 + (moving ? 0 : 0.03);
  }

  return { root, body, head, arms: armGroups, legs: legGroups, eyes, setEyesClosed, update };
}
