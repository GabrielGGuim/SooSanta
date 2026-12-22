import * as THREE from 'three';
import gsap from 'gsap';
import { Sfx } from './audio.js';
import { createSoo } from './character.js';
import { buildBedroom, buildLivingRoom } from './rooms.js';
import { glowTexture } from './utils.js';
import { initAnalytics, trackEvent, getAnalyticsInfo } from './analytics.js';

gsap.ticker.lagSmoothing(0);

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const loading = $('loading');
const dateOverlay = $('dateOverlay');
const dialogue = $('dialogue');
const dialogueText = $('dialogueText');
const dialogueBtn = $('dialogueBtn');
const controls = $('controls');
const actionBtn = $('actionBtn');
const giftModal = $('giftModal');
const openGiftBtn = $('openGiftBtn');
const giftModalTitle = document.querySelector('#giftModal h2');
const giftModalText = document.querySelector('#giftModal p');
const focusHud = $('focusHud');
const tapDots = Array.from($('tapDots').children);
const flash = $('flash');
const videoOverlay = $('videoOverlay');
const videoStage = $('videoStage');
const video = $('giftVideo');
const videoTapBtn = $('videoTapBtn');
const videoEnd = $('videoEnd');
const replayBtn = $('replayBtn');
const backBtn = $('backBtn');
const videoCloseBtn = $('videoCloseBtn');
const fadeEl = $('fade');
const toastEl = $('toast');
const locationPill = $('locationPill');
const soundBtn = $('soundBtn');
const povMask = $('povMask');
const povLidsEl = $('povLids');
const lidTop = $('lidTop');
const lidBot = $('lidBot');
const focusTitle = document.querySelector('.focus-title');
const focusSub = document.querySelector('.focus-sub');

const sfx = new Sfx();
initAnalytics();

// ---------- Renderer / Scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const MAX_DPR = 1.5;
let qualityScale = 1;
const basePixelRatio = () => Math.min(window.devicePixelRatio || 1, MAX_DPR);
renderer.setPixelRatio(basePixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060912);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 60);
camera.position.set(2.0, 1.85, 6.8);

// Rooms
const bedroom = buildBedroom();
const living = buildLivingRoom();
scene.add(bedroom.group);
scene.add(living.group);
living.group.visible = false;

// Floating dust / bokeh motes for depth & warmth
function makeDust({ count, minX, maxX, minY, maxY, minZ, maxZ, color, size, opacity, speed = 0.03 }) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    base[i * 3] = pos[i * 3] = THREE.MathUtils.lerp(minX, maxX, Math.random());
    base[i * 3 + 1] = pos[i * 3 + 1] = THREE.MathUtils.lerp(minY, maxY, Math.random());
    base[i * 3 + 2] = pos[i * 3 + 2] = THREE.MathUtils.lerp(minZ, maxZ, Math.random());
    seeds[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: glowTexture(), color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const rangeY = maxY - minY;
  return { points, update(dt, t) {
    const a = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      a[i * 3] = base[i * 3] + Math.sin(t * 0.25 + s * 6.283) * 0.18;
      a[i * 3 + 1] = minY + (((base[i * 3 + 1] - minY) + t * speed * (0.35 + s)) % rangeY);
      a[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.22 + s * 5.1) * 0.14;
    }
    geo.attributes.position.needsUpdate = true;
  } };
}
const dustSystems = [];
const bedDustWarm = makeDust({ count: 70, minX: -3.3, maxX: 3.3, minY: 0.35, maxY: 2.75, minZ: 0.5, maxZ: 5.6, color: 0xffd9a8, size: 0.07, opacity: 0.34, speed: 0.028 });
const bedDustCool = makeDust({ count: 28, minX: -3.7, maxX: -2.5, minY: 1.0, maxY: 2.6, minZ: 1.4, maxZ: 3.6, color: 0xbfd6ff, size: 0.06, opacity: 0.3, speed: 0.022 });
bedroom.group.add(bedDustWarm.points); bedroom.group.add(bedDustCool.points);
dustSystems.push(bedDustWarm, bedDustCool);
const livingDust = makeDust({ count: 110, minX: -4.4, maxX: 4.4, minY: 0.35, maxY: 2.95, minZ: -8.2, maxZ: 3.2, color: 0xffe2ae, size: 0.08, opacity: 0.36, speed: 0.032 });
living.group.add(livingDust.points);
dustSystems.push(livingDust);

// Soo
const soo = createSoo();
scene.add(soo.root);

// ---------- State ----------
let mode = 'loading'; // loading | intro | dialogue | play | transition | giftModal | giftFocus | opening | video
let activeRoom = bedroom;
let introStep = 0;
let giftStage = 0;
let giftOpened = false;
let giftModalDismissed = false;
let giftModalMode = 'open'; // open | replay
let replayArmed = false;
let camMode = 'script'; // script | follow
const povEye = new THREE.Vector3(-2.52, 0.94, 2.46);
let povActive = false;
const povHead = { yaw: 2.08, pitch: 0.98, roll: -0.04 };
let time = 0;
let lastTime = performance.now();
let stepClock = 0;
let videoEndedShown = false;
const camState = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

