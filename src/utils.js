import * as THREE from 'three';

export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return tex;
}

export function woodFloorTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const planks = 6;
    for (let i = 0; i < planks; i++) {
      const y = (i * h) / planks;
      const base = 92 + ((i * 23) % 17);
      const g = ctx.createLinearGradient(0, y, 0, y + h / planks);
      g.addColorStop(0, `rgb(${base + 30},${base + 12},${base - 8})`);
      g.addColorStop(0.5, `rgb(${base + 22},${base + 5},${base - 14})`);
      g.addColorStop(1, `rgb(${base + 8},${base - 4},${base - 20})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, h / planks);
      // grain
      for (let k = 0; k < 35; k++) {
        ctx.strokeStyle = `rgba(30,12,4,${0.04 + Math.random() * 0.09})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const gy = y + Math.random() * (h / planks);
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(w * 0.3, gy + (Math.random() - 0.5) * 8, w * 0.7, gy + (Math.random() - 0.5) * 8, w, gy + (Math.random() - 0.5) * 4);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(15,6,2,0.55)';
      ctx.fillRect(0, y - 2, w, 4);
      const joint = ((i * 173) % 512);
      ctx.fillRect(joint, y, 3, h / planks);
    }
  }, { repeat: [4, 4] });
}

export function knitTexture(base = '#6f4b33', repeat = 3) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const cols = 7, rows = 9;
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw, y = r * ch + (c % 2 ? ch * 0.22 : 0);
        const lg = ctx.createLinearGradient(x, y, x + cw, y + ch);
        lg.addColorStop(0, 'rgba(255,255,255,0.13)');
        lg.addColorStop(0.45, 'rgba(255,255,255,0.02)');
        lg.addColorStop(1, 'rgba(0,0,0,0.26)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(x + cw * 0.5, y + ch * 0.98);
        ctx.quadraticCurveTo(x + cw * 0.04, y + ch * 0.5, x + cw * 0.16, y + ch * 0.04);
        ctx.lineTo(x + cw * 0.4, y + ch * 0.12);
        ctx.quadraticCurveTo(x + cw * 0.34, y + ch * 0.52, x + cw * 0.5, y + ch * 0.74);
        ctx.quadraticCurveTo(x + cw * 0.66, y + ch * 0.52, x + cw * 0.6, y + ch * 0.12);
        ctx.lineTo(x + cw * 0.84, y + ch * 0.04);
        ctx.quadraticCurveTo(x + cw * 0.96, y + ch * 0.5, x + cw * 0.5, y + ch * 0.98);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.07)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
    }
  }, { repeat: [repeat, repeat] });
}

export function plaidTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8f1f1f'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(20,55,35,0.82)';
    for (let i = 0; i < 4; i++) { ctx.fillRect(i * 64 + 8, 0, 26, h); }
    ctx.fillStyle = 'rgba(244,228,200,0.35)';
    for (let i = 0; i < 4; i++) { ctx.fillRect(i * 64 + 44, 0, 6, h); }
    ctx.globalCompositeOperation = 'multiply';
    for (let i = 0; i < 4; i++) { ctx.fillRect(0, i * 64 + 10, w, 24); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255,225,180,0.25)';
    for (let i = 0; i < 4; i++) { ctx.fillRect(0, i * 64 + 44, w, 4); }
  });
}

export function rugTexture(primary = '#7b1d22', accent = '#d9b06c', bg = '#e6d7bd', pattern = 'diamond') {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = primary; ctx.lineWidth = 16; ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = accent; ctx.lineWidth = 4; ctx.strokeRect(38, 38, w - 76, h - 76);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (pattern === 'diamond') {
      for (let r = 3; r >= 1; r--) {
        ctx.strokeStyle = r % 2 ? primary : accent;
        ctx.lineWidth = r === 3 ? 8 : 5;
        ctx.beginPath();
        ctx.moveTo(0, -r * 58); ctx.lineTo(r * 58, 0); ctx.lineTo(0, r * 58); ctx.lineTo(-r * 58, 0); ctx.closePath();
        ctx.stroke();
      }
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(0, -32); ctx.lineTo(32, 0); ctx.lineTo(0, 32); ctx.lineTo(-32, 0); ctx.closePath(); ctx.fill();
    } else if (pattern === 'snow') {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const rr = 140 + (i % 3) * 26;
        ctx.save(); ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr); ctx.rotate(a);
        ctx.strokeStyle = i % 2 ? '#d8e3ea' : '#f4ecd9'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        for (let k = 0; k < 6; k++) {
          ctx.rotate(Math.PI / 3);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -34); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(10, -28); ctx.moveTo(0, -18); ctx.lineTo(-10, -28); ctx.stroke();
        }
        ctx.restore();
      }
      ctx.strokeStyle = primary; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(0, 0, 220, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  });
}