const follow = {
  bedroom: { offset: new THREE.Vector3(0, 2.2, 4.25), look: new THREE.Vector3(0, 1.02, 0), fov: 48 },
  living: { offset: new THREE.Vector3(0, 2.55, 5.0), look: new THREE.Vector3(0, 1.18, 0), fov: 50 }
};
const lookSmooth = new THREE.Vector3();
const followPos = new THREE.Vector3();
let followOffset = bedroom.introView.pos.clone();

const keys = { up: false, down: false, left: false, right: false };
// subtle pointer parallax for the follow camera
const parallax = { x: 0, y: 0, tx: 0, ty: 0 };
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  parallax.tx = THREE.MathUtils.clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
  parallax.ty = THREE.MathUtils.clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
}, { passive: true });
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function showToast(msg, dur = 2800) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove('show'), dur);
}
function setLocation(name) {
  locationPill.textContent = name;
  locationPill.classList.remove('hidden');
  clearTimeout(setLocation._t);
  setLocation._t = setTimeout(() => locationPill.classList.add('hidden'), 3200);
}
function show(el) { el.classList.add('show'); }
function hide(el) { el.classList.remove('show'); }
function syncCamState() {
  camState.pos.copy(camera.position);
  camState.look.copy(lookSmooth.lengthSq() > 0.001 ? lookSmooth : new THREE.Vector3(0, 1, 0));
}
function setControls(enabled) {
  document.body.classList.toggle('playing', enabled);
  controls.classList.toggle('hidden', !enabled);
}
function setScriptCamera(pos, look) {
  camState.pos.copy(pos); camState.look.copy(look);
  camera.position.copy(pos); camera.lookAt(look);
}

// ---------- Sleep / intro ----------
// sleeping pose on the bed
const sleepPos = new THREE.Vector3(-2.52, 0.68, 3.86);
soo.root.position.copy(sleepPos);
soo.root.rotation.set(-Math.PI / 2, 0, 0);
soo.setEyesClosed(true);
soo.legs[0].rotation.x = 0.02; soo.legs[1].rotation.x = -0.02;
soo.arms[0].group.rotation.x = 0.22; soo.arms[1].group.rotation.x = 0.22;

// POV wake-up: eyelids (0 closed → 1 open) + eyes focusing (blur/brightness)
const lidState = { open: 0 };
const focusState = { blur: 18, bright: 0.5, sat: 0.62, contrast: 1 };
function applyLids() {
  const o = lidState.open;
  povLidsEl.style.visibility = o >= 0.995 ? 'hidden' : 'visible';
  lidTop.style.transform = `translateY(${-100 * o}%)`;
  lidBot.style.transform = `translateY(${100 * o}%)`;
}
function applySceneFocus() {
  canvas.style.filter = `blur(${focusState.blur}px) brightness(${focusState.bright}) saturate(${focusState.sat}) contrast(${focusState.contrast})`;
}
function resetSceneFocus() {
  gsap.killTweensOf(focusState);
  focusState.blur = 0; focusState.bright = 1; focusState.sat = 1.07; focusState.contrast = 1.04;
  canvas.style.filter = '';
}
function blinkPov(hold = 0.05) {
  gsap.timeline()
    .to(lidState, { open: 0, duration: 0.08, ease: 'power2.in', onUpdate: applyLids })
    .to(lidState, { open: 1, duration: 0.24, ease: 'power2.out', onUpdate: applyLids }, 0.08 + hold);
}

function startIntro() {
  mode = 'intro';
  camMode = 'script';
  setControls(false);
  soo.root.visible = false;
  povActive = true;
  gsap.killTweensOf(povHead);
  povHead.yaw = 2.08; povHead.pitch = 0.98; povHead.roll = -0.04;
  gsap.killTweensOf(camState.pos); gsap.killTweensOf(camState.look); gsap.killTweensOf(lidState);
  // eyes closed, heavy blur, dim light
  lidState.open = 0; applyLids();
  focusState.blur = 18; focusState.bright = 0.5; focusState.sat = 0.62; focusState.contrast = 1; applySceneFocus();
  gsap.set(povMask, { opacity: 1 });
  setScriptCamera(povEye.clone(), new THREE.Vector3(-2.25, 2.35, 2.95));
  camera.fov = 62; camera.updateProjectionMatrix();
  show(dateOverlay);
  gsap.delayedCall(2.0, () => {
    hide(dateOverlay);
    // wait for the dark overlay to fade before the eyes react
    gsap.delayedCall(0.6, () => {
      // ---- waking up: squint against the light, open slowly, eyes focus ----
      gsap.timeline()
        // first crack of light
        .to(lidState, { open: 0.17, duration: 0.4, ease: 'power2.out', onUpdate: applyLids }, 0)
        .to(lidState, { open: 0.04, duration: 0.16, ease: 'power2.in', onUpdate: applyLids }, 0.58)
        // slow real opening
        .to(lidState, { open: 1, duration: 1.0, ease: 'power2.inOut', onUpdate: applyLids }, 0.82)
        // focus: heavy blur → small overshoot → sharp
        .to(focusState, { blur: 2.6, bright: 0.82, sat: 0.9, duration: 1.1, ease: 'power2.out', onUpdate: applySceneFocus }, 0.82)
        .to(focusState, { blur: 0, bright: 1, sat: 1.07, contrast: 1.04, duration: 1.0, ease: 'power2.inOut', onUpdate: applySceneFocus }, 1.92);
      // subtle natural head turns from the pillow (no panorama):
      // ceiling/lights → turn left to the snowy window → back to the room
      gsap.timeline()
        .to(camState.pos, { x: -2.57, y: 0.98, z: 2.44, duration: 1.5, ease: 'sine.inOut' }, 1.25)
        .to(povHead, { yaw: 1.21, pitch: 0.72, roll: -0.14, duration: 1.3, ease: 'sine.inOut' }, 1.3)
        .to(povHead, { yaw: 2.55, pitch: 0.62, roll: 0.05, duration: 1.3, ease: 'sine.inOut' }, 2.8)
        .to(povHead, { yaw: 3.05, pitch: 0.45, roll: 0.08, duration: 1.1, ease: 'sine.inOut' }, 4.3);
      gsap.delayedCall(2.45, () => blinkPov(0.05));
      gsap.delayedCall(4.15, () => blinkPov(0.04));
      gsap.delayedCall(5.3, wakeUp);
    });
  });
}

function wakeUp() {
  povActive = false;
  soo.setEyesClosed(false);
  const spawn = bedroom.spawn.clone();
  // close eyes, reveal Soo standing in the room, open eyes with a soft focus settle
  gsap.killTweensOf(camState.pos); gsap.killTweensOf(camState.look); gsap.killTweensOf(lidState);
  gsap.timeline()
    .to(lidState, { open: 0, duration: 0.14, ease: 'power2.in', onUpdate: applyLids })
    .add(() => {
      soo.root.visible = true;
      soo.root.position.copy(spawn);
      soo.root.rotation.set(0, Math.PI, 0);
      soo.legs[0].rotation.x = 0; soo.legs[1].rotation.x = 0;
      soo.arms[0].group.rotation.x = 0.06; soo.arms[1].group.rotation.x = 0.06;
      // soft third-person reveal framing
      setScriptCamera(new THREE.Vector3(spawn.x + 1.55, 1.85, spawn.z + 4.35), new THREE.Vector3(spawn.x, 1.02, spawn.z));
      camera.fov = 50; camera.updateProjectionMatrix();
      syncFollowFromSpawn();
      // eyes adjusting to the warm light
      gsap.killTweensOf(focusState);
      focusState.blur = 8; focusState.bright = 0.78; focusState.sat = 0.9; focusState.contrast = 1; applySceneFocus();
      gsap.to(focusState, { blur: 0, bright: 1, sat: 1.07, contrast: 1.04, duration: 1.5, ease: 'power2.out', onUpdate: applySceneFocus });
      gsap.to(povMask, { opacity: 0, duration: 0.8, ease: 'sine.out' });
    }, 0.16)
    .to(lidState, { open: 1, duration: 1.0, ease: 'power2.out', onUpdate: applyLids }, 0.28)
    .to(camState.pos, { x: spawn.x + follow.bedroom.offset.x, y: follow.bedroom.offset.y, z: spawn.z + follow.bedroom.offset.z, duration: 1.8, ease: 'power2.inOut' }, 0.6)
    .to(camState.look, { x: spawn.x, y: 1.02, z: spawn.z, duration: 1.8, ease: 'power2.inOut' }, 0.6)
    .to(camera, { fov: follow.bedroom.fov, duration: 1.7, ease: 'sine.inOut', onUpdate: () => camera.updateProjectionMatrix() }, 0.6);
  sfx.chime();
  gsap.delayedCall(2.4, () => {
    resetSceneFocus();
    mode = 'dialogue';
    introStep = 0;
    dialogueText.textContent = 'Good morning, Soo! 🎄';
    dialogueBtn.textContent = 'Continue';
    show(dialogue);
  });
}
function syncFollowFromSpawn() {
  const f = follow.bedroom;
  lookSmooth.set(soo.root.position.x, soo.root.position.y + f.look.y, soo.root.position.z);
}

dialogueBtn.addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  if (introStep === 0) {
    introStep = 1;
    dialogueText.textContent = "Santa left something special for you. Let's find it!";
    dialogueBtn.textContent = "Let's go! 🎄";
    sfx.chime();
  } else {
    hide(dialogue);
    startPlay();
  }
});

function startPlay() {
  mode = 'play';
  trackEvent('game_started', { room: 'bedroom' });
  camMode = 'follow';
  setControls(true);
  setLocation('Bedroom');
  sfx.startMusic();
  resetSceneFocus();
  soo.root.visible = true;
  gsap.set(povMask, { opacity: 0 });
  // snap camera to follow framing
  const f = follow.bedroom;
  camera.position.set(soo.root.position.x + f.offset.x, f.offset.y, soo.root.position.z + f.offset.z);
  followPos.copy(camera.position);
  lookSmooth.set(soo.root.position.x, soo.root.position.y + f.look.y, soo.root.position.z);
  camera.fov = f.fov; camera.updateProjectionMatrix();
  camera.lookAt(lookSmooth);
  syncCamState();
  showToast('Walk to the door and open it 🚪', 3600);
}

// ---------- Input ----------
const keyMap = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
};
window.addEventListener('keydown', (e) => {
  if (keyMap[e.code]) {
    if (mode === 'play') { keys[keyMap[e.code]] = true; e.preventDefault(); }
    return;
  }
  if (e.code === 'KeyE') {
    if (mode === 'play') tryInteract();
    return;
  }
  if (e.code === 'Space' || e.code === 'Enter') {
    if (mode === 'giftFocus') { e.preventDefault(); countTap(); }
    else if (mode === 'dialogue' && e.repeat === false) { /* handled by button */ }
  }
  if (e.code === 'Escape' && mode === 'video') closeVideo();
});