export function nightWindowTexture(variant = 0) {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#081226'); g.addColorStop(0.55, '#13294a'); g.addColorStop(1, '#35506b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // stars
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = `rgba(255,${230 + Math.random() * 25},${190 + Math.random() * 40},${0.25 + Math.random() * 0.65})`;
      const r = Math.random() * 1.7 + 0.4;
      ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h * 0.6, r, 0, Math.PI * 2); ctx.fill();
    }
    // moon glow
    const mg = ctx.createRadialGradient(w * 0.78, h * 0.18, 4, w * 0.78, h * 0.18, 80);
    mg.addColorStop(0, 'rgba(255,246,220,0.9)'); mg.addColorStop(0.25, 'rgba(210,225,255,0.35)'); mg.addColorStop(1, 'rgba(120,150,210,0)');
    ctx.fillStyle = mg; ctx.fillRect(0, 0, w, h * 0.5);
    // hills
    ctx.fillStyle = '#c9d6e6';
    ctx.beginPath(); ctx.moveTo(0, h * 0.73);
    ctx.bezierCurveTo(w * 0.25, h * 0.62, w * 0.5, h * 0.78, w, h * 0.68);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e9f0f8';
    ctx.beginPath(); ctx.moveTo(0, h * 0.82);
    ctx.bezierCurveTo(w * 0.3, h * 0.74, w * 0.65, h * 0.86, w, h * 0.79);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    // village houses
    const houses = variant === 0 ? [
      [0.14, 0.7, 0.15], [0.34, 0.75, 0.11], [0.56, 0.7, 0.14], [0.76, 0.74, 0.12]
    ] : [[0.2, 0.72, 0.14], [0.45, 0.76, 0.12], [0.68, 0.7, 0.16], [0.88, 0.74, 0.1]];
    for (const [hx, hy, hs] of houses) {
      const bw = w * hs, bh = h * hs * 0.9;
      const x = w * hx - bw / 2, y = h * hy - bh;
      ctx.fillStyle = '#1a2232'; ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = '#f6ead0'; ctx.beginPath();
      ctx.moveTo(x - bw * 0.12, y); ctx.lineTo(x + bw * 0.5, y - bh * 0.55); ctx.lineTo(x + bw * 1.12, y); ctx.closePath(); ctx.fill();
      // snow on roof
      ctx.fillStyle = '#f4f7fb'; ctx.beginPath();
      ctx.moveTo(x - bw * 0.1, y); ctx.lineTo(x + bw * 0.5, y - bh * 0.55); ctx.lineTo(x + bw * 1.1, y);
      ctx.lineTo(x + bw * 0.85, y + bh * 0.08); ctx.lineTo(x + bw * 0.5, y - bh * 0.36); ctx.lineTo(x + bw * 0.15, y + bh * 0.08); ctx.closePath(); ctx.fill();
      // glowing windows
      ctx.fillStyle = '#ffd58a';
      ctx.fillRect(x + bw * 0.18, y + bh * 0.35, bw * 0.22, bh * 0.25);
      ctx.fillRect(x + bw * 0.58, y + bh * 0.35, bw * 0.22, bh * 0.25);
      // warm glow
      const hg = ctx.createRadialGradient(x + bw * 0.5, y + bh * 0.5, 2, x + bw * 0.5, y + bh * 0.5, bw * 1.2);
      hg.addColorStop(0, 'rgba(255,190,100,0.35)'); hg.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = hg; ctx.fillRect(x - bw, y - bh, bw * 3, bh * 2.4);
    }
    // trees
    for (let i = 0; i < 9; i++) {
      const tx = Math.random() * w, ty = h * (0.72 + Math.random() * 0.16), s = 16 + Math.random() * 22;
      ctx.fillStyle = '#122a2a'; ctx.beginPath(); ctx.moveTo(tx, ty - s * 1.8); ctx.lineTo(tx + s * 0.65, ty); ctx.lineTo(tx - s * 0.65, ty); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(245,250,255,0.75)'; ctx.beginPath(); ctx.moveTo(tx, ty - s * 1.8); ctx.lineTo(tx + s * 0.28, ty - s * 0.7); ctx.lineTo(tx - s * 0.08, ty - s * 0.85); ctx.closePath(); ctx.fill();
    }
    // snow drift
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`;
      ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * 1.6, 0, Math.PI * 2); ctx.fill();
    }
  });
}

export function labelTexture(text = 'TO: SOO') {
  return canvasTexture(512, 256, (ctx, w, h) => {
    // parchment tag
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#fff8e6'); g.addColorStop(1, '#f1dfbd');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#b08a4a'; ctx.lineWidth = 10; ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(176,138,74,0.4)'; ctx.lineWidth = 2; ctx.strokeRect(28, 28, w - 56, h - 56);
    ctx.fillStyle = '#7a1c1c';
    ctx.font = 'bold 72px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w * 0.435, h * 0.52);
    // little heart
    const hx = w * 0.865, hy = h * 0.5, s = 22;
    ctx.fillStyle = '#c8202a';
    ctx.beginPath();
    ctx.moveTo(hx, hy + s * 0.85);
    ctx.bezierCurveTo(hx - s * 1.5, hy - s * 0.2, hx - s * 0.75, hy - s * 1.1, hx, hy - s * 0.35);
    ctx.bezierCurveTo(hx + s * 0.75, hy - s * 1.1, hx + s * 1.5, hy - s * 0.2, hx, hy + s * 0.85);
    ctx.fill();
    // hole + string hint
    ctx.fillStyle = '#3b2a1a'; ctx.beginPath(); ctx.arc(60, 50, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a25e'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(60, 50); ctx.quadraticCurveTo(20, 130, 0, 170); ctx.stroke();
  });
}

let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  _glowTex = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,245,215,0.9)');
    g.addColorStop(0.55, 'rgba(255,210,140,0.35)');
    g.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  return _glowTex;
}

export function starTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    const grd = ctx.createRadialGradient(0, 0, 2, 0, 0, 60);
    grd.addColorStop(0, 'rgba(255,255,240,1)'); grd.addColorStop(0.3, 'rgba(255,225,150,0.8)'); grd.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(0, 0, 60, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 ? 14 : 58;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
  });
}

export function snowParticleTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

export function gradientOverlayTexture(colors = ['#ffe7ad', '#ffb75e', '#5b1a14']) {
  return canvasTexture(64, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h * 0.45, 2, w / 2, h * 0.45, h * 0.9);
    g.addColorStop(0, colors[0]); g.addColorStop(0.45, colors[1]); g.addColorStop(1, colors[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

export function makeStringLights(points, palette = ['#ffd27a', '#ff9d6b', '#fff3c4', '#ffb1b1']) {
  const group = new THREE.Group();
  if (!points.length) return group;
  const bulbGeo = new THREE.SphereGeometry(0.028, 6, 5);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, points.length);
  bulbs.castShadow = false;
  bulbs.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const colors = palette.map(c => new THREE.Color(c));
  const glowPos = new Float32Array(points.length * 3);
  const glowCols = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const col = colors[i % colors.length];
    dummy.position.copy(p);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
    bulbs.setColorAt(i, col);
    glowPos[i * 3] = p.x; glowPos[i * 3 + 1] = p.y; glowPos[i * 3 + 2] = p.z;
    glowCols[i * 3] = col.r; glowCols[i * 3 + 1] = col.g; glowCols[i * 3 + 2] = col.b;
  }
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  group.add(bulbs);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  glowGeo.setAttribute('color', new THREE.BufferAttribute(glowCols, 3));
  const glowMat = new THREE.PointsMaterial({
    map: glowTexture(), size: 0.28, vertexColors: true, transparent: true, opacity: 0.62,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
  });
  const glows = new THREE.Points(glowGeo, glowMat);
  glows.frustumCulled = false;
  group.add(glows);
  return group;
}