window.addEventListener('keyup', (e) => {
  if (keyMap[e.code]) keys[keyMap[e.code]] = false;
});

document.querySelectorAll('.dpad-btn').forEach((btn) => {
  const dir = btn.dataset.dir;
  const down = (e) => {
    e.preventDefault();
    sfx.ensure();
    keys[dir] = true; btn.classList.add('active');
    try { btn.setPointerCapture(e.pointerId); } catch (_) {}
  };
  const up = (e) => {
    e.preventDefault();
    keys[dir] = false; btn.classList.remove('active');
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
});

actionBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (mode === 'play') tryInteract();
});
actionBtn.addEventListener('click', () => {
  if (mode === 'play') tryInteract();
});
window.addEventListener('pointerup', () => { keys.up = keys.down = keys.left = keys.right = false; });
window.addEventListener('pointercancel', () => { keys.up = keys.down = keys.left = keys.right = false; });
window.addEventListener('blur', () => { keys.up = keys.down = keys.left = keys.right = false; });

soundBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sfx.ensure();
  sfx.setMuted(!sfx.muted);
  soundBtn.textContent = sfx.muted ? '🔇' : '🔊';
});

// unlock audio on first gesture
window.addEventListener('pointerdown', () => { sfx.ensure(); sfx.startMusic(); }, { once: true });

// ---------- Collision / movement ----------
function dist2D(x1, z1, x2, z2) { return Math.hypot(x1 - x2, z1 - z2); }

function resolvePosition(x, z, room) {
  const r = 0.30;
  const b = room.bounds;
  x = THREE.MathUtils.clamp(x, b.minX, b.maxX);
  z = THREE.MathUtils.clamp(z, b.minZ, b.maxZ);
  for (const c of room.colliders) {
    if (c.type === 'circle') {
      const dx = x - c.x, dz = z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.r + r;
      if (d < minD) {
        if (d < 1e-4) { x = c.x + minD; }
        else { x = c.x + (dx / d) * minD; z = c.z + (dz / d) * minD; }
      }
    } else {
      const minX = c.minX - r, maxX = c.maxX + r, minZ = c.minZ - r, maxZ = c.maxZ + r;
      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        const dl = x - minX, dr = maxX - x, dt = z - minZ, db = maxZ - z;
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) x = minX; else if (m === dr) x = maxX; else if (m === dt) z = minZ; else z = maxZ;
      }
    }
  }
  x = THREE.MathUtils.clamp(x, b.minX, b.maxX);
  z = THREE.MathUtils.clamp(z, b.minZ, b.maxZ);
  return [x, z];
}

function isNearDoor() {
  const d = bedroom.door;
  return !d.open && dist2D(soo.root.position.x, soo.root.position.z, d.position.x, d.position.z + 0.95) < 2.6;
}

function tryInteract() {
  if (mode !== 'play' || activeRoom !== bedroom || !isNearDoor()) return;
  const d = bedroom.door;
  d.open = true;
  sfx.door();
  gsap.to(d.group.rotation, { y: -1.92, duration: 1.15, ease: 'power2.inOut' });
  gsap.to(d.light, { intensity: 2.8, duration: 1.2, ease: 'sine.out' });
  actionBtn.classList.add('hidden');
  showToast('The living room is glowing… ✨', 2200);
}

// ---------- Room transition ----------
function enterLiving() {
  if (mode !== 'play') return;
  mode = 'transition';
  setControls(false);
  actionBtn.classList.add('hidden');
  fadeEl.classList.add('on');
  sfx.chime();
  setTimeout(() => {
    bedroom.group.visible = false;
    living.group.visible = true;
    activeRoom = living;
    trackEvent('gift_room_entered', { room: 'living_room' });
    soo.root.position.copy(living.spawn);
    soo.root.rotation.set(0, Math.PI, 0);
    keys.up = keys.down = keys.left = keys.right = false;
    const f = follow.living;
    camera.position.set(living.spawn.x + f.offset.x, f.offset.y, living.spawn.z + f.offset.z);
    followPos.copy(camera.position);
    camera.fov = f.fov; camera.updateProjectionMatrix();
    lookSmooth.set(living.spawn.x, f.look.y, living.spawn.z);
    camera.lookAt(lookSmooth);
    syncCamState();
    setLocation('Living Room');
    setTimeout(() => {
      fadeEl.classList.remove('on');
      setTimeout(() => {
        if (mode === 'transition') { mode = 'play'; setControls(true); showToast('Find your gift under the tree 🎁', 3400); }
      }, 420);
    }, 60);
  }, 500);
}

// ---------- Gift modal & focus ----------
function enterGiftModal() {
  if (mode !== 'play' || giftOpened || giftModalDismissed) return;
  trackEvent('gift_found');
  toastEl.classList.remove('show');
  mode = 'giftModal';
  giftModalMode = 'open';
  giftModalTitle.textContent = 'A special gift for you';
  giftModalText.textContent = 'Someone prepared this just for you.';
  openGiftBtn.textContent = 'OPEN GIFT 🎁';
  setControls(false);
  actionBtn.classList.add('hidden');
  show(giftModal);
  sfx.chime();
}
function enterReplayModal() {
  if (mode !== 'play' || !giftOpened) return;
  toastEl.classList.remove('show');
  mode = 'giftModal';
  giftModalMode = 'replay';
  giftModalTitle.textContent = 'Watch it again?';
  giftModalText.textContent = 'The gift still has a message for you.';
  openGiftBtn.textContent = 'WATCH AGAIN 🎬';
  setControls(false);
  actionBtn.classList.add('hidden');
  show(giftModal);
  sfx.chime();
}
openGiftBtn.addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  hide(giftModal);
  if (giftModalMode === 'replay') startReplay();
  else startGiftFocus();
});
// allow closing modal by tapping backdrop (escape)
giftModal.addEventListener('pointerdown', (e) => {
  if (e.target === giftModal) {
    hide(giftModal);
    if (giftModalMode === 'replay') {
      replayArmed = false;
      mode = 'play'; setControls(true);
    } else {
      giftModalDismissed = true;
      mode = 'play'; setControls(true);
    }
  }
});

function startGiftFocus() {
  mode = 'giftFocus';
  document.body.classList.add('focus');
  soo.root.visible = false;
  setControls(false);
  actionBtn.classList.add('hidden');
  focusHud.classList.remove('hidden');
  toastEl.classList.remove('show');
  focusTitle.textContent = 'Tap the gift! 🎁';
  focusSub.textContent = 'or press Space / Enter';
  giftStage = 0; updateTapDots();
  sfx.ensure();
  const anchor = living.gift.focusAnchor;
  const gp = living.gift.position;
  living.gift.beam.visible = false;
  living.gift.rays.visible = false;
  gsap.set(living.gift.beam.material, { opacity: 0 });
  gsap.set(living.gift.rays.material, { opacity: 0 });
  syncCamState();
  // tween camera to a close-up on the gift
  gsap.to(camera, { fov: 40, duration: 1.4, ease: 'power2.inOut', onUpdate: () => camera.updateProjectionMatrix() });
  gsap.to(camState.pos, { x: gp.x + 0.55, y: 1.05, z: gp.z + 3.05, duration: 1.45, ease: 'power2.inOut' });
  gsap.to(camState.look, { x: anchor.x, y: anchor.y + 0.12, z: anchor.z, duration: 1.45, ease: 'power2.inOut' });
  gsap.to(camera, {
    duration: 1.45, ease: 'power2.inOut',
    onUpdate: () => { /* keep camState driving in loop */ }
  });
}

function startReplay() {
  if (!giftOpened) return;
  mode = 'opening';
  trackEvent('video_replayed', {}, { once: false });
  sfx.ensure(); sfx.magic(); sfx.duckMusic(true);
  focusHud.classList.add('hidden');
  document.body.classList.remove('focus');
  setControls(false);
  videoEndedShown = false;
  videoEnd.classList.add('hidden');
  videoTapBtn.classList.add('hidden');
  try { video.currentTime = 0; } catch (_) {}
  const playPromise = video.play();
  if (playPromise && playPromise.catch) playPromise.catch(() => { showVideo(true); });
  flash.classList.add('on');
  gsap.delayedCall(0.25, () => flash.classList.remove('on'));
  setTimeout(() => { showVideo(false); }, 280);
}

function updateTapDots() {
  tapDots.forEach((d, i) => d.classList.toggle('lit', i < giftStage));
}

canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'giftFocus' && mode !== 'opening') return;
  if (mode === 'opening') return;
  e.preventDefault(); sfx.ensure();
  // accept raycast on the gift hit volume OR taps close to the projected gift on screen
  const rect = canvas.getBoundingClientRect();
  const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  pointer.set(nx, ny);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(living.gift.hitbox, false);
  let hit = hits.length > 0;
  if (!hit) {
    const p = living.gift.focusAnchor.clone().project(camera);
    const sx = (p.x * 0.5 + 0.5) * rect.width;
    const sy = (-p.y * 0.5 + 0.5) * rect.height;
    hit = Math.hypot(e.clientX - rect.left - sx, e.clientY - rect.top - sy) < Math.min(rect.width, rect.height) * 0.28;
  }
  if (hit) countTap();
  else {
    // tiny hint bounce
    gsap.fromTo(focusHud, { scale: 1 }, { scale: 1.04, duration: 0.12, yoyo: true, repeat: 1 });
  }
});

function countTap() {
  if (mode !== 'giftFocus' || giftStage >= 4) return;
  giftStage++;
  updateTapDots();
  const g = living.gift;
  const basePos = new THREE.Vector3(living.gift.position.x, living.gift.position.y, living.gift.position.z);
  if (giftStage === 1) {
    sfx.shake();
    focusTitle.textContent = 'It moved! Tap again…';
    g.burst(26, 0.4);
    const tl = gsap.timeline();
    tl.to(g.root.position, { x: basePos.x + 0.045, duration: 0.05, yoyo: true, repeat: 7, ease: 'sine.inOut' })
      .to(g.root.rotation, { z: 0.07, duration: 0.05, yoyo: true, repeat: 7, ease: 'sine.inOut' }, 0)
      .to(g.lid.rotation, { z: -0.05, duration: 0.05, yoyo: true, repeat: 5, ease: 'sine.inOut' }, 0)
      .set(g.root.position, { x: basePos.x, y: basePos.y, z: basePos.z })
      .set(g.root.rotation, { z: 0 })
      .set(g.lid.rotation, { z: 0 });
    gsap.to(g.body.rotation, { x: 0.05, duration: 0.08, yoyo: true, repeat: 3 });
  } else if (giftStage === 2) {
    sfx.unwrap();
    focusTitle.textContent = 'The ribbon is loosening…';
    gsap.to(g.bow.rotation, { z: 1.9, y: 0.9, x: 0.35, duration: 1.05, ease: 'power2.in' });
    gsap.to(g.bow.position, { x: -0.38, y: 0.55, z: 0.55, duration: 1.05, ease: 'power2.in' });
    gsap.to(g.bow.scale, { x: 1.15, y: 0.7, z: 1.15, duration: 1.05, ease: 'power2.out' });
    gsap.to(g.tag.rotation, { z: 0.2, duration: 0.5, yoyo: true, repeat: 2, ease: 'sine.inOut' });
    gsap.to(g.lid.position, { y: g.baseHeight + 0.045, duration: 0.4, ease: 'sine.out' });
    gsap.delayedCall(0.15, () => g.burst(46, 0.65));
  } else if (giftStage === 3) {
    sfx.sparkle();
    focusTitle.textContent = 'Golden sparkles! One more tap…';
    g.burst(130, 1.05);
    gsap.delayedCall(0.18, () => g.burst(50, 0.8));
    gsap.to(g.innerGlow.material, { opacity: 0.8, duration: 0.5 });
    gsap.to(g.innerLight, { intensity: 3.0, duration: 0.6 });
    gsap.to(g.lid.position, { y: g.baseHeight + 0.08, duration: 0.2, yoyo: true, repeat: 2, ease: 'sine.inOut' });
    gsap.to(g.aura.scale, { x: 2.4, y: 2.4, z: 2.4, duration: 0.9, ease: 'power2.out' });
    gsap.to(g.aura.material, { opacity: 0.6, duration: 0.6 });
    g.beam.visible = true; g.rays.visible = true;
    gsap.to(g.beam.material, { opacity: 0.3, duration: 0.5, ease: 'power2.out' });
    gsap.fromTo(g.beam.scale, { x: 0.25, y: 0.12, z: 0.25 }, { x: 0.62, y: 0.38, z: 0.62, duration: 0.7, ease: 'power2.out' });
    gsap.to(g.rays.material, { opacity: 0.3, duration: 0.5, ease: 'power2.out' });
    gsap.fromTo(g.rays.scale, { x: 0.5, y: 0.5, z: 0.5 }, { x: 1.5, y: 1.5, z: 1.5, duration: 0.7, ease: 'power2.out' });
  } else if (giftStage === 4) {
    beginFinale(basePos);
  }
}

function beginFinale(basePos) {
  mode = 'opening';
  trackEvent('gift_opened');
  const g = living.gift;
  focusTitle.textContent = '✨';
  focusSub.textContent = '';
  sfx.magic();
  g.burst(260, 1.85);
  gsap.delayedCall(0.16, () => g.burst(150, 1.45));
  gsap.delayedCall(0.38, () => g.burst(110, 1.2));
  // lid pops off with a little arc
  const lidTl = gsap.timeline();
  lidTl.to(g.lid.position, { y: g.baseHeight + 0.45, duration: 0.26, ease: 'power2.out' })
    .to(g.lid.position, { y: g.baseHeight + 1.7, z: -0.55, duration: 0.95, ease: 'power2.out' }, 0.26)
    .to(g.lid.rotation, { x: -1.25, z: 0.35, y: 0.45, duration: 0.95, ease: 'power2.inOut' }, 0.26);
  // golden light column + rays
  gsap.to(g.innerGlow.material, { opacity: 1, duration: 0.4 });
  gsap.to(g.innerLight, { intensity: 18, duration: 0.65, ease: 'power2.out' });
  gsap.to(g.aura.scale, { x: 4.6, y: 4.6, z: 4.6, duration: 1.0, ease: 'power2.out' });
  gsap.to(g.aura.material, { opacity: 0.95, duration: 0.45 });
  g.beam.visible = true; g.rays.visible = true;
  gsap.to(g.beam.material, { opacity: 0.9, duration: 0.55, ease: 'power2.out' });
  gsap.fromTo(g.beam.scale, { x: 0.6, y: 0.38, z: 0.6 }, { x: 1.3, y: 1.15, z: 1.3, duration: 1.0, ease: 'power3.out' });
  gsap.to(g.rays.material, { opacity: 0.75, duration: 0.45, ease: 'power2.out' });
  gsap.fromTo(g.rays.scale, { x: 1.4, y: 1.4, z: 1.4 }, { x: 4.2, y: 4.2, z: 4.2, duration: 1.05, ease: 'power3.out' });
  // camera pushes in
  gsap.to(camera, { fov: 34, duration: 1.05, ease: 'power2.inOut', onUpdate: () => camera.updateProjectionMatrix() });
  gsap.to(camState.pos, { x: basePos.x + 0.34, y: 0.98, z: basePos.z + 2.5, duration: 1.05, ease: 'power2.inOut' });
  gsap.to(camState.look, { x: basePos.x, y: basePos.y + 0.55, z: basePos.z, duration: 1.05, ease: 'power2.inOut' });
  // start video within the user gesture so audio is allowed
  videoEndedShown = false;
  videoEnd.classList.add('hidden');
  videoTapBtn.classList.add('hidden');
  try { video.currentTime = 0; } catch (_) {}
  const playPromise = video.play();
  if (playPromise && playPromise.catch) {
    playPromise.catch(() => { showVideo(true); });
  }
  // let the lid/beam animation read for a beat before the golden flash covers
  gsap.delayedCall(0.42, () => flash.classList.add('on'));
  setTimeout(() => { showVideo(false); }, 1000);
}

function showVideo(needsTap) {
  mode = 'video';
  giftOpened = true;
  sfx.duckMusic(true);
  document.body.classList.remove('focus');
  setControls(false);
  focusHud.classList.add('hidden');
  videoOverlay.classList.add('show');
  // fade out golden flash after video is visible
  setTimeout(() => flash.classList.remove('on'), 120);
  if (needsTap || video.paused) {
    videoTapBtn.classList.remove('hidden');
  } else {
    videoTapBtn.classList.add('hidden');
  }
}

videoTapBtn.addEventListener('click', () => {
  sfx.ensure();
  videoTapBtn.classList.add('hidden');
  video.play().catch(() => {});
});
video.addEventListener('playing', () => {
  videoTapBtn.classList.add('hidden');
  trackEvent('video_started');
});
let videoHalfTracked = false;
video.addEventListener('timeupdate', () => {
  if (videoHalfTracked) return;
  const dur = video.duration;
  if (!Number.isFinite(dur) || dur <= 0) return;
  if (video.currentTime >= dur / 2) {
    videoHalfTracked = true;
    trackEvent('video_half', { at: Math.round(video.currentTime), duration: Math.round(dur) });
  }
});
video.addEventListener('ended', () => {
  videoEndedShown = true;
  videoEnd.classList.remove('hidden');
  sfx.duckMusic(false);
  trackEvent('video_completed');
});
video.addEventListener('play', () => {
  if (videoEndedShown) { videoEndedShown = false; videoEnd.classList.add('hidden'); }
});
replayBtn.addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  trackEvent('video_replayed', {}, { once: false });
  sfx.duckMusic(true);
  videoEnd.classList.add('hidden');
  video.currentTime = 0;
  video.play().catch(() => videoTapBtn.classList.remove('hidden'));
});
function closeVideo() {
  video.pause();
  sfx.duckMusic(false);
  videoOverlay.classList.remove('show');
  videoEnd.classList.add('hidden');
  videoEndedShown = false;
  if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
  flash.classList.remove('on');
  returnToRoom();
}
backBtn.addEventListener('click', closeVideo);
videoCloseBtn.addEventListener('click', closeVideo);

function returnToRoom() {
  mode = 'play';
  giftOpened = true;
  soo.root.visible = true;
  const [rx, rz] = resolvePosition(0.15, -2.45, living);
  soo.root.position.set(rx, 0, rz);
  soo.root.rotation.set(0, Math.PI + 0.45, 0);
  replayArmed = true;
  const f = follow.living;
  const px = soo.root.position.x, pz = soo.root.position.z;
  camera.position.set(px + f.offset.x, f.offset.y, pz + f.offset.z);
  followPos.copy(camera.position);
  camera.fov = f.fov; camera.updateProjectionMatrix();
  lookSmooth.set(px, f.look.y, pz);
  camera.lookAt(lookSmooth);
  syncCamState();
  camMode = 'follow';
  setControls(true);
  showToast('You can stay as long as you like ❤️', 3000);
}

// ---------- Animation loop ----------
const clock = new THREE.Clock();
const tmpDir = new THREE.Vector3();
let perfAccum = 0, perfFrames = 0, perfCooldown = 1.5;

function updateFollowCamera(dt, f) {
  parallax.x += (parallax.tx - parallax.x) * (1 - Math.exp(-dt * 2.5));
  parallax.y += (parallax.ty - parallax.y) * (1 - Math.exp(-dt * 2.5));
  const desired = tmpDir.set(soo.root.position.x + f.offset.x, f.offset.y, soo.root.position.z + f.offset.z);
  followPos.lerp(desired, 1 - Math.exp(-dt * 5.2));
  lookSmooth.lerp(tmpDir.set(soo.root.position.x, soo.root.position.y + f.look.y, soo.root.position.z), 1 - Math.exp(-dt * 7));
  // very subtle handheld breathing + pointer parallax, applied after smoothing
  const swayX = parallax.x * 0.035 + Math.sin(time * 0.55) * 0.006;
  const swayY = -parallax.y * 0.02 + Math.sin(time * 0.75) * 0.004;
  camera.position.set(followPos.x + swayX, followPos.y + swayY, followPos.z);
  camera.lookAt(lookSmooth);
}

function updatePlaying(dt) {
  const room = activeRoom;
  let ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  let iz = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  const moving = ix !== 0 || iz !== 0;
  if (moving) {
    const len = Math.hypot(ix, iz);
    ix /= len; iz /= len;
    const speed = 2.35;
    const nx = soo.root.position.x + ix * speed * dt;
    const nz = soo.root.position.z + iz * speed * dt;
    const [rx, rz] = resolvePosition(nx, nz, room);
    soo.root.position.x = rx; soo.root.position.z = rz;
    const targetYaw = Math.atan2(ix, iz);
    let d = targetYaw - soo.root.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    soo.root.rotation.y += d * Math.min(1, dt * 12);
    // footsteps
    stepClock -= dt;
    if (stepClock <= 0) { sfx.step(); stepClock = 0.31; }
  }
  soo.update(dt, moving && mode === 'play', time);

  // camera follow (1ª or 3ª pessoa)
  if (camMode === 'follow') {
    const f = activeRoom === bedroom ? follow.bedroom : follow.living;
    updateFollowCamera(dt, f);
  }
}

function updateInteractionUI() {
  if (mode === 'play') {
    if (activeRoom === bedroom) {
      const d = bedroom.door;
      const near = isNearDoor();
      actionBtn.classList.toggle('hidden', !near);
      if (near) actionBtn.textContent = '🚪 Open Door';
      if (d.open && soo.root.position.x > 1.03 && soo.root.position.x < 2.25 && soo.root.position.z < 0.62) {
        enterLiving();
      }
    } else if (activeRoom === living) {
      actionBtn.classList.add('hidden');
      const gp = living.gift.position;
      const d = dist2D(soo.root.position.x, soo.root.position.z, gp.x, gp.z);
      if (!giftOpened && !giftModalDismissed) {
        if (d < 1.72) enterGiftModal();
      } else if (giftModalDismissed && !giftOpened) {
        if (d > 2.4) giftModalDismissed = false;
      } else if (giftOpened) {
        if (!replayArmed && d > 2.7) replayArmed = true;
        if (replayArmed && d < 1.72) {
          replayArmed = false;
          enterReplayModal();
        }
      }
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt > 0.06) dt = 0.06;
  time += dt;

  // room ambient updates
  if (activeRoom === living) living.update(dt);
  else { for (const u of bedroom.updaters) u(dt); }
  for (const d of dustSystems) d.update(dt, time);

  if (mode === 'play') {
    updatePlaying(dt);
  } else if (mode === 'giftModal' || mode === 'transition' || mode === 'video') {
    // idle animation only
    soo.update(dt, false, time);
    if (camMode === 'follow' && mode === 'giftModal') {
      updateFollowCamera(dt, follow.living);
    }
  } else if (mode === 'loading' || mode === 'intro' || mode === 'dialogue') {
    soo.update(dt, false, time);
  } else {
    soo.update(dt, false, time);
  }

  updateInteractionUI();

  // script / manual camera positions
  if (mode === 'intro' && povActive) {
    // lying in bed: explicit head rotation (yaw/pitch/roll) — stable, no spinning lookAt
    camera.position.copy(camState.pos);
    camera.position.y += Math.sin(time * 1.5) * 0.012;
    camera.position.x += Math.sin(time * 0.7) * 0.008;
    camera.position.z += Math.sin(time * 1.1) * 0.004;
    camera.rotation.set(povHead.pitch, povHead.yaw, povHead.roll, 'YXZ');
  } else if (mode === 'intro' || mode === 'dialogue' || mode === 'giftFocus' || mode === 'opening') {
    camera.position.copy(camState.pos);
    camera.lookAt(camState.look);
  } else if (mode === 'giftModal' || mode === 'transition') {
    if (camMode !== 'follow') { camera.position.copy(camState.pos); camera.lookAt(camState.look); }
  }
  // during 'play' camera follow handled in updatePlaying, except mode transitions above

  // gentle highlight for special gift if not opened
  if (!giftOpened) {
    // nothing extra; aura already pulses in room update
  }

  // adaptive resolution on high-DPI displays
  if (document.visibilityState === 'visible') {
    perfAccum += dt; perfFrames++;
    perfCooldown -= dt;
    if (perfCooldown <= 0 && perfAccum >= 1.2) {
      const base = basePixelRatio();
      if (base > 1.05) {
        const fps = perfFrames / perfAccum;
        let next = qualityScale;
        if (fps < 44 && qualityScale > 0.68) next = Math.max(0.68, qualityScale - 0.16);
        else if (fps > 57 && qualityScale < 1) next = Math.min(1, qualityScale + 0.1);
        if (Math.abs(next - qualityScale) > 0.01) {
          qualityScale = next;
          renderer.setPixelRatio(base * qualityScale);
          renderer.setSize(window.innerWidth, window.innerHeight);
        }
      }
      perfAccum = 0; perfFrames = 0; perfCooldown = 1.5;
    }
  }

  // optional debug camera override for visual checks
  if (window.__view) {
    const v = window.__view;
    camera.position.set(v.x, v.y, v.z);
    camera.lookAt(v.tx, v.ty, v.tz);
    if (v.fov && camera.fov !== v.fov) { camera.fov = v.fov; camera.updateProjectionMatrix(); }
  }

  renderer.render(scene, camera);
}

// ---------- Resize ----------
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(basePixelRatio() * qualityScale);
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));

// ---------- Boot ----------
// preload video metadata best-effort
video.load();

function boot() {
  // Ensure gift hitbox material is raycastable but invisible.
  living.gift.hitbox.material.colorWrite = false;
  living.gift.hitbox.material.depthWrite = false;
  living.gift.hitbox.material.transparent = true;
  living.gift.hitbox.material.opacity = 0;
  living.gift.hitbox.visible = true;

  // first render, then reveal
  animate();
  requestAnimationFrame(() => {
    setTimeout(() => {
      loading.classList.remove('show');
      setTimeout(startIntro, 550);
    }, 500);
  });
}
boot();

// expose for debugging
window.__soo = { scene, camera, renderer, soo, bedroom, living, sfx, analytics: getAnalyticsInfo, get mode() { return mode; }, get stage() { return giftStage; } };
