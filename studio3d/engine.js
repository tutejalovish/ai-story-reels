// Small 3D story engine: characters with IK limbs and expressive faces, sets, skies, weather.
import * as THREE from 'three';
export { THREE };
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const ramp = (t, a, b) => ease((t - a) / (b - a));
export const lerp = (a, b, u) => a + (b - a) * u;
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function mat(color, o = {}) {
  const { rim = 0.35, rimColor = 0xffd9a0, ...rest } = o;
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, ...rest });
  if (rim) {
    const rc = new THREE.Color(rimColor);
    m.onBeforeCompile = (s) => {
      s.uniforms.uRim = { value: new THREE.Vector4(rc.r, rc.g, rc.b, rim) };
      s.fragmentShader = 'uniform vec4 uRim;\n' + s.fragmentShader.replace('#include <opaque_fragment>',
        'float rimF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);\noutgoingLight += uRim.rgb * uRim.a * rimF * (0.35 + diffuseColor.rgb);\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'rim';
  }
  return m;
}
export const gold = () => mat(0xf2b02e, { metalness: 0.55, roughness: 0.28, emissive: 0x6b3a00, emissiveIntensity: 0.55, rim: 0.7 });
export function mesh(g, m, x = 0, y = 0, z = 0, parent) {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; if (parent) parent.add(o); return o;
}
const sph = (r, a = 28, b = 20) => new THREE.SphereGeometry(r, a, b);
const lathe = (pts, n = 40) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), n);
const UP = V(0, 1, 0);
function place(o, a, b) {
  const d = b.clone().sub(a); const l = d.length();
  o.position.copy(a).addScaledVector(d, 0.5); o.scale.y = l; o.quaternion.setFromUnitVectors(UP, d.normalize());
}
/** Two-bone IK: returns the middle joint for a limb from a to b with bone lengths l1, l2. */
function joint(a, b, l1, l2, hint) {
  const d = b.clone().sub(a); let L = d.length(); const max = (l1 + l2) * 0.999;
  if (L > max) { b.copy(a).addScaledVector(d.normalize(), max); d.copy(b).sub(a); L = max; }
  d.normalize(); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const n = hint.clone().addScaledVector(d, -hint.dot(d)).normalize();
  return a.clone().addScaledVector(d, x).addScaledVector(n, h);
}
let glowTex;
export function glow(color, size, opacity = 1) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.45)'); g.addColorStop(0.6, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); glowTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity, fog: false }));
  s.scale.setScalar(size); return s;
}

export function crownMesh(R = 0.215, tall = false) {
    const k = tall ? 1.75 : 1, c = new THREE.Group(); const G = gold();
    mesh(lathe([[R * 0.86, 0], [R * 0.93, R * 0.1], [R * 0.86, R * 0.2], [R * 0.8, R * 0.42 * k], [R * 0.55, R * 0.75 * k], [R * 0.3, R * 0.95 * k], [R * 0.12, R * 1.08 * k], [0.001, R * 1.2 * k]]), G, 0, 0, 0, c);
    const gem = [0xd81e3c, 0x18a878, 0x2a62e0]; for (let i = -3; i <= 3; i++) { const a = i * 0.36; mesh(sph(R * 0.075, 12, 8), new THREE.MeshStandardMaterial({ color: gem[(i + 3) % 3], roughness: 0.1, emissive: gem[(i + 3) % 3], emissiveIntensity: 0.4 }), Math.sin(a) * R * 0.93, R * 0.1, Math.cos(a) * R * 0.93, c); }
    const pl = mesh(new THREE.ConeGeometry(R * 0.3, R * 0.75 * k, 4), G, 0, R * 0.42 * k, R * 0.75, c); pl.scale.z = 0.25; pl.rotation.x = -0.25;
    mesh(sph(R * 0.1, 12, 8), new THREE.MeshStandardMaterial({ color: 0xd81e3c, emissive: 0xd81e3c, emissiveIntensity: 0.6, roughness: 0.1 }), 0, R * 0.36 * k, R * 0.86, c);
    return c;
}

/**
 * Character. o: { child, skin, hair, cloth, cloth2, bare, female, veil, crown(0|1|2), beard, topknot, bun, arms4, tilak, height }
 * dhoti: wrapped legs instead of a skirt, so knees can bend and a leg can lift. sashR: sash thickness (0.01 = sacred thread).
 * Methods: hand(i, x, y, z) in torso space, fist(i, k), three(i), cross(), kneel(), foot(i, x, y, z, rot, kneeHint), face({smile, brow, blink, open, lx, ly}), head/torso groups for rotation.
 */
export function makeChar(o = {}) {
  const C = { child: false, skin: 0xc98a5b, hair: 0x1c1210, cloth: 0xe8a020, cloth2: 0xb0281c, bare: true, female: false, ...o };
  const leg = C.child ? 0.4 : 0.78, tor = C.child ? 0.36 : 0.56, R = C.child ? 0.235 : 0.215, w = C.child ? 0.135 : C.female ? 0.17 : 0.215;
  const aL = C.child ? 0.165 : 0.27, ar = C.child ? 0.043 : C.female ? 0.044 : 0.055, lr = C.child ? 0.055 : 0.075;
  const skin = mat(C.skin, { roughness: 0.55, rim: 0.45, rimColor: C.rimColor || 0xffc890 }), hair = mat(C.hair, { roughness: 0.72, rim: 0.35 });
  const cloth = mat(C.cloth, { roughness: 0.75, side: THREE.DoubleSide }), cloth2 = mat(C.cloth2, { roughness: 0.7, side: THREE.DoubleSide }), G = gold();
  const root = new THREE.Group(), body = new THREE.Group(), torso = new THREE.Group(), head = new THREE.Group();
  root.add(body); body.position.y = leg; body.add(torso);
  // Torso
  const tp = C.female
    ? [[0.001, -0.04], [w * 0.8, -0.03], [w * 0.72, tor * 0.3], [w * 0.95, tor * 0.62], [w * 0.92, tor * 0.86], [w * 0.45, tor * 0.99], [0.05, tor * 1.03]]
    : [[0.001, -0.05], [w * 0.78, -0.03], [w * 0.8, tor * 0.25], [w * 1.0, tor * 0.62], [w * 1.0, tor * 0.84], [w * 0.55, tor * 0.99], [0.055, tor * 1.04]];
  const curve = new THREE.SplineCurve(tp.map((p) => new THREE.Vector2(...p))).getPoints(28).map((p) => [Math.max(p.x, 0.001), p.y]);
  const tm = mesh(lathe(curve), C.bare ? skin : cloth2, 0, 0, 0, torso); tm.scale.z = 0.72;
  mesh(new THREE.CylinderGeometry(R * 0.3, R * 0.36, 0.14, 20), skin, 0, tor + 0.03, 0, torso);
  // Sash, belt, necklace
  if (C.sash !== false) {
    const pts = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; pts.push(V(Math.cos(a) * w * (1.04 - 0.17 * Math.cos(a) ** 2), tor * 0.52 + Math.cos(a) * tor * 0.4, Math.sin(a) * w * 0.82)); }
    const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 60, C.sashR || 0.028, 8, true); mesh(tg, C.bare ? cloth2 : cloth, 0, 0, 0, torso);
  }
  const belt = mesh(new THREE.TorusGeometry(w * 0.83, 0.022, 10, 40), G, 0, 0, 0, torso); belt.rotation.x = Math.PI / 2; belt.scale.y = 0.78; belt.visible = C.belt !== false;
  if (C.jewel !== false) for (const [r, y, th] of [[0.62, 0.9, 0.014], [0.78, 0.8, 0.012]]) {
    const n = mesh(new THREE.TorusGeometry(w * r, th, 8, 40), G, 0, tor * y, w * 0.12, torso); n.rotation.x = Math.PI / 2 - 0.55; n.scale.y = 0.95;
  }
  if (C.pallu) { // sari end lying flat across the chest, over the left shoulder
    const pg = new THREE.PlaneGeometry(1, 1, 30, 14), q = pg.attributes.position, pr = curve.map((a) => a); const rad = (y) => { let b = pr[0]; for (const a of pr) if (a[1] <= y) b = a; return b[0]; };
    for (let i = 0; i < q.count; i++) { const u = q.getX(i) + 0.5, v = q.getY(i), y = lerp(-0.03, tor * 0.9, Math.min(1, u / 0.85)) + v * tor * lerp(0.5, 0.2, u) * (1 - Math.abs(u - 0.5) * 0.5), yy = Math.min(y, tor * (0.86 + v * 0.05)), r = rad(clamp(yy, -0.02, tor * 0.93)) + 0.013 + Math.sin(v * 34) * 0.003, a = lerp(-1.75, 2.1, u) - v * 0.25; q.setXYZ(i, Math.sin(a) * r, yy, Math.cos(a) * r * 0.74 + 0.004); }
    pg.computeVertexNormals(); mesh(pg, cloth, 0, 0, 0, torso); }
  if (C.garland) { const f = mat(0xffffff), f2 = mat(0xe2552b); for (let i = 0; i <= 34; i++) { const a = (i / 34) * Math.PI - Math.PI, x = Math.cos(a) * w * 0.72, y = tor * 0.95 + Math.sin(a) * tor * 1.25; mesh(sph(0.026, 8, 6), i % 4 ? f : f2, x, y, w * 0.78 + 0.03 - Math.max(0, (y - tor * 0.7)) * 0.35, torso); } }
  // Lower cloth with pleats
  const len = C.robe ?? (C.dhoti ? leg * 0.24 : C.female ? leg * 0.97 : C.child ? leg * 0.62 : leg * 0.86);
  const sk = lathe([[w * 0.8, 0.03], [w * (C.dhoti ? 1.06 : 0.98), -len * 0.15], [w * (C.dhoti ? 1.2 : 1.12), -len * 0.5], [w * (C.female ? 1.55 : 1.22), -len]], 72);
  const sp = sk.attributes.position; for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), z = sp.getZ(i), y = sp.getY(i), a = Math.atan2(z, x), k = 1 + Math.sin(a * 16) * 0.035 * clamp(-y / len); sp.setX(i, x * k); sp.setZ(i, z * k * 1.0); }
  sk.computeVertexNormals(); const skirt = mesh(sk, cloth, 0, 0, 0, body);
  const hem = mesh(new THREE.TorusGeometry(w * (C.female ? 1.55 : C.dhoti ? 1.12 : 1.22), 0.014, 8, 60), G, 0, -len, 0, body); hem.rotation.x = Math.PI / 2; hem.scale.y = 1.0; if (C.dhoti) hem.visible = false;
  let panel; if (C.dhoti) { const pw = w * 0.62, pl = leg * 0.62, pg = new THREE.PlaneGeometry(pw, pl, 40, 6), q = pg.attributes.position; for (let i = 0; i < q.count; i++) { const f = 0.5 - q.getY(i) / pl; q.setZ(i, Math.sin(q.getX(i) / pw * 38) * 0.01 + Math.min(1, f * 6) * w * 0.24 - Math.abs(q.getX(i)) * 0.25); q.setX(i, q.getX(i) * (0.75 + f * 0.4)); } pg.computeVertexNormals(); panel = new THREE.Group(); panel.position.set(0, -0.012, w * 1.0); mesh(pg, cloth2, 0, -pl / 2, 0, panel); mesh(new THREE.BoxGeometry(pw * 1.12, 0.018, 0.012), G, 0, -pl, 0.02, panel); body.add(panel); }
  // Head
  torso.add(head); head.position.y = tor + (C.child ? 0.075 : 0.05); const H = new THREE.Group(); H.position.y = R * 0.86; head.add(H);
  const hg = sph(R, 48, 36); const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) { let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i); const k = clamp(-y / R); x *= 1 - k * k * 0.3; z *= 0.96 - k * 0.04; if (z > 0 && y < 0) z += k * R * 0.05; hp.setXYZ(i, x, y * (C.child ? 0.98 : 1.06), z); }
  hg.computeVertexNormals(); mesh(hg, skin, 0, 0, 0, H);
  const ear = sph(R * 0.2, 14, 10); const face = {};
  for (const s of [-1, 1]) {
    const e = mesh(ear, skin, s * R * 0.97, -R * 0.05, 0, H); e.scale.set(0.45, 1.1, 0.8);
    if (C.jewel !== false) mesh(new THREE.TorusGeometry(R * 0.11, R * 0.03, 8, 18), G, s * R * 1.02, -R * 0.36, 0.01, H).rotation.y = Math.PI / 2;
  }
  const er = R * (C.child ? 0.27 : 0.225), ex = R * 0.37, ez = R * 0.735, ey = R * 0.02;
  const white = new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.18, emissive: 0x554f48, emissiveIntensity: 0.5 }), iris = new THREE.MeshStandardMaterial({ color: C.iris || 0x5a2d12, roughness: 0.15, emissive: 0x2a1206 }), pup = new THREE.MeshBasicMaterial({ color: 0x080404 }), hi = new THREE.MeshBasicMaterial({ color: 0xffffff }), dark = mat(0x140b08, { rim: 0 });
  const eyes = [-1, 1].map((s) => {
    const g = new THREE.Group(); g.position.set(s * ex, ey, ez); H.add(g); mesh(sph(er), white, 0, 0, 0, g).castShadow = false;
    const ball = new THREE.Group(); g.add(ball);
    const cap = (r, a, m) => { const c = mesh(new THREE.SphereGeometry(er * r, 24, 10, 0, Math.PI * 2, 0, a), m, 0, 0, 0, ball); c.rotation.x = Math.PI / 2; c.castShadow = false; };
    cap(1.012, 0.62, iris); cap(1.022, 0.36, pup);
    const h = mesh(sph(er * 0.13, 8, 6), hi, er * 0.24, er * 0.32, er * 0.93, g); h.castShadow = false;
    const lid = new THREE.Group(); g.add(lid); mesh(new THREE.SphereGeometry(er * 1.06, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0, 0, lid).castShadow = false;
    const l = mesh(new THREE.TorusGeometry(er * 1.06, er * (C.old ? 0.1 : 0.07), 8, 30, Math.PI), dark, 0, 0, 0, lid); l.rotation.x = Math.PI / 2; l.castShadow = false;
    const br = mesh(new THREE.CapsuleGeometry(R * 0.035, R * 0.3, 4, 10), C.beard || C.old ? mat(C.hair) : dark, s * ex * 1.03, R * 0.42, R * 0.88, H); br.rotation.z = Math.PI / 2;
    if (C.old) { g.scale.set(1.04, 0.86, 0.82); br.scale.set(1.1, 0.85, 0.7); }
    return { s, ball, lid, br, h };
  });
  const nose = mesh(sph(R * 0.115, 16, 12), skin, 0, -R * 0.2, R * 0.97, H); nose.scale.set(0.95, 0.9, 0.85);
  const lipM = mat(C.female ? 0xa8322c : new THREE.Color(C.skin).multiplyScalar(0.5).getHex(), { rim: 0 });
  const smile = mesh(new THREE.TorusGeometry(R * 0.24, R * 0.028, 8, 24, Math.PI * 0.72), lipM, 0, -R * 0.27, R * (C.old ? 0.91 : 0.87), H); smile.rotation.z = Math.PI + Math.PI * 0.14; smile.rotation.x = 0.25;
  const sad = mesh(new THREE.TorusGeometry(R * 0.2, R * 0.028, 8, 24, Math.PI * 0.66), lipM, 0, -R * 0.66, R * 0.78, H); sad.rotation.z = Math.PI * 0.17; sad.rotation.x = 0.35;
  const mouth = mesh(sph(R * 0.13, 16, 12), mat(0x5a1512, { rim: 0 }), 0, -R * 0.5, R * 0.83, H);
  for (const m of [smile, sad, mouth, nose]) m.castShadow = false;
  if (C.tilak) { const t = mesh(new THREE.CapsuleGeometry(R * 0.035, R * 0.22, 4, 8), new THREE.MeshStandardMaterial({ color: C.tilak, emissive: C.tilak, emissiveIntensity: 0.25 }), 0, R * 0.47, R * 0.885, H); t.rotation.x = -0.45; if (C.female) t.scale.set(1.7, 0.35, 1); }
  // Hair
  const hgeo = new THREE.SphereGeometry(R * 1.07, 120, 30, 0, Math.PI * 2, 0, 1.72), hq = hgeo.attributes.position; for (let i = 0; i < hq.count; i++) { const a = Math.atan2(hq.getZ(i), hq.getX(i)), y = hq.getY(i) / R, k = 1 + (Math.sin(a * 26 + y * 5) * 0.012 + Math.sin(a * 11 - y * 7) * 0.012) * clamp(1.15 - y); hq.setXYZ(i, hq.getX(i) * k, hq.getY(i) * k, hq.getZ(i) * k); } hgeo.computeVertexNormals();
  const cap = mesh(hgeo, hair, 0, R * 0.03, -R * 0.05, H); cap.rotation.x = -(C.hairline ?? 0.62); if (!C.child) cap.scale.y = 1.05;
  if (C.child) { const r = rng(5); for (let i = 0; i < 11; i++) { const a = -1.15 + (i / 10) * 2.3; const c = mesh(sph(R * 0.2, 12, 10), hair, Math.sin(a) * R * 0.88, R * (0.66 + r() * 0.08 - Math.abs(a) * 0.24), Math.cos(a) * R * 0.72, H); c.scale.set(1, 0.72, 0.8); } }
  if (C.topknot) { mesh(sph(R * 0.36), hair, 0, R * 1.18, -R * 0.12, H); const b = mesh(new THREE.TorusGeometry(R * 0.24, R * 0.06, 8, 24), C.beads ? mat(0x7a3b1a) : G, 0, R * 0.98, -R * 0.1, H); b.rotation.x = Math.PI / 2; }
  if (C.bun) mesh(sph(R * 0.42), hair, 0, -R * 0.1, -R * 1.12, H);
  if (C.longhair) { const l = mesh(new THREE.CapsuleGeometry(R * 0.72, R * 1.0, 8, 24), hair, 0, -R * 0.75, -R * 0.42, H); l.scale.z = 0.55; }
  if (C.beard === 2) { // full beard that grows from the cheeks and chin
    const bg = sph(R, 128, 96), q = bg.attributes.position, L = C.beardLen ?? 0.35; for (let i = 0; i < q.count; i++) { let x = q.getX(i), y = q.getY(i), z = q.getZ(i); const a = Math.abs(Math.atan2(x, z)), k = clamp(-y / R), edge = lerp(-0.6, 0.02, ease(a / 1.15)) * R, m = ease((edge - y) / (R * 0.16)) * (1 - ease((a - 1.35) / 0.35) * (y > -R * 0.75 ? 1 : 0)); x *= 1 - k * k * 0.3; z *= 0.96 - k * 0.04; if (z > 0 && y < 0) z += k * R * 0.05; const f = lerp(0.93, 1.09 + Math.sin(a * 24 + y * 40) * 0.012, m); q.setXYZ(i, x * f, y * 1.06 * f - m * k * k * R * L, z * f + m * k * R * 0.1); } bg.computeVertexNormals(); mesh(bg, hair, 0, 0, 0, H); for (const s of [-1, 1]) { const m = mesh(new THREE.CapsuleGeometry(R * 0.055, R * 0.22, 4, 8), hair, s * R * 0.15, -R * 0.36, R * 0.95, H); m.rotation.z = s * 1.25; } }
  else if (C.beard) { const b = mesh(sph(R * 0.62, 24, 18), hair, 0, -R * 0.95, R * 0.42, H); b.scale.set(0.95, 1.05, 0.6); for (const s of [-1, 1]) { const m = mesh(new THREE.CapsuleGeometry(R * 0.06, R * 0.22, 4, 8), hair, s * R * 0.15, -R * 0.37, R * 0.95, H); m.rotation.z = s * 1.15; } }
  if (C.moustache) for (const s of [-1, 1]) { const m = mesh(new THREE.CapsuleGeometry(R * 0.055, R * 0.24, 4, 8), hair, s * R * 0.17, -R * 0.36, R * 0.93, H); m.rotation.z = s * 1.3; }
  if (C.veil) { const v = mesh(new THREE.SphereGeometry(R * 1.2, 40, 24, 0, Math.PI * 2, 0, 1.75), cloth, 0, 0, -R * 0.1, H); v.rotation.x = -0.85; const d = mesh(new THREE.CapsuleGeometry(R * 0.9, tor * 0.75, 8, 24), cloth, 0, -R * 1.7, -R * 0.62, H); d.scale.z = 0.42; }
  if (C.veilEdge) { const v = mesh(new THREE.TorusGeometry(R * 1.195, R * 0.045, 8, 60), mat(C.veilEdge), 0, 0, 0, H); const q = new THREE.Group(); H.add(q); q.position.z = -R * 0.1; q.rotation.x = -0.85; q.add(v); v.position.y = R * 1.2 * Math.cos(1.75); v.rotation.x = Math.PI / 2; }
  if (C.turban) { const tm2 = mat(C.turban, { roughness: 0.85 }), q = new THREE.Group(); H.add(q); q.position.set(0, R * 0.52, -R * 0.08); q.rotation.x = -0.2; for (let i = 0; i < 4; i++) { const m = mesh(new THREE.TorusGeometry(R * (0.86 - i * 0.12), R * 0.2, 12, 40), tm2, 0, R * i * 0.17, 0, q); m.rotation.set(Math.PI / 2 + (i % 2 ? 0.13 : -0.13), (i % 2 ? 0.1 : -0.1), 0); } mesh(sph(R * 0.66), tm2, 0, R * 0.4, 0, q).scale.y = 0.7; const tl = mesh(new THREE.CapsuleGeometry(R * 0.16, R * 0.8, 6, 12), tm2, R * 0.55, -R * 0.45, -R * 0.75, q); tl.rotation.z = 0.2; tl.scale.z = 0.5; }
  if (C.braids) for (const e of [-1, 1]) { for (let i = 0; i < 5; i++) mesh(sph(R * (0.2 - i * 0.018), 12, 10), hair, e * R * (0.98 + i * 0.03), -R * (0.3 + i * 0.27), R * 0.12, H); const rb = mat(C.braids); for (const f of [-1, 1]) { const b = mesh(sph(R * 0.14, 12, 8), rb, e * R * 1.1 + f * R * 0.13, -R * 1.5, R * 0.16, H); b.scale.set(1.1, 0.7, 0.4); b.rotation.z = f * 0.5; } }
  let crown; if (C.crown) {
    crown = crownMesh(R, C.crown === 2); crown.position.set(0, R * 0.62, -R * 0.08); crown.rotation.x = -0.12; H.add(crown);
  }
  if (C.feather) { const f = mesh(sph(R * 0.2, 16, 12), mat(0x0d8f6a), R * 0.5, R * 1.5, 0, H); f.scale.set(0.8, 1.4, 0.15); const g2 = mesh(sph(R * 0.1, 12, 8), mat(0x1b3fd0, { emissive: 0x1b3fd0 }), R * 0.5, R * 1.58, R * 0.03, H); g2.scale.z = 0.3; }
  // Limbs
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 18);
  const limb = (r1, m, par) => { const a = mesh(cyl.clone(), m, 0, 0, 0, par), b = mesh(cyl.clone(), m, 0, 0, 0, par); a.scale.set(r1, 1, r1); b.scale.set(r1 * 0.86, 1, r1 * 0.86); return { a, b, j0: mesh(sph(r1 * 1.05, 16, 12), m, 0, 0, 0, par), j1: mesh(sph(r1 * 0.98, 16, 12), m, 0, 0, 0, par) }; };
  const arms = []; const nA = C.arms4 ? 4 : 2;
  for (let i = 0; i < nA; i++) {
    const s = i % 2 ? 1 : -1, back = i > 1, L = limb(ar, skin, torso), hnd = new THREE.Group(); torso.add(hnd);
    const pm = mesh(sph(ar * 1.12, 16, 12), skin, 0, ar * 0.5, 0, hnd); pm.scale.set(0.85, 1.25, 0.6);
    const fing = []; for (let f = -1.5; f <= 1.5; f++) fing.push(mesh(new THREE.CapsuleGeometry(ar * 0.25, ar * 0.95, 5, 14), skin, f * ar * 0.44, ar * 1.9 - Math.abs(f) * ar * 0.12, 0, hnd));
    const th = mesh(new THREE.CapsuleGeometry(ar * 0.27, ar * 0.7, 3, 8), skin, -s * ar * 1.0, ar * 0.75, ar * 0.1, hnd); th.rotation.z = s * 0.6;
    const bang = C.jewel !== false ? mesh(new THREE.TorusGeometry(ar * 0.98, ar * 0.2, 8, 20), G, 0, 0, 0, torso) : null;
    if (!C.bare && !back) { L.sl = mesh(cyl.clone(), cloth2, 0, 0, 0, torso); L.sl.scale.set(ar * 1.3, 1, ar * 1.3); }
    arms.push({ s, back, ...L, hnd, fing, th, bang, sh: V(s * w * (back ? 0.86 : 1.0), tor * (back ? 0.88 : 0.82), back ? -0.05 : 0) });
  }
  const legs = [-1, 1].map((s) => {
    const L = limb(C.dhoti ? lr * 1.5 : lr, skin, body); L.a.material = L.j0.material = L.j1.material = cloth; const f = new THREE.Group(); body.add(f);
    const fm = mesh(sph(lr * 1.1, 18, 12), skin, 0, 0, 0, f); fm.scale.set(0.85, 0.6, 1.6);
    if (C.dhoti) {
      L.b.scale.set(lr * 0.78, 1, lr * 0.78); L.c = mesh(new THREE.CylinderGeometry(lr * 1.42, lr * 1.12, 1, 18), cloth, 0, 0, 0, body); L.cuff = mesh(new THREE.TorusGeometry(lr * 1.12, lr * 0.13, 8, 24), G, 0, 0, 0, body);
      for (let i = 0; i < 5; i++) mesh(sph(lr * (i ? 0.24 : 0.32), 10, 8), skin, -s * lr * (0.62 - i * 0.33), -lr * 0.22, lr * (1.62 - i * i * 0.05), f);
    }
    if (C.female) for (const m of [L.a, L.b, L.j0, L.j1]) m.visible = false; // the long skirt covers the legs
    return { s, ...L, f, hip: V(s * w * 0.46, -0.03, 0) };
  });
  const bone = C.dhoti ? (leg - 0.03 - lr * 0.7) * 0.507 : leg * 0.475;
  const curl = (f, j, k) => { const o = j - 1.5; f.rotation.set(k * 2.1, 0, 0); f.position.set(o * ar * 0.44, lerp(ar * 1.9 - Math.abs(o) * ar * 0.12, ar * 1.25, k), k * ar * 0.55); f.scale.set(1, 1, 1); };
  const api = {
    root, body, torso, head, H, R, w, leg, tor, skirt, hem, C, crown, panel, arms, legs,
    hand(i, x, y, z, rot) {
      const A = arms[i], p = V(x, y, z), e = joint(A.sh, p, aL, aL, V(A.s * 0.9, -0.75, A.back ? -0.2 : -0.35));
      place(A.a, A.sh, e); place(A.b, e, p); A.j0.position.copy(A.sh); A.j1.position.copy(e); A.hnd.position.copy(p);
      if (rot) A.hnd.rotation.set(...rot); else A.hnd.quaternion.setFromUnitVectors(UP, p.clone().sub(e).normalize());
      if (A.bang) { A.bang.position.copy(p).lerp(e, 0.12); A.bang.quaternion.setFromUnitVectors(V(0, 0, 1), p.clone().sub(e).normalize()); }
      if (A.sl) { place(A.sl, A.sh, A.sh.clone().lerp(e, 0.7)); } return api;
    },
    foot(i, x, y, z, rot, hint) {
      const L = legs[i], p = V(x, y - leg + lr * 0.7, z), k = joint(L.hip, p, bone, bone, hint ? V(...hint) : V(L.s * 0.1, 0, 1)); place(L.a, L.hip, k); place(L.b, k, p); L.j0.position.copy(L.hip); L.j1.position.copy(k); L.f.position.copy(p); L.f.rotation.set(...(rot || [0, 0, 0])); L.f.translateY(-lr * 0.15); L.f.translateZ(lr * 0.75);
      if (L.c) { const e = k.clone().lerp(p, 0.78); place(L.c, e, k); L.cuff.position.copy(e); L.cuff.quaternion.setFromUnitVectors(V(0, 0, 1), p.clone().sub(k).normalize()); } return api;
    },
    fist(i, k = 1) { arms[i].fing.forEach((f, j) => { curl(f, j, k); }); return api; },
    three(i) { arms[i].fing.forEach((f, j) => { const out = arms[i].s > 0 ? 3 : 0; curl(f, j, j === out ? 1 : 0); if (j !== out) { f.scale.set(1, 1.25, 1); f.rotation.z = -(j - 1.5) * 0.14; f.position.x = (j - 1.5) * ar * 0.56; } }); arms[i].th.rotation.z = -arms[i].s * 0.75; arms[i].th.position.set(-arms[i].s * ar * 0.35, ar * 0.8, ar * 0.65); return api; },
    /** Sit cross-legged on the ground. */
    cross() { const d = leg - lr * 1.7; body.position.y = leg - d; for (const i of [0, 1]) { const s = i ? 1 : -1; api.foot(i, -s * w * 0.35, d + lr * 0.1 + i * lr * 0.5, leg * (0.4 + i * 0.12), [0, -s * 1.2, 0], [s * 1.6, 0.25, 0.5]); } if (panel) panel.visible = false; return api; },
    /** Kneel, sitting back on the heels by k (0 upright, 1 low). */
    kneel(k = 0.5) { const hy = leg * lerp(0.53, 0.36, k); body.position.y = hy; for (const i of [0, 1]) api.foot(i, (i ? 1 : -1) * w * 0.55, leg - hy + lr * 0.35, -leg * lerp(0.42, 0.3, k), [1.2, 0, 0], [(i ? 1 : -1) * 0.12, -0.55, 1]); if (panel) panel.visible = false; return api; },
    face({ wide = 1, smile: sm = 0.6, brow = 0, blink = 0, open = 0, lx = 0, ly = 0 } = {}) {
      smile.visible = sm >= 0 && open < 0.15; sad.visible = sm < 0 && open < 0.15; mouth.visible = open >= 0.15; smile.scale.set(0.85 + Math.abs(sm) * 0.5, 0.4 + Math.abs(sm) * 0.8, 1); mouth.scale.set(wide, 0.35 + open * 0.8, 0.5);
      for (const e of eyes) { e.ball.rotation.set(-ly * 0.5, lx * 0.5, 0); e.lid.rotation.x = lerp(-0.72, 0.95, blink); e.h.visible = blink < 0.6; e.br.rotation.z = Math.PI / 2 + e.s * brow * -0.42; e.br.position.y = R * ((C.old ? 0.31 : 0.42) + Math.max(0, brow) * 0.05); } return api;
    },
    stand() { api.foot(0, -w * 0.46, 0, 0).foot(1, w * 0.46, 0, 0); api.hand(0, -w * 1.25, tor * 0.82 - aL * 1.85, 0.05); api.hand(1, w * 1.25, tor * 0.82 - aL * 1.85, 0.05); if (nA > 2) { api.hand(2, -w * 2.1, tor * 1.1, 0.02); api.hand(3, w * 2.1, tor * 1.1, 0.02); } api.face(); return api; },
    namaste(y = 0.62) { const z = w * 0.72 + 0.1; api.hand(0, -ar * 0.62, tor * y, z, [-0.25, 1.45, 0]); api.hand(1, ar * 0.62, tor * y, z, [-0.25, -1.45, 0]); return api; },
    walk(t, sp = 1, st = 0.16) { const p = t * sp * Math.PI * 2; for (const i of [0, 1]) { const a = p + i * Math.PI; api.foot(i, (i ? 1 : -1) * w * 0.44, Math.max(0, Math.sin(a)) * st * 0.55, -Math.cos(a) * st); const b = a + Math.PI; api.hand(i, (i ? 1 : -1) * w * 1.35, tor * 0.82 - aL * 1.7, -Math.cos(b) * st * 0.8 + 0.03); } body.position.y = leg - 0.012 + Math.abs(Math.sin(p)) * 0.022; torso.rotation.z = Math.sin(p) * 0.025; return api; },
    sit() { skirt.scale.y = 0.45; hem.position.y = -len * 0.45; api.foot(0, -w * 0.62, 0.02, leg * 0.62).foot(1, w * 0.62, 0.02, leg * 0.62); return api; },
    blinkAt(t, seed = 0) { const c = (t + seed * 1.37) % 2.9; return c < 0.16 ? Math.sin((c / 0.16) * Math.PI) : 0; },
  };
  if (C.height) root.scale.setScalar(C.height);
  return api.stand();
}

// ---------- Skies, sets and weather ----------
export function sky(top, mid, low, bright = 1) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(mid) }, c: { value: new THREE.Color(low) }, k: { value: bright } }, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;uniform vec3 a,b,c;uniform float k;float h(vec2 q){return fract(sin(dot(q,vec2(12.9,78.2)))*43758.5);}void main(){float y=normalize(p).y;vec3 o=mix(c,b,smoothstep(-.06,.22,y));o=mix(o,a,smoothstep(.18,.75,y));o+=(h(gl_FragCoord.xy)-.5)/200.;gl_FragColor=vec4(o*k,1.);\n#include <colorspace_fragment>\n}' });
  const s = new THREE.Mesh(sph(90, 32, 24), m); s.renderOrder = -10; return s;
}
export function stars(n = 900, seed = 3, r = 80, size = 0.55) {
  const g = new THREE.BufferGeometry(), R = rng(seed), p = [], c = []; for (let i = 0; i < n; i++) { const u = R() * 0.98 + 0.02, a = R() * 6.283, q = Math.sqrt(1 - u * u); p.push(q * Math.cos(a) * r, u * r, q * Math.sin(a) * r); const b = 0.35 + R() * 0.65, w = R(); c.push(b, b * (0.88 + 0.1 * w), b * (0.8 + 0.3 * w)); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const pt = glow(0xffffff, 1).material.map;
  return new THREE.Points(g, new THREE.PointsMaterial({ size, map: pt, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
}
/** Star trails circling a pole at the group origin (facing +z). */
export function trails(n = 150, seed = 9, rMax = 42) {
  const g = new THREE.Group(), R = rng(seed), cols = [0xbfd4ff, 0xffe2b0, 0x8fb0ff, 0xffffff];
  for (let i = 0; i < n; i++) { const r = 2.2 + Math.pow(R(), 0.75) * rMax, a = R() * 6.283, l = 0.35 + R() * 0.75; const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025 + R() * 0.045, 4, 48, l), new THREE.MeshBasicMaterial({ color: cols[i % 4], transparent: true, opacity: 0.25 + R() * 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.rotation.z = a; g.add(m); }
  return g;
}
export function rays(color, n = 14, len = 14, op = 0.12, spike = false) {
  const g = new THREE.Group(); for (let i = 0; i < n; i++) { const s = new THREE.Shape(); const w = 0.05 + (i % 3) * 0.03; if (spike) { const q = len * (i % 2 ? 0.55 : 1); s.moveTo(-0.13, 0); s.lineTo(0, q); s.lineTo(0.13, 0); } else { s.moveTo(0, 0); s.lineTo(-w * len * 0.5, len * (0.7 + (i % 4) * 0.1)); s.lineTo(w * len * 0.5, len * (0.7 + (i % 4) * 0.1)); } const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.rotation.z = (i / n) * 6.283; g.add(m); } return g;
}
let leafGeo;
export function tree(seed = 1, h = 4, leaf = 0x3f8f3a, n = 1500) {
  const R = rng(seed), g = new THREE.Group(), bark = mat(0x5b3a24, { roughness: 0.95, rim: 0.25 });
  const c = new THREE.CatmullRomCurve3([V(0, -0.2, 0), V((R() - 0.5) * 0.4, h * 0.3, (R() - 0.5) * 0.3), V((R() - 0.5) * 0.8, h * 0.65, 0), V((R() - 0.5) * 0.9, h, 0)]);
  const tg = new THREE.TubeGeometry(c, 20, 0.2 * h / 4, 12); const p = tg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), cc = c.getPoint(clamp((y + 0.2) / (h + 0.2))), k = 1.75 - 1.15 * clamp(y / h) + Math.max(0, 0.5 - y) * 1.4; p.setX(i, cc.x + (p.getX(i) - cc.x) * k); p.setZ(i, cc.z + (p.getZ(i) - cc.z) * k); } tg.computeVertexNormals(); mesh(tg, bark, 0, 0, 0, g);
  if (!leafGeo) { leafGeo = new THREE.BufferGeometry(); leafGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.07, 0.12, 0.02, 0, 0.27, 0, -0.07, 0.12, 0.02], 3)); leafGeo.setIndex([0, 1, 2, 0, 2, 3]); leafGeo.computeVertexNormals(); }
  const clumps = []; for (let i = 0; i < 8; i++) { const a = R() * 6.283, q = h * (0.08 + R() * 0.3); clumps.push([Math.cos(a) * q, h * (0.8 + R() * 0.45), Math.sin(a) * q, h * (0.16 + R() * 0.12)]); }
  const lm = mat(0xffffff, { side: THREE.DoubleSide, roughness: 0.8, rim: 0.1 }), im = new THREE.InstancedMesh(leafGeo, lm, n), d = new THREE.Object3D(), base = new THREE.Color(leaf), col = new THREE.Color();
  for (let i = 0; i < n; i++) { const k = clumps[i % 8], u = R() * 2 - 1, a = R() * 6.283, q = Math.sqrt(1 - u * u), rr = k[3] * (0.75 + R() * 0.35); d.position.set(k[0] + q * Math.cos(a) * rr, k[1] + u * rr * 0.72, k[2] + q * Math.sin(a) * rr); d.rotation.set(R() * 6, R() * 6, R() * 6); d.scale.setScalar((1 + R()) * h / 4.5); d.updateMatrix(); im.setMatrixAt(i, d.matrix); col.copy(base).offsetHSL((R() - 0.5) * 0.05, 0, (u * 0.09) + (R() - 0.5) * 0.07); im.setColorAt(i, col); }
  im.castShadow = true; im.receiveShadow = true; g.add(im); const core = mat(new THREE.Color(leaf).multiplyScalar(0.42).getHex(), { rim: 0 }); for (const k of clumps) mesh(sph(k[3] * 0.82, 12, 10), core, k[0], k[1], k[2], g).scale.y = 0.72; g.userData.leaves = im; return g;
}
export function ground(color, size = 60, bump = 0.35, seed = 2, flat = 2.2) {
  const g = new THREE.PlaneGeometry(size, size, 90, 90); g.rotateX(-Math.PI / 2); const p = g.attributes.position, c = [], b = new THREE.Color(color), k = new THREE.Color(), R = rng(seed);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = clamp((Math.hypot(x, z * 0.6) - flat) / 6); p.setY(i, (Math.sin(x * 0.6 + seed) * Math.cos(z * 0.5) + Math.sin(x * 1.3 + z * 0.9) * 0.4) * bump * d); k.copy(b).offsetHSL(0, 0, (R() - 0.5) * 0.045); c.push(k.r, k.g, k.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return mesh(g, mat(0xffffff, { vertexColors: true, roughness: 1, rim: 0 }));
}
export function grass(n = 6000, color = 0x4f9a3c, rad = 9, seed = 4, path = 0.55, h = 0.2) {
  const im = new THREE.InstancedMesh(new THREE.ConeGeometry(0.014, 1, 3).translate(0, 0.5, 0), mat(0xffffff, { roughness: 0.9, rim: 0 }), n), R = rng(seed), d = new THREE.Object3D(), b = new THREE.Color(color), k = new THREE.Color();
  for (let i = 0; i < n; i++) { let x, z; do { x = (R() - 0.5) * rad * 1.5; z = (R() - 0.5) * rad * 2; } while (Math.abs(x) < path * (0.75 + R() * 0.5)); d.position.set(x, -0.01, z); d.rotation.set((R() - 0.5) * 0.7, R() * 6, (R() - 0.5) * 0.7); d.scale.set(1, h * (0.5 + R()), 1); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, k.copy(b).offsetHSL((R() - 0.5) * 0.04, 0, (R() - 0.5) * 0.14)); }
  im.receiveShadow = true; return im;
}
export function rain(n = 900, seed = 6) {
  const R = rng(seed), b = []; for (let i = 0; i < n; i++) b.push([(R() - 0.5) * 9, R() * 7, (R() - 0.5) * 9, 0.75 + R() * 0.5]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8cdf0, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false })); o.frustumCulled = false;
  o.tick = (t) => { const p = g.attributes.position; b.forEach((q, i) => { const y = (((q[1] - t * 11 * q[3]) % 7) + 7) % 7; p.setXYZ(i * 2, q[0] - y * 0.13, y, q[2]); p.setXYZ(i * 2 + 1, q[0] - (y + 0.42) * 0.13, y + 0.42, q[2]); }); p.needsUpdate = true; }; o.tick(0); return o;
}
export function motes(n = 60, color = 0xffe08a, size = 0.16, box = [5, 3, 5], seed = 8) {
  const R = rng(seed), g = new THREE.Group(), a = []; for (let i = 0; i < n; i++) { const s = glow(color, size * (0.4 + R())); const q = { s, x: (R() - 0.5) * box[0], y: R() * box[1], z: (R() - 0.5) * box[2], p: R() * 6.28, v: 0.3 + R() }; a.push(q); g.add(s); }
  g.tick = (t, up = 0) => a.forEach((q) => { q.s.position.set(q.x + Math.sin(t * q.v + q.p) * 0.25, (q.y + up * t * q.v) % box[1] + Math.cos(t * q.v * 1.3 + q.p) * 0.12, q.z); q.s.material.opacity = 0.35 + 0.6 * Math.abs(Math.sin(t * 1.4 * q.v + q.p)); }); g.tick(0); return g;
}
export function diya(light = true) {
  const g = new THREE.Group(); mesh(lathe([[0.001, 0], [0.05, 0], [0.11, 0.05], [0.12, 0.075], [0.1, 0.065], [0.001, 0.05]]), mat(0xa8522a), 0, 0, 0, g); const f = mesh(sph(0.03, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffd36a }), 0, 0.125, 0, g); f.scale.set(0.8, 2, 0.8); f.castShadow = false; const s = glow(0xff9a30, 0.9, 0.85); s.position.y = 0.14; g.add(s); let l; if (light) { l = new THREE.PointLight(0xff9a40, 3, 7, 1.6); l.position.y = 0.35; g.add(l); }
  g.tick = (t) => { const k = 1 + Math.sin(t * 13) * 0.08 + Math.sin(t * 23.7) * 0.06; f.scale.y = 2 * k; s.scale.setScalar(0.9 * k); if (l) l.intensity = 3 * k; }; return g;
}
/** Teardrop flame hot enough to stay bright in close-ups, with a softer halo. */
export function brightFlame(d, halo = 0.45) { const f = d.children[1]; const tear = (k) => lathe(new THREE.SplineCurve([[0.001, -0.03], [0.02, -0.023], [0.029, -0.006], [0.022, 0.013], [0.009, 0.033], [0.001, 0.05]].map((p) => new THREE.Vector2(p[0] * k, p[1] * k))).getPoints(24).map((p) => [Math.max(0.0005, p.x), p.y]), 28); f.geometry = tear(0.72); f.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4, 1.6) }); const sh = new THREE.Mesh(tear(1.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.75, 0.08), transparent: true, opacity: 0.75, depthWrite: false })); sh.position.y = 0.004; f.add(sh); d.children[2].material.opacity = halo; return d; }
export function lotus(size = 1, color = 0xf28ab2) {
  const g = new THREE.Group(), m = mat(color, { side: THREE.DoubleSide, rim: 0.7, rimColor: 0xffe0f0, emissive: color, emissiveIntensity: 0.12 }); const pg = sph(0.3, 16, 12); pg.scale(0.42, 0.12, 1); pg.translate(0, 0, 0.3);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { const h = new THREE.Group(); h.rotation.y = (i + r * 0.5) / 12 * 6.283; const p = mesh(pg, m, 0, 0, 0.28 - r * 0.06, h); p.rotation.x = -0.12 - r * 0.42; g.add(h); }
  mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.1, 30), mat(0xf6c945), 0, 0.03, 0, g); g.scale.setScalar(size); return g;
}
export function clouds(n = 16, color = 0xffe3c0, y = -0.3, seed = 7, spread = 7) {
  const R = rng(seed), g = new THREE.Group(), m = mat(color, { roughness: 1, rim: 0.5, emissive: color, emissiveIntensity: 0.18 }); for (let i = 0; i < n; i++) { const c = new THREE.Group(), a = (i / n) * 6.283; c.position.set(Math.cos(a) * spread * (0.35 + R() * 0.7), y + R() * 0.25, Math.sin(a) * spread * 0.6 * (0.4 + R() * 0.7) - 1.5); if (c.position.z > -1.6) { c.position.z = -1.8 - R() * 2; } if (Math.abs(c.position.x) < 1.2) c.position.x *= 2.4; for (let k = 0; k < 6; k++) mesh(sph(0.4 + R() * 0.45, 16, 12), m, (R() - 0.5) * 1.7, R() * 0.3, (R() - 0.5) * 0.9, c).castShadow = false; g.add(c); } return g;
}
export function palace() {
  const g = new THREE.Group(), st = mat(0xe3b98a, { roughness: 0.5 }), red = mat(0x9c2a22, { side: THREE.DoubleSide, roughness: 0.8 }), G = gold();
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#c98f63'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#8d4a35'; x.save(); x.translate(128, 128); x.rotate(Math.PI / 4); x.fillRect(-88, -88, 176, 176); x.fillStyle = '#e8c290'; x.fillRect(-62, -62, 124, 124); x.restore();
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(12, 12); tx.colorSpace = THREE.SRGBColorSpace; const fl = mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.35 }), 0, 0, 0, g); fl.rotation.x = -Math.PI / 2;
  mesh(new THREE.BoxGeometry(16, 8, 0.3), mat(0xb8744a, { rim: 0 }), 0, 4, -3.4, g);
  const pc = lathe([[0.36, 0], [0.36, 0.14], [0.27, 0.22], [0.21, 0.5], [0.19, 2.6], [0.24, 2.8], [0.36, 3], [0.4, 3.12], [0.4, 3.3]], 28);
  for (const [px, pz] of [[-2.5, -2.3], [-1.35, -3], [1.35, -3], [2.5, -2.3], [-3.3, -0.6], [3.3, -0.6]]) { mesh(pc, st, px, 0, pz, g); for (const y of [0.24, 2.7]) { const t = mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 28), G, px, y, pz, g); t.rotation.x = Math.PI / 2; } }
  for (const [a, b, z] of [[-1.35, 1.35, -3], [-2.5, -1.35, -2.7], [1.35, 2.5, -2.7]]) { const r = (b - a) / 2, t = mesh(new THREE.TorusGeometry(r, 0.13, 10, 40, Math.PI), st, (a + b) / 2, 3.2, z, g); t.scale.y = 1.0; }
  for (const s of [-1, 1]) { const cg = new THREE.PlaneGeometry(1.1, 3.6, 40, 8), p = cg.attributes.position; for (let i = 0; i < p.count; i++) { p.setZ(i, Math.sin(p.getX(i) * 26) * 0.06); p.setX(i, p.getX(i) * (0.62 + 0.38 * Math.abs(p.getY(i) + 0.3) / 1.8)); } cg.computeVertexNormals(); mesh(cg, red, s * 1.95, 2.0, -2.9, g); }
  const th = new THREE.Group(); th.position.set(0, 0, -1.75); g.add(th); mesh(new THREE.BoxGeometry(2.3, 0.18, 1.7), mat(0x7a2a20), 0, 0.09, 0.1, th); mesh(new THREE.BoxGeometry(1.15, 0.46, 0.8), G, 0, 0.42, 0, th); mesh(new THREE.BoxGeometry(1.02, 0.12, 0.76), red, 0, 0.7, 0.02, th); const bk = mesh(new THREE.CylinderGeometry(0.62, 0.55, 0.12, 40), red, 0, 1.45, -0.36, th); bk.rotation.x = Math.PI / 2; bk.scale.z = 1.35; const bt = mesh(new THREE.TorusGeometry(0.63, 0.07, 10, 44), G, 0, 1.45, -0.34, th); bt.scale.y = 1.35; for (const s of [-1, 1]) { mesh(new THREE.CapsuleGeometry(0.07, 0.55, 6, 14), G, s * 0.58, 0.93, 0.05, th).rotation.x = Math.PI / 2; mesh(sph(0.1), G, s * 0.58, 0.95, 0.4, th); }
  return g;
}
export function conch() { const g = new THREE.Group(), m = mat(0xfff1dc, { rim: 0.6, roughness: 0.35, emissive: 0x443322 }), p = mat(0xf0a890); for (let i = 0; i < 5; i++) { const t = mesh(sph(0.082 - i * 0.015, 20, 14), m, 0, 0.02 + i * 0.036, 0, g); t.scale.set(1, 0.62, 1); } const lo = mesh(new THREE.ConeGeometry(0.07, 0.17, 20), m, 0, -0.06, 0, g); lo.rotation.x = Math.PI; const lip = mesh(sph(0.05, 16, 12), p, 0.028, -0.02, 0.05, g); lip.scale.set(0.45, 1.5, 0.5); lip.rotation.z = -0.25; g.scale.setScalar(1.15); return g; }
export function chakra() { const g = new THREE.Group(), G = gold(); G.emissiveIntensity = 1.6; mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 40), G, 0, 0, 0, g); for (let i = 0; i < 12; i++) { const h = new THREE.Group(); h.rotation.z = i / 12 * 6.283; const s = mesh(new THREE.ConeGeometry(0.024, 0.07, 4), G, 0, 0.175, 0, h); s.scale.z = 0.4; if (i % 2) mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.13, 6), G, 0, 0.065, 0, h); g.add(h); } mesh(sph(0.03), G, 0, 0, 0, g); g.add(glow(0xffc040, 0.75, 0.7)); return g; }
export function gada() { const g = new THREE.Group(), G = gold(); mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.62, 12), G, 0, 0, 0, g); mesh(lathe([[0.001, 0], [0.07, 0.03], [0.12, 0.12], [0.1, 0.21], [0.04, 0.27], [0.001, 0.33]], 24), G, 0, 0.28, 0, g); return g; }
export function veena() { const g = new THREE.Group(), w = mat(0x9a5524, { roughness: 0.35 }), G = gold(); mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.05, 14), w, 0, 0, 0, g); mesh(sph(0.15), w, 0, -0.45, -0.05, g); mesh(sph(0.12), w, 0, 0.4, -0.07, g); mesh(sph(0.045), G, 0, 0.55, 0, g); for (let i = 0; i < 3; i++) mesh(new THREE.CylinderGeometry(0.003, 0.003, 1, 4), G, (i - 1) * 0.014, 0, 0.034, g); return g; }

// ---------- Props and sets added for the Vamana story ----------
/** Large detailed foot, sole at y = 0, ankle near the origin, toes towards +z, shin and dhoti hem going up. s = 1 right foot. */
export function bigFoot(skinColor = 0x4f86cf, clothColor = 0xffc21a, s = 1) {
  const g = new THREE.Group(), sk = mat(skinColor, { roughness: 0.5, rim: 0.7, rimColor: 0xcfe6ff }), G = gold(), nail = mat(new THREE.Color(skinColor).lerp(new THREE.Color(0xffe8f0), 0.65).getHex(), { roughness: 0.2 });
  const st = new THREE.CatmullRomCurve3([[-0.365, 0.01, 0.05], [-0.34, 0.09, 0.15], [-0.25, 0.135, 0.25], [-0.12, 0.14, 0.31], [0, 0.14, 0.3], [0.12, 0.15, 0.245], [0.28, 0.178, 0.17], [0.42, 0.2, 0.125], [0.52, 0.19, 0.095], [0.57, 0.14, 0.07], [0.585, 0.01, 0.04]].map((p) => V(...p))).getPoints(48), n = 28, pos = [], idx = [];
  st.forEach((p) => { for (let j = 0; j <= n; j++) { const a = (j / n) * 6.283, c = Math.cos(a), q = Math.sin(a), x = Math.sign(c) * Math.pow(Math.abs(c), 0.8) * p.y; const arch = q < 0 ? 0.028 * Math.exp(-Math.pow((p.x - 0.08) / 0.14, 2)) : 0; pos.push(x + s * 0.02 * Math.sin(p.x * 3), q > 0 ? 0.045 + q * (p.z - 0.045) : 0.045 + q * 0.045 + arch, p.x); } });
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); sk.side = THREE.DoubleSide; mesh(geo, sk, 0, 0, 0, g);
  [[-0.135, 0.6, 0.066], [-0.04, 0.625, 0.047], [0.04, 0.605, 0.044], [0.11, 0.57, 0.041], [0.17, 0.52, 0.038]].forEach(([x, z, r]) => { const t = mesh(new THREE.CapsuleGeometry(r, 0.1, 8, 16), sk, s * x, r * 0.95, z - 0.02, g); t.rotation.x = Math.PI / 2; const nl = mesh(sph(r * 0.62, 14, 10), nail, s * x, r * 1.6, z + r * 0.75 + 0.01, g); nl.scale.set(1, 0.35, 1); nl.rotation.x = 0.35; });
  const sh = mesh(lathe([[0.135, 0], [0.13, 0.12], [0.125, 0.24], [0.14, 0.42], [0.185, 0.75], [0.21, 1.05], [0.2, 1.5], [0.2, 4]], 36), sk, 0, 0.14, -0.14, g); sh.scale.z = 1.05;
  const an = new THREE.Group(); an.position.set(0, 0.37, -0.13); an.rotation.x = 0.12; g.add(an); for (const [y, r] of [[0, 0.03], [0.055, 0.016]]) { const t = mesh(new THREE.TorusGeometry(0.15, r, 12, 48), G, 0, y, 0, an); t.rotation.x = Math.PI / 2; } for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; mesh(sph(0.021, 10, 8), G, Math.cos(a) * 0.17, -0.04, Math.sin(a) * 0.17, an); }
  const cl = mat(clothColor, { side: THREE.DoubleSide, roughness: 0.7 }), cg = lathe([[0.27, 0], [0.31, 0.5], [0.42, 3.4]], 90), cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) { const a = Math.atan2(cp.getZ(i), cp.getX(i)), k = 1 + Math.sin(a * 14) * 0.06; cp.setX(i, cp.getX(i) * k); cp.setZ(i, cp.getZ(i) * k); } cg.computeVertexNormals(); mesh(cg, cl, 0, 1.3, -0.14, g); const hm = mesh(new THREE.TorusGeometry(0.275, 0.03, 8, 60), G, 0, 1.31, -0.14, g); hm.rotation.x = Math.PI / 2;
  // Auspicious marks on the sole: wheel and lotus
  const mk = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffa030, emissiveIntensity: 0.9, side: THREE.DoubleSide }), w = new THREE.Group(); w.position.set(0, -0.004, 0.38); w.rotation.x = Math.PI / 2; g.add(w); mesh(new THREE.TorusGeometry(0.095, 0.009, 6, 40), mk, 0, 0, 0, w); mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 24), mk, 0, 0, 0, w); for (let i = 0; i < 8; i++) { const h = new THREE.Group(); h.rotation.z = i / 8 * 6.283; mesh(new THREE.BoxGeometry(0.007, 0.065, 0.008), mk, 0, 0.062, 0, h); w.add(h); }
  const lt = new THREE.Group(); lt.position.set(0, -0.002, -0.2); lt.rotation.x = Math.PI / 2; g.add(lt); for (let i = 0; i < 8; i++) { const h = new THREE.Group(); h.rotation.z = i / 8 * 6.283; const p = mesh(sph(0.03, 10, 8), mk, 0, 0.05, 0, h); p.scale.set(0.55, 1.2, 0.2); lt.add(h); } return g;
}
/** Layered flame with sparks; tick(t). */
export function fire(size = 1, light = 9) {
  const g = new THREE.Group(), R = rng(12), a = []; for (let i = 0; i < 26; i++) { const s = glow(0xffa030, 0.5); g.add(s); a.push({ s, p: R(), v: 0.8 + R() * 0.7, x: (R() - 0.5) * 0.36, z: (R() - 0.5) * 0.3, k: i > 21 }); }
  const cone = [0xff7a18, 0xffb32a, 0xffe890].map((c, i) => { const m = mesh(lathe([[0.001, 0], [0.14, 0.06], [0.17, 0.16], [0.12, 0.34], [0.05, 0.52], [0.001, 0.68]], 20), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 0, g); m.scale.setScalar(1.25 - i * 0.34); m.castShadow = false; return m; });
  const l = new THREE.PointLight(0xff9030, light, 9, 1.5); l.position.y = 0.6; if (light) g.add(l); const c0 = new THREE.Color(0xffd860), c1 = new THREE.Color(0xe03808);
  g.tick = (t) => { a.forEach((q) => { const u = (q.p + t * q.v) % 1; q.s.position.set(q.x * (1 - u * 0.7) + Math.sin(t * 6 + q.p * 30) * 0.05 * u, u * (q.k ? 1.7 : 0.85), q.z * (1 - u)); q.s.scale.setScalar(q.k ? 0.09 : 0.5 * (1 - u) + 0.08); q.s.material.color.copy(c0).lerp(c1, u); q.s.material.opacity = 0.75 * (1 - u); }); cone.forEach((m, i) => { const k = 1.25 - i * 0.34; m.scale.set(k * (1 + Math.sin(t * 11 + i) * 0.08), k * (1 + Math.sin(t * 15 + i * 2) * 0.16), k); m.rotation.z = Math.sin(t * 7 + i * 1.7) * 0.1; }); l.intensity = light * (1 + Math.sin(t * 17) * 0.1 + Math.sin(t * 29) * 0.08); }; g.scale.setScalar(size); g.tick(0); return g;
}
/** Hanging marigold string between two points. */
export function marigolds(a, b, sag = 0.3, n = 26, colors = [0xff8a10, 0xffc21a]) {
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.052, 1), mat(0xffffff, { roughness: 0.9, rim: 0.3 }), n), d = new THREE.Object3D(), c = new THREE.Color(); for (let i = 0; i < n; i++) { const u = i / (n - 1); d.position.copy(a).lerp(b, u); d.position.y -= sag * 4 * u * (1 - u); d.rotation.set(i, i * 2, 0); d.scale.setScalar(0.9 + (i % 3) * 0.12); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, c.set(colors[Math.floor(i / 3) % colors.length])); } im.castShadow = true; return im;
}
/** Yajna pavilion with striped canopy, garlands, stepped brick altar and fire; tick(t). */
export function mandap(w = 2.1, d = 1.6, h = 2.7) {
  const g = new THREE.Group(), post = mat(0xd9a04a, { roughness: 0.6 }), red = mat(0xc0341c), G = gold(), P = [[-w, d], [w, d], [w, -d], [-w, -d]];
  for (const [x, z] of P) { mesh(new THREE.CylinderGeometry(0.075, 0.095, h, 16), post, x, h / 2, z, g); for (let i = 0; i < 5; i++) { const t = mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 20), i % 2 ? G : red, x, 0.3 + i * h * 0.2, z, g); t.rotation.x = Math.PI / 2; } mesh(sph(0.13), mat(0xb8672c), x, 0.12, z + 0.2, g); }
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 8; const x = cv.getContext('2d'); for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#fff0d0' : '#f07a18'; x.fillRect(i * 32, 0, 32, 8); } const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; const cm = new THREE.MeshStandardMaterial({ map: tx, side: THREE.DoubleSide, roughness: 0.85, emissive: 0x502408, emissiveIntensity: 0.5 });
  const o = 0.22, top = [0, h + 1.0, 0]; P.forEach((p, i) => { const q = P[(i + 1) % 4], a = [p[0] + Math.sign(p[0]) * o, h, p[1] + Math.sign(p[1]) * o], b = [q[0] + Math.sign(q[0]) * o, h, q[1] + Math.sign(q[1]) * o], ge = new THREE.BufferGeometry(), v = [], uv = [], ix = [], N = 32, M = 6; for (let r = 0; r <= M; r++) for (let c = 0; c <= N; c++) { const u = c / N, k = r / M, e = [0, 1, 2].map((j) => lerp(lerp(a[j], b[j], u), top[j], k)); e[1] -= Math.sin(k * Math.PI) * 0.16; v.push(...e); uv.push(u, 0.5); } for (let r = 0; r < M; r++) for (let c = 0; c < N; c++) { const s = r * (N + 1) + c; ix.push(s, s + 1, s + N + 1, s + 1, s + N + 2, s + N + 1); }
    for (let c = 0; c < N; c++) { const s = v.length / 3; for (const e of [0, 0.5, 1]) { const u = (c + e) / N; v.push(lerp(a[0], b[0], u), h + 0.01, lerp(a[2], b[2], u), lerp(a[0], b[0], u), h - (e === 0.5 ? 0.24 : 0.12), lerp(a[2], b[2], u)); uv.push((c + 0.5) / N, 0.5, (c + 0.5) / N, 0.5); } ix.push(s, s + 1, s + 2, s + 2, s + 1, s + 3, s + 2, s + 3, s + 4, s + 4, s + 3, s + 5); }
    ge.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); ge.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ge.setIndex(ix); ge.computeVertexNormals(); mesh(ge, cm, 0, 0, 0, g); g.add(marigolds(V(p[0], h - 0.12, p[1]), V((p[0] + q[0]) / 2, h - 0.12, (p[1] + q[1]) / 2), 0.32, 20), marigolds(V((p[0] + q[0]) / 2, h - 0.12, (p[1] + q[1]) / 2), V(q[0], h - 0.12, q[1]), 0.32, 20)); });
  mesh(lathe([[0.001, 0], [0.12, 0.02], [0.14, 0.1], [0.06, 0.2], [0.09, 0.28], [0.03, 0.38], [0.001, 0.55]], 24), G, 0, h + 0.92, 0, g);
  const br = [0xa8482a, 0xc8643a, 0xe0a060]; br.forEach((c, i) => mesh(new THREE.BoxGeometry(1.5 - i * 0.3, 0.14, 1.3 - i * 0.26), mat(c, { roughness: 0.9 }), 0, 0.07 + i * 0.14, 0, g)); mesh(new THREE.BoxGeometry(0.66, 0.02, 0.54), mat(0x1c0c06, { rim: 0 }), 0, 0.425, 0, g); for (let i = 0; i < 5; i++) { const l = mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.6, 10), mat(0x4a2814), 0, 0.47 + (i % 2) * 0.05, (i - 2) * 0.09, g); l.rotation.set(0, i * 0.7, Math.PI / 2 - 0.12); }
  const f = fire(1.25); f.position.y = 0.46; g.add(f); g.tick = (t) => f.tick(t); return g;
}
export function umbrella() {
  const g = new THREE.Group(), st = mat(0xb07a38), c = mat(0xf2dca0, { side: THREE.DoubleSide, roughness: 0.85, emissive: 0x60481c, emissiveIntensity: 0.45 }); mesh(new THREE.CylinderGeometry(0.014, 0.016, 1.15, 12), st, 0, 0.42, 0, g); const cg = lathe([[0.001, 0.2], [0.14, 0.175], [0.3, 0.1], [0.42, 0], [0.45, -0.045]], 96), p = cg.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, p.getY(i) + Math.abs(Math.sin(a * 8)) * 0.045 * r / 0.45); } cg.computeVertexNormals(); mesh(cg, c, 0, 0.82, 0, g);
  const rg = mesh(new THREE.TorusGeometry(0.27, 0.012, 6, 48), mat(0xc0341c), 0, 0.945, 0, g); rg.rotation.x = Math.PI / 2; mesh(sph(0.03), st, 0, 1.03, 0, g); for (let i = 0; i < 8; i++) { const h = new THREE.Group(); h.position.y = 0.82; h.rotation.y = i / 8 * 6.283; const r = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.44, 6), st, 0.2, 0.05, 0, h); r.rotation.z = Math.PI / 2 - 0.42; g.add(h); } return g;
}
/** Copper water pot with spout towards +x. */
export function waterPot() {
  const g = new THREE.Group(), m = mat(0xc8682c, { metalness: 0.6, roughness: 0.28, emissive: 0x401804, rim: 0.6 }); mesh(lathe([[0.001, 0], [0.07, 0.005], [0.13, 0.07], [0.14, 0.13], [0.1, 0.2], [0.055, 0.225], [0.05, 0.26], [0.08, 0.29], [0.075, 0.29], [0.04, 0.25]], 36), m, 0, 0, 0, g); mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.11, 0.12, 0), V(0.2, 0.15, 0), V(0.23, 0.24, 0), V(0.29, 0.27, 0)]), 20, 0.018, 10), m, 0, 0, 0, g); const h = mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 30, Math.PI), m, 0, 0.27, 0, g); h.scale.y = 1.2; return g;
}
/** Painted globe with oceans, land and a cloud layer. */
export function globe(r = 1, seed = 5) {
  const W = 1024, Hh = 512, mk = (f) => { const c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d'), d = x.createImageData(W, Hh); for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) { const a = i / W * 6.283, b = (j / Hh - 0.5) * Math.PI, X = Math.cos(b) * Math.cos(a), Y = Math.sin(b), Z = Math.cos(b) * Math.sin(a); d.data.set(f(X, Y, Z), (j * W + i) * 4); } x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const h = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed) * 43758.5453; return v - Math.floor(v); }, ns = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = ease(x - i), v = ease(y - j), w = ease(z - k); const q = (a, b) => lerp(h(i, j + a, k + b), h(i + 1, j + a, k + b), u); return lerp(lerp(q(0, 0), q(1, 0), v), lerp(q(0, 1), q(1, 1), v), w); }, fb = (x, y, z, s) => { let v = 0, a = 0.5; for (let o = 0; o < 5; o++) { v += a * ns(x * s + 9, y * s + 9, z * s + 9); s *= 2.1; a *= 0.5; } return v; };
  const g = new THREE.Group(), land = mk((x, y, z) => { const e = fb(x, y, z, 1.9), n = fb(x, y, z, 7); if (e < 0.5) { const k = clamp((0.5 - e) * 7); return [lerp(60, 10, k), lerp(170, 62, k), lerp(200, 140, k), 255]; } const k = clamp((e - 0.5) * 6 + (n - 0.5) * 0.9); return [lerp(70, 205, k), lerp(150, 160, k), lerp(62, 92, k), 255]; });
  g.userData.ball = mesh(sph(r, 96, 64), new THREE.MeshStandardMaterial({ map: land, roughness: 0.65, emissive: 0x0a2038, emissiveIntensity: 0.6 }), 0, 0, 0, g); const cl = mk((x, y, z) => { const k = clamp((fb(x, y * 1.7, z, 3.1) - 0.52) * 6); return [255, 255, 255, k * 225]; }); const cm = mesh(sph(r * 1.012, 96, 64), new THREE.MeshStandardMaterial({ map: cl, transparent: true, roughness: 1, depthWrite: false }), 0, 0, 0, g); cm.castShadow = false; g.userData.clouds = cm;
  const at = new THREE.Mesh(sph(r * 1.07, 64, 48), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 n;varying vec3 v;void main(){n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);v=normalize(p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec3 n;varying vec3 v;void main(){float k=pow(clamp(dot(n,v)*2.2,0.,1.),1.6);gl_FragColor=vec4(vec3(.35,.7,1.)*k*.9,k);}' })); g.add(at); return g;
}
/** Soft coloured band of far glows, like the Milky Way. */
export function nebula(colors = [0x6a3ad0, 0x1c8ab0, 0xd05a90], seed = 11, n = 26, dist = 70) {
  const g = new THREE.Group(), R = rng(seed); for (let i = 0; i < n; i++) { const u = i / n - 0.5, s = glow(colors[i % colors.length], 18 + R() * 24, 0.16 + R() * 0.16); s.position.set(u * 70 + (R() - 0.5) * 10, 22 + u * 62 + (R() - 0.5) * 16, -dist); g.add(s); } return g;
}
/** Flowing water sheet; tick(t). */
export function river(color = 0x2f9aa8, w = 60, d = 26) {
  const ge = new THREE.PlaneGeometry(w, d, 110, 60); ge.rotateX(-Math.PI / 2); const m = mesh(ge, mat(color, { roughness: 0.18, metalness: 0.15, rim: 0.5, rimColor: 0xffe6c0, emissive: color, emissiveIntensity: 0.12 })), p = ge.attributes.position; m.castShadow = false; m.tick = (t) => { for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, Math.sin(x * 1.7 + t * 1.6 + z * 0.6) * 0.05 + Math.sin(z * 2.6 - t * 1.9 + x * 0.4) * 0.05 + Math.sin(x * 4.1 - z * 2.2 + t * 2.4) * 0.02); } p.needsUpdate = true; ge.computeVertexNormals(); }; m.tick(0); return m;
}
/** Cluster of glowing crystals. */
export function crystals(color = 0x30d8c8, n = 7, size = 1, seed = 4) {
  const g = new THREE.Group(), R = rng(seed), m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.1, metalness: 0.1, flatShading: true }); for (let i = 0; i < n; i++) { const h = (0.4 + R() * 0.8) * size, r = (0.09 + R() * 0.08) * size, a = R() * 6.283, q = i ? (0.12 + R() * 0.22) * size : 0, c = mesh(new THREE.CylinderGeometry(r, r * 0.8, h, 6), m, Math.cos(a) * q, h / 2, Math.sin(a) * q, g); mesh(new THREE.ConeGeometry(r, r * 2, 6), m, 0, h / 2 + r, 0, c); c.rotation.set(Math.sin(a) * 0.35 * (i ? 1 : 0), 0, -Math.cos(a) * 0.35 * (i ? 1 : 0)); } const s = glow(color, 2.6 * size, 0.4); s.position.y = 0.5 * size; g.add(s); return g;
}

// ---------- River ghat, boat and storm pieces added for the Amma story ----------
/** Open water with real wave height: h(x, z, t) lets boats ride it; tick(t). */
export function waves(color = 0x123a68, amp = 0.05, o = {}) {
  const { w = 60, d = 60, rough = 0.2, rim = 0xa8c8ff, chop = 1 } = o, ge = new THREE.PlaneGeometry(w, d, 130, 130); ge.rotateX(-Math.PI / 2); const m = mesh(ge, mat(color, { roughness: rough, metalness: 0.2, rim: 0.55, rimColor: rim, emissive: color, emissiveIntensity: 0.14 })), p = ge.attributes.position; m.castShadow = false;
  m.h = (x, z, t) => amp * (Math.sin(x * 0.8 + t * 1.3 + z * 0.45) * 0.9 + Math.sin(z * 1.2 - t * 1.6 + x * 0.35) * 0.7 + Math.sin(x * 2.3 - z * 1.7 + t * 2.3) * 0.3 * chop + Math.sin(x * 3.9 + z * 3.1 - t * 3) * 0.12 * chop);
  m.tick = (t) => { for (let i = 0; i < p.count; i++) p.setY(i, m.h(p.getX(i) + m.position.x, p.getZ(i) + m.position.z, t)); p.needsUpdate = true; ge.computeVertexNormals(); }; m.tick(0); return m;
}
/** Wooden river boat, bow towards +z, floor at y = 0.1; float(waves, t) makes it ride the water. */
export function boat(len = 3, wd = 0.52, paint = [0x1f8a8a, 0xf2b02e]) {
  const g = new THREE.Group(), N = 48, M = 20, pos = [], col = [], idx = [], c = new THREE.Color(), wood = new THREE.Color(0x7a4826), hw = (u) => wd * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)), 0.7) + 0.015, sh = (u) => 0.34 + 0.34 * Math.pow(Math.abs(u), 2.8), ke = (u) => -0.12 + 0.36 * Math.pow(Math.abs(u), 3.2), R = rng(4);
  for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1; for (let j = 0; j <= M; j++) { const v = j / M * 2 - 1, k = Math.abs(v), y = lerp(ke(u), sh(u), Math.pow(k, 2.1)); pos.push(Math.sign(v) * hw(u) * Math.pow(k, 0.62), y, u * len / 2); if (k > 0.86) c.set(paint[0]); else if (k > 0.76) c.set(paint[1]); else c.copy(wood).offsetHSL(0, 0, (j % 2 ? 0.02 : -0.02) + (R() - 0.5) * 0.02); col.push(c.r, c.g, c.b); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); ge.setIndex(idx); ge.computeVertexNormals(); mesh(ge, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 }), 0, 0, 0, g);
  const rim = mat(0x5a3218), wm = mat(0x8a5630, { roughness: 0.85 }); for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 30; i++) { const u = i / 15 - 1; pts.push(V(s * hw(u), sh(u), u * len / 2)); } mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.026, 8), rim, 0, 0, 0, g); }
  const fs = new THREE.Shape(); for (let i = 0; i <= 24; i++) { const u = (i / 12 - 1) * 0.66; fs[i ? 'lineTo' : 'moveTo'](hw(u) * 0.64, -u * len / 2); } for (let i = 24; i >= 0; i--) { const u = (i / 12 - 1) * 0.66; fs.lineTo(-hw(u) * 0.64, -u * len / 2); } const fl = mesh(new THREE.ShapeGeometry(fs), mat(0x6a4024, { side: THREE.DoubleSide, roughness: 0.9 }), 0, 0.1, 0, g); fl.rotation.x = -Math.PI / 2;
  for (const e of [-1, 1]) { const m = mesh(new THREE.CapsuleGeometry(0.036, 1, 6, 12), rim, 0, 0, 0, g); m.scale.set(1, 1, 1); const a = V(0, ke(1) - 0.03, e * len * 0.497), c2 = V(0, sh(1) + 0.05, e * len * 0.505); m.geometry = new THREE.CapsuleGeometry(0.036, a.distanceTo(c2), 6, 12); m.position.copy(a).lerp(c2, 0.5); }
  for (const u of [-0.62, 0.05, 0.62]) mesh(new THREE.BoxGeometry(hw(u) * 1.45, 0.035, 0.2), wm, 0, 0.27, u * len / 2, g);
  g.float = (w, t, k = 1) => { const { x, z } = g.position, e = 0.6; g.position.y = w.h(x, z, t) * k; const q = g.rotation.y, fx = Math.sin(q), fz = Math.cos(q); g.rotation.order = 'YXZ'; g.rotation.x = -Math.atan((w.h(x + fx * e, z + fz * e, t) - w.h(x - fx * e, z - fz * e, t)) / (2 * e)) * k; g.rotation.z = Math.atan((w.h(x + fz * e, z - fx * e, t) - w.h(x - fz * e, z + fx * e, t)) / (2 * e)) * k; }; return g;
}
/** Long oar; set(a, b) lays it through two points given in its parent's space, blade past b. */
export function oar(len = 1.9) {
  const g = new THREE.Group(), m = mat(0xa06a38); mesh(new THREE.CylinderGeometry(0.018, 0.022, len, 10), m, 0, len / 2, 0, g); const b = mesh(sph(0.1, 16, 12), m, 0, len, 0, g); b.scale.set(0.9, 2.4, 0.16); g.set = (a, c, back = 0.25) => { const d = c.clone().sub(a).normalize(); g.position.copy(a).addScaledVector(d, -back); g.quaternion.setFromUnitVectors(UP, d); }; return g;
}
/** Stone river steps going up towards -z: landing top y = 0.36 (z -0.85..0.75), terrace y = 1.96 behind z = -3.73, water at z > 1.5. */
export function ghat({ stone = 0xb08a72, warm = 0xffb050, win = 1 } = {}) {
  const g = new THREE.Group(), R = rng(21), rows = [[-0.09, 1.35, 0.4], [0.19, 0.95, 0.4], [0.36, 0.35, 0.8], [0.36, -0.45, 0.8]]; for (let i = 1; i <= 8; i++) rows.push([0.36 + 0.2 * i, -0.85 - 0.36 * (i - 0.5), 0.36]); for (let i = 0; i < 5; i++) rows.push([1.96, -3.73 - 0.5 - i, 1]);
  const bl = []; for (const [y, z, d] of rows) { let x = -9 + R() * 0.5; while (x < 9) { const w = 0.6 + R() * 0.7; bl.push([x + w / 2, y, z, w, d]); x += w; } }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { roughness: 0.92, rim: 0.12 }), bl.length), o = new THREE.Object3D(), c = new THREE.Color(), b = new THREE.Color(stone); bl.forEach(([x, y, z, w, d], i) => { o.position.set(x, y - 0.3 + (R() - 0.5) * 0.008, z); o.scale.set(w - 0.014, 0.6, d - 0.01); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.copy(b).offsetHSL((R() - 0.5) * 0.025, 0, (R() - 0.5) * 0.07)); }); im.castShadow = im.receiveShadow = true; g.add(im);
  const st = mat(new THREE.Color(stone).multiplyScalar(0.92).getHex(), { roughness: 0.9 }), G = gold();
  for (const s of [-1, 1]) { mesh(new THREE.CylinderGeometry(0.95, 1.05, 1.6, 28), st, s * 3.1, -0.1, 0.75, g); const r = mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 40), st, s * 3.1, 0.7, 0.75, g); r.rotation.x = Math.PI / 2; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.5, 12), st, s * 3.1 + Math.cos(a) * 0.72, 1.45, 0.75 + Math.sin(a) * 0.72, g); } mesh(lathe([[1.0, 0], [1.02, 0.08], [0.86, 0.12], [0.84, 0.35], [0.66, 0.68], [0.35, 0.9], [0.08, 1.0], [0.05, 1.1], [0.001, 1.2]], 32), st, s * 3.1, 2.2, 0.75, g); mesh(sph(0.07), G, s * 3.1, 3.4, 0.75, g); }
  // Lamp tower beside the steps
  const tw = new THREE.Group(); tw.position.set(1.55, 0.36, -0.5); g.add(tw); mesh(lathe([[0.001, 0], [0.3, 0], [0.3, 0.14], [0.2, 0.2], [0.15, 0.5], [0.09, 2.5], [0.13, 2.56], [0.07, 2.66], [0.001, 2.8]], 24), st, 0, 0, 0, tw); g.userData.shelves = []; for (let i = 0; i < 5; i++) { const y = 0.62 + i * 0.4, r = 0.3 - i * 0.035; mesh(new THREE.CylinderGeometry(r, r * 0.8, 0.04, 20), st, 0, y, 0, tw); for (let j = 0; j < 6; j++) { const a = j / 6 * 6.283 + i * 0.5; g.userData.shelves.push([1.55 + Math.cos(a) * r * 0.82, 0.36 + y + 0.02, -0.5 + Math.sin(a) * r * 0.82, 0.55]); } }
  // Small temple, hut with a lit door, and a tree on the terrace
  const tp = new THREE.Group(); tp.position.set(1.9, 1.96, -6.2); g.add(tp); const wh = mat(0xe8d2b8, { roughness: 0.8 }); mesh(new THREE.BoxGeometry(1.9, 1.5, 1.6), wh, 0, 0.75, 0, tp); mesh(new THREE.BoxGeometry(2.15, 0.12, 1.85), mat(0xc0502c), 0, 1.54, 0, tp); const sk = lathe([[0.82, 0], [0.86, 0.3], [0.76, 0.95], [0.52, 1.6], [0.26, 2.05], [0.3, 2.12], [0.2, 2.24], [0.001, 2.3]], 12); mesh(sk, wh, 0, 1.6, 0, tp); mesh(sph(0.11), G, 0, 4.0, 0, tp); mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 6), G, 0, 4.4, 0, tp); const fs = new THREE.Shape(); fs.moveTo(0, 0); fs.lineTo(0.62, -0.14); fs.lineTo(0, -0.34); const fg = mesh(new THREE.ShapeGeometry(fs), mat(0xf06a18, { side: THREE.DoubleSide, emissive: 0x702000 }), 0, 4.8, 0, tp); const dm = new THREE.MeshBasicMaterial({ color: new THREE.Color(warm).multiplyScalar(win) }); mesh(new THREE.PlaneGeometry(0.6, 1.0), dm, 0, 0.52, 0.81, tp).castShadow = false;
  const ht = new THREE.Group(); ht.position.set(-1.9, 1.96, -5.6); g.add(ht); mesh(new THREE.CylinderGeometry(0.95, 1.0, 1.25, 28), mat(0xa8683e, { roughness: 1 }), 0, 0.62, 0, ht); mesh(lathe([[1.45, -0.12], [1.4, 0], [0.75, 0.62], [0.12, 1.12], [0.001, 1.16]], 40), mat(0xc09848, { roughness: 1, side: THREE.DoubleSide }), 0, 1.22, 0, ht); mesh(new THREE.PlaneGeometry(0.42, 0.82), dm, 0.1, 0.44, 1.01, ht).castShadow = false;
  const tr = tree(6, 5.2, 0x3c7a3c, 1500); tr.position.set(-4.4, 1.9, -7.2); g.add(tr); const t2 = tree(3, 4.6, 0x468a3a, 1200); t2.position.set(4.6, 1.9, -6.8); g.add(t2);
  g.tick = (t) => { fg.rotation.y = Math.sin(t * 2.2) * 0.35 + 0.2; fg.scale.x = 1 + Math.sin(t * 5) * 0.06; }; return g;
}
/** Many small clay lamps at [x, y, z, size]; on water they add light streaks. on(k) lights the first share k; tick(t). */
export function lamps(P, { streak = false, glowSize = 0.75, sway } = {}) {
  const g = new THREE.Group(), n = P.length, o = new THREE.Object3D(), cl = new THREE.InstancedMesh(lathe([[0.001, 0], [0.05, 0], [0.11, 0.05], [0.12, 0.075], [0.1, 0.065], [0.001, 0.05]], 14), mat(0xb85a2c, { emissive: 0x5a2008, emissiveIntensity: 0.8 }), n), fl = new THREE.InstancedMesh(sph(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.8, 0.8) }), n), map = glow(0xffffff, 1).material.map;
  const ha = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, color: 0xff9630, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), n); const sr = streak ? new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, color: 0xff8a28, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), n) : null;
  for (const m of [cl, fl, ha, sr]) if (m) { m.frustumCulled = false; g.add(m); } let share = 1; g.on = (k) => { share = k; };
  g.tick = (t, cam) => { P.forEach(([x, y, z, s = 1], i) => { const lit = clamp(share * n - i, 0, 1), f = lit * (1 + Math.sin(t * 9 + i * 2.1) * 0.08 + Math.sin(t * 17 + i) * 0.05), q = sway ? sway(x, z, t, i) : [x, y, z]; o.rotation.set(0, 0, 0); o.position.set(...q); o.scale.setScalar(s); o.updateMatrix(); cl.setMatrixAt(i, o.matrix); o.position.y += 0.125 * s; o.scale.set(s * 0.8 * f + 1e-4, s * 2 * f + 1e-4, s * 0.8 * f + 1e-4); o.updateMatrix(); fl.setMatrixAt(i, o.matrix); o.scale.setScalar(glowSize * s * f + 1e-4); if (cam) o.lookAt(cam); o.updateMatrix(); ha.setMatrixAt(i, o.matrix); if (sr) { o.rotation.set(0, 0, 0); if (cam) o.rotation.y = Math.atan2(cam.x - q[0], cam.z - q[2]); o.position.set(q[0], q[1] + 0.03, q[2]); o.translateZ(0.45 * s); o.scale.set(0.34 * s * f + 1e-4, 1, 1.7 * s * f + 1e-4); o.updateMatrix(); sr.setMatrixAt(i, o.matrix); } }); for (const m of [cl, fl, ha, sr]) if (m) m.instanceMatrix.needsUpdate = true; }; g.tick(0); return g;
}
/** Full moon with halo and a shimmering path on the water below it (viewer near the origin). */
export function moon(x, y, z, r = 5) {
  const g = new THREE.Group(), cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), R = rng(8); c.fillStyle = '#fff6dc'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 26; i++) { const a = 10 + R() * 36, px = R() * 256, py = R() * 256, q = c.createRadialGradient(px, py, 0, px, py, a); q.addColorStop(0, 'rgba(170,160,150,.5)'); q.addColorStop(1, 'rgba(170,160,150,0)'); c.fillStyle = q; c.fillRect(0, 0, 256, 256); } const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const d = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ map: tx, fog: false })); d.position.set(x, y, z); d.lookAt(0, 1.5, 0); g.add(d); const h = glow(0x9ab8ff, r * 7, 0.55); h.position.set(x * 1.02, y * 1.02, z * 1.02); g.add(h); return g;
}
/** Forked lightning bolt drawn with thin tubes. */
export function bolt(x, z, top = 22, seed = 3) {
  const g = new THREE.Group(), R = rng(seed), m = new THREE.MeshBasicMaterial({ color: 0xeaf4ff, fog: false, transparent: true }), run = (px, py, end, w) => { const pts = [V(px, py, z)]; while (py > end) { py -= 0.9 + R() * 1.3; px += (R() - 0.5) * 2.4; pts.push(V(px, py, z)); if (w > 0.07 && R() < 0.3) run(px, py, py - 5, w * 0.5); } for (let i = 1; i < pts.length; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(w, w, 1, 5), m); place(s, pts[i - 1], pts[i]); g.add(s); } }; run(x, top, 0, 0.1); const s = glow(0xa8c8ff, 34, 0.7); s.position.set(x, top * 0.6, z - 1); g.add(s); g.userData.m = [m, s.material]; g.set = (k) => { g.visible = k > 0.04; m.opacity = clamp(k * 1.6); s.material.opacity = k * 0.8; }; g.set(0); return g;
}
/** Cloth sheet shaped every frame by f(u, v, t) -> [x, y, z]. */
export function sheet(color, f, nu = 22, nv = 12) {
  const ge = new THREE.PlaneGeometry(1, 1, nu, nv), p = ge.attributes.position, m = mesh(ge, mat(color, { side: THREE.DoubleSide, roughness: 0.75 })); m.frustumCulled = false; m.tick = (t) => { for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.setXYZ(j * (nu + 1) + i, ...f(i / nu, j / nv, t)); p.needsUpdate = true; ge.computeVertexNormals(); }; m.tick(0); return m;
}

// ---------- Falling river, Himalaya, Shiva and chariot pieces added for the Ganga story ----------
/** Smooth tube through points with a radius function r(s), s = 0..1 along the path. Carries aS / aA for flow shaders. */
export function taperGeo(P, r, nu = 40, nv = 14) {
  const c = new THREE.CatmullRomCurve3(P.map((p) => (p.isVector3 ? p : V(...p)))), f = c.computeFrenetFrames(nu, false), pos = [], S = [], A = [], ix = [], uv = [], p = V(0, 0, 0);
  for (let i = 0; i <= nu; i++) { const u = i / nu; c.getPointAt(u, p); const q = Math.max(0.0004, typeof r === 'function' ? r(u) : r); for (let j = 0; j <= nv; j++) { const a = j / nv * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), n = f.normals[i], b = f.binormals[i]; pos.push(p.x + (n.x * x + b.x * y) * q, p.y + (n.y * x + b.y * y) * q, p.z + (n.z * x + b.z * y) * q); S.push(u); A.push(x, y); uv.push(j / nv, u); } }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export const taper = (P, r, m, parent, nu, nv) => mesh(taperGeo(P, r, nu, nv), m, 0, 0, 0, parent);
const NOISE = 'float h3(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}float fb(vec3 p){return n3(p)*.5+n3(p*2.1+3.1)*.27+n3(p*4.3+7.7)*.15+n3(p*8.7+1.3)*.08;}';
function flowMat({ deep = 0x2f86c8, light = 0xf2fbff, len = 10, speed = 3, streak = 3, opacity = 0.9, flat = 0, wob = 0, fadeTop = 0.0, fadeEnd = 0.0 } = {}) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: flat ? THREE.DoubleSide : THREE.FrontSide, uniforms: { t: { value: 0 }, head: { value: 1.2 }, D: { value: new THREE.Color(deep) }, L: { value: new THREE.Color(light) }, k: { value: new THREE.Vector4(len, speed, streak, opacity) }, q: { value: new THREE.Vector4(flat, wob, fadeTop, fadeEnd) } },
    vertexShader: 'attribute float aS;attribute vec2 aA;uniform float t;uniform vec4 k,q;varying float s;varying vec2 a;varying vec3 n,v;void main(){s=aS;a=aA;vec3 p=position;p+=normal*q.y*(sin(aS*k.x*2.1-t*k.y*2.1+aA.x*3.)+sin(aS*k.x*4.3-t*k.y*4.3+aA.y*4.)*.5);vec4 m=modelViewMatrix*vec4(p,1.);n=normalize(normalMatrix*normal);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}',
    fragmentShader: `${NOISE}uniform float t,head;uniform vec3 D,L;uniform vec4 k,q;varying float s;varying vec2 a;varying vec3 n,v;void main(){float y=s*k.x-t*k.y;float f=fb(vec3(a*k.z,y*.55));float g=fb(vec3(a*k.z*2.6+5.,y*.9));float foam=smoothstep(.36,.68,f*.55+g*.5);float al=k.w*mix(.72,1.,foam);if(q.x>.5){float e=1.-abs(a.x);al*=smoothstep(0.,.16,e+(g-.5)*.12);foam=max(foam,1.-smoothstep(.05,.3,e+(f-.5)*.25));}else{float w=abs(dot(normalize(n),normalize(v)));al*=smoothstep(.0,.55,w);foam=max(foam*.95,.0);}float d=head-s-(f-.5)*.5/k.x*4.;al*=smoothstep(0.,.35/k.x,d);foam=max(foam,exp(-max(d,0.)*k.x*.8));if(q.z>0.)al*=smoothstep(0.,q.z,s);if(q.w>0.)al*=smoothstep(0.,q.w,1.-s);vec3 c=mix(D,L,foam);gl_FragColor=vec4(c,al);\n#include <colorspace_fragment>\n}` });
}
/** River in the air: nested flowing tubes along points. tick(t, head) reveals the first share of the path. */
export function torrent(P, r, o = {}) {
  const g = new THREE.Group(), R = typeof r === 'function' ? r : () => r, ms = (o.layers || [1, 0.72, 0.42]).map((k, i) => { const m = new THREE.Mesh(taperGeo(P, (s) => R(s) * k, o.nu || 70, 36), flowMat({ ...o, speed: (o.speed || 3) * (1 + i * 0.25), streak: (o.streak || 3) * (1 - i * 0.18), opacity: (o.opacity ?? 0.9) * [0.62, 0.8, 0.95][i] })); m.renderOrder = 3 - i; m.frustumCulled = false; g.add(m); return m; });
  g.tick = (t, head = 1.3) => ms.forEach((m) => { m.material.uniforms.t.value = t; m.material.uniforms.head.value = head; }); g.tick(0); return g;
}
/** River on the ground: flat strip through points, width w(s). tick(t, head). */
export function stream(P, w, o = {}) {
  const nu = o.nu || 90, nv = 14, c = new THREE.CatmullRomCurve3(P.map((p) => V(...p))), pos = [], S = [], A = [], ix = [], wf = typeof w === 'function' ? w : () => w;
  for (let i = 0; i <= nu; i++) { const u = i / nu, p = c.getPointAt(u), d = c.getTangentAt(u), x = V(d.z, 0, -d.x).normalize(); for (let j = 0; j <= nv; j++) { const k = j / nv * 2 - 1, q = wf(u) * k; pos.push(p.x + x.x * q, p.y + (1 - k * k) * (o.dome ?? 0.05), p.z + x.z * q); S.push(u); A.push(k, wf(u) * 0.4); } }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(ix); g.computeVertexNormals();
  const m = new THREE.Mesh(g, flowMat({ flat: 1, len: c.getLength() * 0.9, speed: 2.5, streak: 2.4, opacity: 0.96, deep: 0x1f7fae, ...o })); m.frustumCulled = false; m.renderOrder = 1; m.tick = (t, head = 1.3) => { m.material.uniforms.t.value = t; m.material.uniforms.head.value = head; }; m.point = (u) => c.getPointAt(clamp(u)); m.tick(0); return m;
}
/** Water spray thrown up from the origin. tick(t, amount). */
export function spray(n = 500, reach = 1, size = 0.12, o = {}) {
  const R = rng(o.seed || 31), g = new THREE.BufferGeometry(), d = [], q = []; for (let i = 0; i < n; i++) { const a = R() * 6.283, e = (o.flat ? 0.15 : 0.35) + R() * (o.flat ? 0.5 : 1.1), v = 0.4 + R() * 0.9; d.push(Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v * (o.depth ?? 1)); q.push(R(), 0.7 + R() * 0.8, 0.4 + R()); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(d, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 3)); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: o.add === false ? THREE.NormalBlending : THREE.AdditiveBlending, uniforms: { t: { value: 0 }, k: { value: new THREE.Vector4(reach, size, 1, o.fall ?? 1.5) }, C: { value: new THREE.Color(o.color || 0xd8f0ff) }, map: { value: glow(0xffffff, 1).material.map } },
    vertexShader: 'attribute vec3 q;uniform float t;uniform vec4 k;varying float a;void main(){float u=fract(q.x+t*q.y*.9);vec3 p=position*k.x*u*1.6;p.y-=k.w*k.x*u*u;vec4 m=modelViewMatrix*vec4(p,1.);a=(1.-u)*smoothstep(0.,.08,u)*step(q.x,k.z+.001)*min(1.,k.z*2.);gl_PointSize=k.y*q.z*(.6+u)*1900./max(.1,-m.z);gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform sampler2D map;uniform vec3 C;varying float a;void main(){gl_FragColor=vec4(C,texture2D(map,gl_PointCoord).a*a);\n#include <colorspace_fragment>\n}' });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; p.tick = (t, k = 1) => { m.uniforms.t.value = t; m.uniforms.k.value.z = k; p.visible = k > 0.01; }; return p;
}
/** Soft light beams from the origin that fade out along their length. */
export function beams(color, n = 22, len = 8, op = 0.2, seed = 2) {
  const R = rng(seed), p = [], c = [], b = new THREE.Color(color); for (let i = 0; i < n; i++) { const a = (i + R() * 0.7) / n * 6.283, w = 0.05 + R() * 0.09, l = len * (0.6 + R() * 0.4), k = op * (0.5 + R() * 0.7), e = (q, d, v) => { p.push(Math.cos(q) * d, Math.sin(q) * d, 0); c.push(b.r, b.g, b.b, v); }; for (const s of [-1, 1]) { e(a, 0, k); e(a, l * 0.42, k * 0.5); e(a + s * w, l * 0.42, 0); e(a, l * 0.42, k * 0.5); e(a + s * w, l * 0.42, 0); e(a + s * w * 0.4, l, 0); e(a, l * 0.42, k * 0.5); e(a, l, 0); e(a + s * w * 0.4, l, 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; return m;
}
/** Slow snowfall. */
export function snow(n = 500, box = [8, 6, 8], size = 0.05, seed = 13) {
  const R = rng(seed), g = new THREE.BufferGeometry(), b = []; for (let i = 0; i < n; i++) b.push([R(), R(), R(), 0.5 + R()]); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const o = new THREE.Points(g, new THREE.PointsMaterial({ size, map: glow(0xffffff, 1).material.map, color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false })); o.frustumCulled = false;
  o.tick = (t, sp = 1) => { const p = g.attributes.position; b.forEach((q, i) => { const y = 1 - ((q[1] + t * 0.16 * q[3] * sp) % 1); p.setXYZ(i, (q[0] - 0.5) * box[0] + Math.sin(t * q[3] * 1.4 + i) * 0.15, y * box[1], (q[2] - 0.5) * box[2]); }); p.needsUpdate = true; }; o.tick(0); return o;
}
/** Snowy mountain land; lift(x, z) 0..1 says where peaks may rise, so the stage area stays flat. */
export function peaks({ w = 90, d = 60, amp = 11, seed = 3, freq = 0.11, snowC = 0xf4f8ff, rock = 0x6a7088, line = 0.25, lift = (x, z) => ramp(Math.hypot(x * 0.8, z), 6, 20), seg = [200, 140] } = {}) {
  const h = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7 + seed * 17.3) * 43758.5453; return v - Math.floor(v); }, ns = (x, z) => { const i = Math.floor(x), k = Math.floor(z), u = ease(x - i), v = ease(z - k); return lerp(lerp(h(i, k), h(i + 1, k), u), lerp(h(i, k + 1), h(i + 1, k + 1), u), v); }, ridge = (x, z) => { let a = 0.55, s = 0, f = freq, pr = 1; for (let o = 0; o < 5; o++) { const n = 1 - Math.abs(ns(x * f + 40, z * f + 40) * 2 - 1); s += n * n * a * pr; pr = n; a *= 0.5; f *= 2.13; } return s; };
  const g = new THREE.PlaneGeometry(w, d, ...seg); g.rotateX(-Math.PI / 2); const p = g.attributes.position; const H = (x, z) => ridge(x, z) * amp * lift(x, z) + (ns(x * 0.9, z * 0.9) - 0.5) * 0.12 * ramp(Math.hypot(x, z), 1.2, 4);
  const m = mesh(g, mat(0xffffff, { vertexColors: true, roughness: 0.85, rim: 0.12, rimColor: 0xcfe0ff })); m.place = (X, Z) => { m.position.set(X, 0, Z); const c = [], a = new THREE.Color(snowC), b = new THREE.Color(rock), k = new THREE.Color(); for (let i = 0; i < p.count; i++) p.setY(i, H(p.getX(i) + X, p.getZ(i) + Z)); g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const y = p.getY(i), st = 1 - n.getY(i); k.copy(a).lerp(b, clamp((st - line) * 4.5) * (0.6 + 0.4 * h(i, 3))); if (y > 0.4) k.offsetHSL(0, 0, (h(i, 9) - 0.5) * 0.03); c.push(k.r, k.g, k.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); p.needsUpdate = true; return m; }; m.H = H; return m.place(0, 0);
}
export function trishul(len = 2.1) {
  const g = new THREE.Group(), G = gold(); mesh(new THREE.CylinderGeometry(0.017, 0.02, len, 12), G, 0, len / 2, 0, g); const y = len; mesh(sph(0.04, 14, 10), G, 0, y, 0, g); taper([[0, y, 0], [0, y + 0.16, 0], [0, y + 0.25, 0], [0, y + 0.42, 0]], (s) => (s < 0.55 ? 0.014 : 0.034 * Math.sin((1 - s) / 0.45 * 2.2)), G, g, 24, 10); for (const e of [-1, 1]) taper([[0, y + 0.02, 0], [e * 0.1, y + 0.03, 0], [e * 0.15, y + 0.13, 0], [e * 0.125, y + 0.24, 0], [e * 0.165, y + 0.36, 0]], (s) => 0.017 * (s < 0.7 ? 1 : 1.5 * (1 - s) / 0.3 * 0.7), G, g, 28, 10);
  const dm = new THREE.Group(); dm.position.set(0, y - 0.2, 0.05); dm.rotation.z = Math.PI / 2 - 0.25; g.add(dm); mesh(lathe([[0.001, -0.08], [0.062, -0.08], [0.062, -0.068], [0.02, 0], [0.062, 0.068], [0.062, 0.08], [0.001, 0.08]], 24), mat(0x9c3a1c), 0, 0, 0, dm); for (const e of [-1, 1]) mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.004, 24), mat(0xf6e6c8), 0, e * 0.081, 0, dm); const rb = mat(0xd8341c, { side: THREE.DoubleSide }); taper([[0, y - 0.12, 0.02], [0.09, y - 0.2, 0.05], [0.1, y - 0.36, 0.03], [0.15, y - 0.46, 0.05]], (s) => 0.016 * (1 - s * 0.5), rb, g, 20, 6); return g;
}
let tigerTex;
function tiger() {
  if (tigerTex) return tigerTex; const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), R = rng(77); x.fillStyle = '#e59a3e'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(255,226,170,.22)'; x.beginPath(); x.ellipse(R() * 512, R() * 512, 50, 18, 0, 0, 7); x.fill(); } x.fillStyle = '#2c1608';
  for (let i = 0; i < 44; i++) { const px = (i % 11) * 47 + R() * 16, py = Math.floor(i / 11) * 128 + R() * 40, l = 60 + R() * 50, w = 6 + R() * 7, b = (R() - 0.5) * 34; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + b + w, py + l / 2, px + (R() - 0.5) * 14, py + l); x.quadraticCurveTo(px + b - w, py + l / 2, px, py); x.fill(); } tigerTex = new THREE.CanvasTexture(c); tigerTex.wrapS = tigerTex.wrapT = THREE.RepeatWrapping; tigerTex.colorSpace = THREE.SRGBColorSpace; return tigerTex;
}
/** Mahadeva: ash-blue skin, blue throat, tiger skin, matted hair with crescent moon, serpent, rudraksha beads, three ash lines and the closed third eye. open = 0..1 spreads the locks like a net. */
export function shiva({ open = 0, snake = true, ...o } = {}) {
  const k = makeChar({ dhoti: true, skin: 0x9fbfe2, rimColor: 0xd8ecff, hair: 0x4a2a1a, cloth: 0xffffff, cloth2: 0x8a4a20, robe: 0.46, sash: false, jewel: false, belt: false, tilak: 0, iris: 0x2a1a10, hairline: 0.86, height: 1.1, ...o }), { R, w, tor, H, torso } = k;
  const cm = k.skirt.material; cm.map = tiger(); cm.color.set(0xffffff); cm.needsUpdate = true; k.panel.visible = false; k.panel.children.forEach((c) => { c.visible = false; }); for (const l of k.legs) { l.c.visible = l.cuff.visible = false; l.j1.scale.multiplyScalar(0.8); }
  const belt = mesh(new THREE.TorusGeometry(w * 0.84, 0.03, 10, 40), mat(0x6a3a1c), 0, 0.0, 0, torso); belt.rotation.x = Math.PI / 2; belt.scale.y = 0.8;
  mesh(new THREE.CylinderGeometry(R * 0.33, R * 0.4, 0.1, 24), mat(0x2f62b8, { rimColor: 0x9fd0ff, rim: 0.8 }), 0, tor + 0.035, 0, torso);
  const bead = mat(0x7a3a1a, { roughness: 0.8 }), beads = (n, f, r) => { const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(r, 1), bead, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { d.position.set(...f(i / n)); d.updateMatrix(); im.setMatrixAt(i, d.matrix); } im.castShadow = true; return im; };
  torso.add(beads(44, (u) => { const a = u * 6.283, y = tor * (0.72 + Math.sin(a) * 0.3) - 0.01, x = Math.cos(a) * w * 0.62; return [x, y, Math.sin(a) > 0.75 ? w * 0.42 : w * 0.74 - Math.max(0, y - tor * 0.8) * 1.5]; }, 0.019)); torso.add(beads(30, (u) => { const a = u * 6.283; return [Math.cos(a) * w * 0.52, tor * 0.94 - Math.max(0, Math.sin(a)) * 0.06, Math.sin(a) * w * 0.52 + 0.01]; }, 0.02));
  for (const a of k.arms) { a.bang = mesh(new THREE.TorusGeometry(0.056, 0.014, 6, 14), bead, 0, 0, 0, torso); }
  if (snake) { const sm = mat(0x4f7a4a, { roughness: 0.35, rim: 0.8, rimColor: 0xe8ffb0 }); taper([[-w * 0.2, tor * 0.99, -w * 0.5], [w * 0.62, tor * 1.02, -w * 0.25], [w * 0.62, tor * 0.96, w * 0.42], [0, tor * 0.86, w * 0.76], [-w * 0.62, tor * 0.97, w * 0.4], [-w * 0.7, tor * 1.04, -w * 0.1], [-w * 0.86, tor * 1.12, w * 0.2], [-w * 0.84, tor * 1.26, w * 0.34], [-w * 0.84, tor * 1.32, w * 0.5]], (s) => 0.025 * Math.min(1, 0.25 + s * 4) * (s > 0.85 ? 0.85 : 1), sm, torso, 90, 10);
    const hd = new THREE.Group(); hd.position.set(-w * 0.84, tor * 1.29, w * 0.42); torso.add(hd); const hood = mesh(sph(0.062, 18, 14), sm, 0, -0.01, -0.012, hd); hood.scale.set(1, 1.15, 0.28); const sn = mesh(sph(0.03, 14, 10), sm, 0, 0.035, 0.03, hd); sn.scale.set(0.9, 0.7, 1.4); for (const e of [-1, 1]) mesh(sph(0.007, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd860 }), e * 0.018, 0.047, 0.05, hd); }
  // Three ash lines and the third eye
  const zf = (x, y) => R * 0.965 * Math.sqrt(Math.max(0, 1 - (x / R) ** 2 - (y / (1.06 * R)) ** 2)) + R * 0.012, ash = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xc8d4e8, emissiveIntensity: 0.5, roughness: 1 }); for (const y of [0.5, 0.585, 0.67]) { const pts = []; for (let i = -4; i <= 4; i++) { const x = i / 4 * R * 0.36; pts.push([x, y * R, zf(x, y * R)]); } taper(pts, R * 0.022, ash, H, 20, 6).castShadow = false; }
  const te = mesh(sph(R * 0.09, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd8482a, emissive: 0xb02a10, emissiveIntensity: 0.6 }), 0, R * 0.585, zf(0, R * 0.585) + R * 0.03, H); te.scale.set(0.5, 1.5, 0.3); te.rotation.x = -0.6;
  // Matted hair: coiled knot, loose locks, crescent moon
  const hm = mat(k.C.hair, { roughness: 0.85, rim: 0.7, rimColor: 0xe0b890 }), J = new THREE.Group(); H.add(J); k.jata = J; const coil = []; for (let i = 0; i <= 60; i++) { const u = i / 60, a = u * 6.283 * 3.4, r = R * lerp(0.6, 0.12, u ** 1.3); coil.push([Math.cos(a) * r, R * (0.86 + u * 0.95), Math.sin(a) * r - R * 0.12]); } taper(coil, (s) => R * lerp(0.23, 0.12, s), hm, J, 160, 12); mesh(sph(R * 0.55), hm, 0, R * 1.0, -R * 0.12, J).scale.y = 1.1; J.add(beads(20, (u) => [Math.cos(u * 6.283) * R * 0.72, R * 0.93, Math.sin(u * 6.283) * R * 0.72 - R * 0.12], R * 0.085));
  k.locks = []; const Q = rng(41), n = 20; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 1.36 + Math.PI * 0.82, cx = Math.cos(a), cz = Math.sin(a), l = new THREE.Group(); const dn = [[cx * R * 0.8, R * 0.55, cz * R * 0.7 - R * 0.1], [cx * R * 1.16, 0, cz * R * 0.9 - R * 0.12], [cx * R * 1.35, -R * 0.9, cz * R * 0.95 - R * 0.25], [cx * R * 1.55, -R * (1.7 + Q() * 0.4), cz * R * 0.9 - R * 0.3], [cx * R * (1.6 + Q() * 0.3), -R * (2.3 + Q() * 1.0), cz * R * 0.8 - R * 0.25]];
    const b = (i / (n - 1) - 0.5) * 3.7, L = R * (3.6 + Q() * 1.8), z = -R * (0.25 + Q() * 0.5), sx = Math.sin(b), sy = Math.cos(b), up = [[sx * R * 0.55, R * 0.55 + sy * R * 0.35, z], [sx * L * 0.35, R * 0.7 + sy * L * 0.35, z], [sx * L * 0.6 + sy * R * 0.6, R * 0.7 + sy * L * 0.62 - sx * R * 0.4, z], [sx * L * 0.85 - sy * R * 0.55, R * 0.75 + sy * L * 0.82 + sx * R * 0.4, z + R * 0.2], [sx * L, R * 0.95 + sy * L, z + R * 0.3]];
    taper(dn.map((p, j) => p.map((q, m) => lerp(q, up[j][m], open))), (s) => R * (0.105 + open * 0.05) * (1 - s * 0.72) * (1 + Math.sin(s * 60) * 0.06), hm, l, 40, 8); H.add(l); k.locks.push(l); }
  k.sway = (t, a = 0.03) => k.locks.forEach((l, i) => { l.rotation.z = Math.sin(t * 2.2 + i * 0.9) * a; l.rotation.x = Math.sin(t * 1.7 + i * 1.3) * a * 0.6; });
  const ms = new THREE.Shape(); ms.absarc(0, 0, 1, -0.6, Math.PI + 0.6, true); ms.absarc(0, 0.42, 0.93, Math.PI + 0.32, -0.32, false); const mg = new THREE.ExtrudeGeometry(ms, { depth: 0.12, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 40 }), mn = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ color: 0xfffbe8, emissive: 0xfff0c0, emissiveIntensity: 0.9 })); mn.scale.setScalar(R * 0.36); mn.position.set(R * 0.52, R * 1.42, R * 0.46); mn.rotation.set(-0.1, 0.35, -0.5); J.add(mn); const mgw = glow(0xfff2c8, R * 2.2, 0.5); mgw.position.copy(mn.position); J.add(mgw);
  return k.stand();
}
/** White horse facing +z, about 1.9 tall at the ears; run(t, speed). */
export function horse(coat = 0xf6efe4, tack = 0xc0281c) {
  const g = new THREE.Group(), B = new THREE.Group(), m = mat(coat, { roughness: 0.6, rim: 0.5 }), hr = mat(0xe8d8bc, { roughness: 0.85 }), G = gold(), rd = mat(tack), hoof = mat(0x4a3224); g.add(B);
  taper([[0, 1.0, -0.72], [0, 1.09, -0.45], [0, 1.02, 0], [0, 1.08, 0.42], [0, 1.16, 0.66]], (s) => [0.05, 0.245, 0.27, 0.235, 0.255, 0.26, 0.16][Math.round(s * 6)] * 0 + 0.27 * Math.pow(Math.sin(Math.PI * clamp(s * 0.9 + 0.06)), 0.38) * (1 - 0.1 * Math.sin(s * Math.PI)), m, B, 50, 22);
  const N = new THREE.Group(); N.position.set(0, 1.18, 0.5); B.add(N); taper([[0, -0.12, -0.04], [0, 0.16, 0.13], [0, 0.42, 0.28], [0, 0.6, 0.34]], (s) => lerp(0.215, 0.105, s), m, N, 30, 18); const hd = new THREE.Group(); hd.position.set(0, 0.6, 0.34); hd.rotation.x = 0.1; N.add(hd); taper([[0, 0.05, -0.1], [0, 0.03, 0.06], [0, -0.1, 0.26], [0, -0.21, 0.42], [0, -0.25, 0.47]], (s) => 0.128 * Math.pow(Math.sin(Math.PI * clamp(s * 0.86 + 0.1)), 0.5) * lerp(1.08, 0.72, s), m, hd, 40, 18);
  for (const s of [-1, 1]) { const e = mesh(new THREE.ConeGeometry(0.04, 0.15, 10), m, s * 0.065, 0.19, -0.05, hd); e.rotation.z = -s * 0.15; mesh(sph(0.026, 12, 10), new THREE.MeshStandardMaterial({ color: 0x140a06, roughness: 0.1 }), s * 0.106, 0.025, 0.08, hd); mesh(sph(0.012, 8, 6), mat(0x5a3a30), s * 0.045, -0.2, 0.475, hd); } const br = mesh(new THREE.TorusGeometry(0.098, 0.013, 8, 26), rd, 0, -0.13, 0.31, hd); br.rotation.x = 0.68; const bb = mesh(new THREE.TorusGeometry(0.128, 0.013, 8, 26), rd, 0, 0.02, 0.05, hd); bb.rotation.x = 0.3;
  const pl = mesh(sph(0.045, 12, 10), rd, 0, 0.24, 0.0, hd); pl.scale.set(0.8, 2.2, 0.8); mesh(sph(0.03), G, 0, 0.15, 0.03, hd); for (let i = 0; i < 11; i++) { const u = i / 10; taper([[0, lerp(0.02, 0.72, u), lerp(-0.12, 0.2, u)], [0.03, lerp(0.02, 0.72, u) + 0.05, lerp(-0.2, 0.1, u)], [0.09, lerp(-0.08, 0.6, u), lerp(-0.3, -0.04, u)], [0.12, lerp(-0.22, 0.42, u), lerp(-0.36, -0.12, u)]], (s) => 0.04 * (1 - s * 0.8), hr, N, 14, 7); }
  const tl = new THREE.Group(); tl.position.set(0, 1.12, -0.68); B.add(tl); taper([[0, 0, 0], [0, 0.08, -0.15], [0, -0.04, -0.36], [0, -0.3, -0.5], [0, -0.55, -0.62]], (s) => 0.03 + 0.075 * Math.sin(Math.min(1, s * 1.15) * Math.PI) * 0.9, hr, tl, 30, 10); const cl = mesh(new THREE.TorusGeometry(0.262, 0.03, 8, 36), rd, 0, 1.09, 0.38, B); cl.scale.set(1, 1.0, 1); cl.rotation.x = -0.12; for (let i = 0; i < 7; i++) { const a = -Math.PI * (0.15 + i * 0.117); mesh(sph(0.026, 8, 6), G, Math.cos(a) * 0.28, 1.09 + Math.sin(a) * 0.28, 0.42, B); }
  const legs = [[-0.13, 0.46, 0], [0.13, 0.46, 0.5], [-0.14, -0.46, 3.4], [0.14, -0.46, 3.9]].map(([x, z, ph]) => { const h = new THREE.Group(); h.position.set(x, 0.95, z); B.add(h); taper([[0, 0.05, 0], [0, -0.2, 0], [0, -0.46, 0]], (s) => lerp(0.115, 0.05, s), m, h, 14, 12); const kn = new THREE.Group(); kn.position.y = -0.46; h.add(kn); mesh(sph(0.055, 12, 10), m, 0, 0, 0, kn); taper([[0, 0, 0], [0, -0.2, 0], [0, -0.42, 0]], (s) => 0.046 - 0.012 * Math.sin(s * Math.PI), m, kn, 14, 10); const hf = mesh(new THREE.CylinderGeometry(0.045, 0.066, 0.08, 14), hoof, 0, -0.45, 0.01, kn); void hf; return { h, kn, ph, back: z < 0 }; });
  g.run = (t, sp = 1.9, ph = 0) => { const p = t * sp * 6.283 + ph; legs.forEach((l) => { const a = p + l.ph; l.h.rotation.x = -Math.sin(a) * 0.62 - (l.back ? -0.05 : 0.1); l.kn.rotation.x = Math.max(0, Math.cos(a)) * 1.15 * (l.back ? 0.9 : 1) + 0.08; }); B.position.y = 0.05 + Math.abs(Math.sin(p)) * 0.07; B.rotation.x = Math.sin(p + 0.8) * 0.05; N.rotation.x = Math.sin(p + 0.3) * 0.09 + 0.1; tl.rotation.x = 0.55 + Math.sin(p) * 0.15; return g; }; g.neck = N; g.run(0); return g;
}
/** Two-horse chariot facing +z, floor at y = 0.62. tick(t, speed) spins wheels and runs the horses. */
export function rath() {
  const g = new THREE.Group(), G = gold(), rd = mat(0xb0241c, { roughness: 0.5 }), wd = mat(0x7a4020), body = new THREE.Group(); g.add(body); mesh(new THREE.BoxGeometry(0.98, 0.09, 1.0), wd, 0, 0.58, 0, body); const pn = new THREE.CylinderGeometry(0.56, 0.5, 0.58, 40, 1, true, -Math.PI * 0.56, Math.PI * 1.12), pm = mat(0xb0241c, { side: THREE.DoubleSide, roughness: 0.5 }); mesh(pn, pm, 0, 0.9, 0.02, body); for (const [y, r] of [[1.2, 0.565], [0.63, 0.51]]) { const t = mesh(new THREE.TorusGeometry(r, 0.032, 10, 44, Math.PI * 1.12), G, 0, y, 0.02, body); t.rotation.set(Math.PI / 2, 0, -Math.PI * 0.06); }
  const sun = new THREE.Group(); sun.position.set(0, 0.91, 0.565); body.add(sun); mesh(sph(0.1, 20, 14), G, 0, 0, 0, sun).scale.z = 0.4; for (let i = 0; i < 12; i++) { const h = new THREE.Group(); h.rotation.z = i / 12 * 6.283; const c = mesh(new THREE.ConeGeometry(0.022, 0.09, 6), G, 0, 0.155, 0, h); c.scale.z = 0.4; sun.add(h); } const wh = [-1, 1].map((s) => { const w = new THREE.Group(); w.position.set(s * 0.66, 0.52, -0.05); g.add(w); const q = new THREE.Group(); q.rotation.y = Math.PI / 2; w.add(q); mesh(new THREE.TorusGeometry(0.47, 0.045, 10, 48), wd, 0, 0, 0, q); mesh(new THREE.TorusGeometry(0.43, 0.02, 8, 48), G, 0, 0, 0, q); for (let i = 0; i < 8; i++) { const h = new THREE.Group(); h.rotation.z = i / 8 * 6.283; mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.42, 8), G, 0, 0.22, 0, h); q.add(h); } mesh(sph(0.09, 18, 12), G, 0, 0, 0, q); return w; });
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 10), wd, 0, 0.52, -0.05, g).rotation.z = Math.PI / 2; taper([[0, 0.58, 0.4], [0, 0.6, 1.0], [0, 0.92, 1.9], [0, 1.12, 2.55]], 0.032, wd, g, 24, 10); mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.0, 10), G, 0, 1.18, 2.4, g).rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(0.018, 0.02, 2.2, 10), G, -0.42, 1.7, -0.42, body); const f = sheet(0xf07a18, (u, v, t) => [-0.42 + Math.sin(u * 5 - t * 11) * 0.07 * u, 2.78 - v * 0.4 * (1 - u * 0.85) - u * 0.18, -0.42 - u * 0.85], 20, 6); body.add(f); mesh(sph(0.04), G, -0.42, 2.83, -0.42, body);
  const hs = [-1, 1].map((s) => { const h = horse(); h.position.set(s * 0.38, 0, 2.0); g.add(h); return h; }); g.horses = hs; g.body = body; g.tick = (t, v = 5) => { wh.forEach((w) => { w.rotation.x = t * v / 0.5; }); hs.forEach((h, i) => h.run(t, 1.7, i * 0.9)); f.tick(t); body.position.y = Math.sin(t * 17) * 0.008; }; g.tick(0); return g;
}
/** Low heaps of ash at [x, z, size] with ember specks; warm(k) turns them from grey to gold light. */
export function ashHeaps(P, seed = 5) {
  const g = new THREE.Group(), geo = sph(1, 26, 14), p = geo.attributes.position, R = rng(seed); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z), k = 1 + (Math.sin(x * 9 + z * 5) + Math.sin(z * 11 - x * 4)) * 0.035; p.setXYZ(i, x * k * (1 + (1 - Math.abs(y)) * 0.3), Math.max(-0.05, Math.pow(Math.max(0, y), 1.25) * (1.05 - r * 0.1)) * k, z * k * (1 + (1 - Math.abs(y)) * 0.3)); } geo.computeVertexNormals(); const m = mat(0xffffff, { roughness: 1, rim: 0.3, rimColor: 0xffb080, emissive: 0xffb040, emissiveIntensity: 0 }), im = new THREE.InstancedMesh(geo, m, P.length), d = new THREE.Object3D(), c = new THREE.Color(); P.forEach(([x, z, s], i) => { d.position.set(x, 0, z); d.rotation.y = R() * 6; d.scale.set(s, s * (0.5 + R() * 0.25), s); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, c.setHSL(0.6, 0.05, 0.2 + R() * 0.12)); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im); g.warm = (k) => { m.emissiveIntensity = k; }; return g;
}

// ---------- Jungle temple, elephant and pit pieces added for the Ghanti (midnight bell) story ----------
let hideTex;
function hide() { // wrinkled skin: soft mottling plus fine crossing creases, used as colour and bump map
  if (hideTex) return hideTex; const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), R = rng(19); x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { const a = 14 + R() * 46, px = R() * 512, py = R() * 512, q = x.createRadialGradient(px, py, 0, px, py, a), v = R() > 0.5 ? '255,250,245' : '150,150,165'; q.addColorStop(0, `rgba(${v},.22)`); q.addColorStop(1, `rgba(${v},0)`); x.fillStyle = q; x.fillRect(0, 0, 512, 512); }
  for (let i = 0; i < 420; i++) { const px = R() * 512, py = R() * 512, l = 14 + R() * 40, a = (R() < 0.72 ? 0 : 1.3) + (R() - 0.5) * 0.7; x.strokeStyle = `rgba(70,70,88,${0.05 + R() * 0.1})`; x.lineWidth = 0.8 + R() * 1.2; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + (R() - 0.5) * 8, py + Math.sin(a) * l * 0.5 + (R() - 0.5) * 8, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  hideTex = new THREE.CanvasTexture(c); hideTex.wrapS = hideTex.wrapT = THREE.RepeatWrapping; hideTex.repeat.set(2, 2); hideTex.colorSpace = THREE.SRGBColorSpace; return hideTex;
}
/** Tube whose path can change every frame: set(points). r(s) is the radius along it. */
export function hose(P, r, m, parent, nu = 48, nv = 14) { const o = mesh(taperGeo(P, r, nu, nv), m, 0, 0, 0, parent); o.frustumCulled = false; o.set = (Q) => { o.geometry.dispose(); o.geometry = taperGeo(Q, r, nu, nv); return o; }; return o; }
/**
 * Asian elephant facing +z, about 2.6 tall (female, no tusks). baby: rounder head, bigger eyes, shorter legs; scale the root for size.
 * trunk(points, space): points in 'head' (default), 'root' or 'world' space, the first point is fixed at the face.
 * rest(t), walk(t, speed), look({ blink, lx, ly, brow, smile, open }), flap(k), tears(t).
 */
export function elephant({ baby = false, skin = 0x8a8c9c, rimColor = 0xbfe8e8, rim = 0.5 } = {}) {
  const root = new THREE.Group(), B = new THREE.Group(), HD = new THREE.Group(); root.add(B); const tx = hide(), m = mat(skin, { map: tx, bumpMap: tx, bumpScale: 1.6, roughness: 0.82, rim, rimColor }), pink = mat(0xc99a98, { map: tx, roughness: 0.85, rim: 0.3, side: THREE.DoubleSide }), nail = mat(0xe2d2bc, { roughness: 0.5 }), dark = mat(0x1a1214, { rim: 0 });
  const bg = sph(1, 64, 48), q = bg.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), f = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e); q.setXYZ(i, f(x, 0.92) * 0.8, y * (y > 0 ? 0.84 : 0.78) + (1 - z * z) * 0.1 * Math.max(0, y) - Math.max(0, -z) * 0.1 * Math.max(0, y), f(z, 0.88) * 1.28); } bg.computeVertexNormals(); mesh(bg, m, 0, 1.52, 0, B);
  taper([[0, 1.62, 0.7], [0, 1.78, 1.05], [0, 1.95, 1.4]], (s) => lerp(0.66, 0.46, s), m, B, 14, 28);
  // Head: twin dome, jaw
  const hs = baby ? 1.24 : 1.06; HD.position.set(0, baby ? 1.98 : 2.08, 1.42); HD.scale.setScalar(hs); B.add(HD); const hg = sph(0.5, 48, 36), hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i), u = clamp(y / 0.5), d = 1 - 0.13 * u * Math.exp(-Math.pow(x / 0.09, 2)); hp.setXYZ(i, x * (1 - 0.1 * clamp(-y / 0.5)) * 0.98, y * 1.12 * d, z * 0.94); } hg.computeVertexNormals(); mesh(hg, m, 0, 0.05, 0, HD);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.36, 0.06); HD.add(jaw); const jw = mesh(sph(0.2, 24, 16), m, 0, -0.1, 0.14, jaw); jw.scale.set(0.82, 0.55, 1.15); const mo = mesh(sph(0.17, 20, 14), mat(0xb05a5e, { rim: 0 }), 0, -0.02, 0.15, jaw); mo.scale.set(0.85, 0.45, 1.05);
  // Eyes
  const eyes = [-1, 1].map((s) => { const er = baby ? 0.105 : 0.082, g = new THREE.Group(); g.position.set(s * 0.335, 0.03, 0.315); g.rotation.set(-0.02, s * 0.62, 0); HD.add(g); const so = mesh(sph(er * 1.45, 22, 16), m, 0, 0, -er * 0.62, g); so.scale.set(1.1, 1, 0.8); mesh(sph(er, 24, 18), new THREE.MeshStandardMaterial({ color: 0xfff8ee, roughness: 0.15, emissive: 0x4a443c, emissiveIntensity: 0.5 }), 0, 0, 0, g).castShadow = false; const ball = new THREE.Group(); g.add(ball); const cap = (r, a, mt) => { const c = mesh(new THREE.SphereGeometry(er * r, 24, 12, 0, 6.2832, 0, a), mt, 0, 0, 0, ball); c.rotation.x = Math.PI / 2; c.castShadow = false; }; const im = new THREE.MeshStandardMaterial({ color: 0x8a4a1c, roughness: 0.12, emissive: 0x4a2008, emissiveIntensity: 0.7 }); cap(1.012, 0.92, im); cap(1.024, 0.55, new THREE.MeshBasicMaterial({ color: 0x070304 }));
    const h1 = mesh(sph(er * 0.17, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), er * 0.3, er * 0.16, er * 0.95, g), h2 = mesh(sph(er * 0.08, 8, 6), h1.material, -er * 0.3, -er * 0.25, er * 0.96, g); h1.castShadow = h2.castShadow = false; const lid = new THREE.Group(); g.add(lid); mesh(new THREE.SphereGeometry(er * 1.09, 26, 12, 0, 6.2832, 0, Math.PI / 2), m, 0, 0, 0, lid).castShadow = false; const l = mesh(new THREE.TorusGeometry(er * 1.09, er * 0.075, 8, 30, Math.PI), dark, 0, 0, 0, lid); l.rotation.x = Math.PI / 2; const br = mesh(new THREE.CapsuleGeometry(er * 0.42, er * 1.5, 10, 18), m, 0, er * 1.45, -er * 0.28, g); br.rotation.z = Math.PI / 2; br.visible = baby; for (let i = -2; i <= 2; i++) { const e = mesh(new THREE.ConeGeometry(er * 0.035, er * 0.5, 5), dark, 0, 0, 0, lid), a = i * 0.36; e.position.set(Math.sin(a) * er * 1.2, er * 0.05, Math.cos(a) * er * 1.2); e.rotation.set(1.15, 0, -a * 0.8); }
    const dr = mesh(sph(er * 0.15, 14, 12), new THREE.MeshStandardMaterial({ color: 0xd8f4ff, roughness: 0.02, emissive: 0x4a88a8, emissiveIntensity: 0.35, transparent: true, opacity: 0.85 }), 0, 0, 0, g); dr.visible = false; dr.castShadow = false; return { s, g, er, ball, lid, br, dr, hi: [h1, h2], im }; });
  // Ears: thin curved leaf shapes on a hinge
  const ears = [-1, 1].map((s) => { const h = new THREE.Group(); h.position.set(s * 0.42, 0.16, -0.04); HD.add(h); const o = new THREE.CatmullRomCurve3([[0, 0.3, 0], [0.3, 0.42, 0], [0.62, 0.3, 0], [0.74, -0.02, 0], [0.62, -0.38, 0], [0.42, -0.72, 0], [0.24, -0.66, 0], [0.08, -0.34, 0], [0, -0.16, 0]].map((p) => V(...p)), true).getPoints(70), N = 10; for (const [mt, off] of [[pink, 0.012], [m, -0.012]]) { const ps = [], uv = [], ix = [], n = o.length; for (let r = 0; r <= N; r++) o.forEach((p) => { const k = r / N, X = lerp(0.24, p.x, k), Y = lerp(-0.1, p.y, k), e = clamp(X / 0.74); ps.push(X * s, Y, Math.sin(e * 2.6) * 0.1 - e * e * 0.05 + Math.sin(Y * 9) * 0.022 * e + off * (1 - k * k)); uv.push(X, Y); }); for (let r = 0; r < N; r++) for (let j = 0; j < n - 1; j++) { const a = r * n + j, b = a + n; ix.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const mm = mt === m ? m.clone() : mt; if (mt === m) { mm.side = THREE.DoubleSide; mm.onBeforeCompile = m.onBeforeCompile; mm.customProgramCacheKey = m.customProgramCacheKey; } mesh(g, mm, 0, 0, 0, h); } h.userData.s = s; return h; });
  // Trunk with rings, tail
  const T0 = V(0, -0.12, 0.3), tr = (s) => lerp(0.225, 0.075, Math.pow(s, 0.75)) * (1 + Math.sin(s * 120) * 0.022) * (s > 0.985 ? 0.8 : 1), tk = hose([T0, V(0, -0.5, 0.55), V(0, -1.1, 0.5), V(0, -1.6, 0.55)], tr, m, HD, 90, 20), tip = mesh(sph(0.068, 16, 12), pink, 0, 0, 0, HD); mesh(sph(0.235, 28, 20), m, 0, -0.08, 0.28, HD).scale.set(1.02, 1.1, 0.9);
  const tail = hose([[0, 1.85, -1.18], [0, 1.6, -1.36], [0, 1.2, -1.4], [0, 0.95, -1.36]], (s) => lerp(0.06, 0.022, s), m, B, 20, 8), tuft = mesh(sph(0.06, 12, 10), dark, 0, 0.88, -1.36, B); tuft.scale.set(0.8, 2, 0.8);
  const up = baby ? 0.6 : 0.66, lo = 0.56, legs = [[-0.42, 0.72, 0.25], [0.42, 0.72, 0.75], [-0.42, -0.78, 0], [0.42, -0.78, 0.5]].map(([x, z, ph]) => { const h = new THREE.Group(); h.position.set(x, up + lo, z); B.add(h); taper([[0, 0.42, 0], [0, -up * 0.4, 0], [0, -up, 0]], (s) => lerp(0.38, 0.225, s) * (s < 0.3 ? Math.sqrt(1 - (1 - s / 0.3) ** 2) : 1), m, h, 30, 22); const k = new THREE.Group(); k.position.y = -up; h.add(k); mesh(sph(0.226, 20, 14), m, 0, 0, 0, k); taper([[0, 0, 0], [0, -lo * 0.5, 0], [0, -lo + 0.05, 0], [0, -lo, 0]], (s) => 0.215 + 0.05 * s * s, m, k, 14, 22); for (let i = -2; i <= 2; i++) { const a = i * 0.42, n = mesh(sph(0.056, 12, 8), nail, Math.sin(a) * 0.25, -lo + 0.055, Math.cos(a) * 0.25, k); n.scale.set(0.9, 0.95, 0.5); n.rotation.y = a; } return { h, k, ph }; });
  const api = {
    root, body: B, head: HD, ears, eyes, legs, jaw, tk,
    trunk(P, space = 'head') { let Q = P.map((p) => (p.isVector3 ? p.clone() : V(...p))); if (space !== 'head') { root.updateWorldMatrix(true, true); Q = Q.map((p) => HD.worldToLocal(space === 'root' ? root.localToWorld(p) : p)); } Q = [T0.clone(), ...Q]; tk.set(Q); tip.position.copy(Q[Q.length - 1]); return api; },
    rest(t = 0, a = 0.08) { const s = Math.sin(t * 1.3) * a, c = Math.cos(t * 1.1) * a; return api.trunk([[s * 0.2, -0.5, 0.5], [s * 0.7, -1.0, 0.54], [s * 1.4, -1.4, 0.5 + c * 0.5], [s * 1.8, -1.56, 0.68 + c]]); },
    look({ blink = 0, lx = 0, ly = 0, brow = 0, open = 0 } = {}) { for (const e of eyes) { e.ball.rotation.set(-ly * 0.45, lx * 0.45 - e.s * 0.32, 0); e.lid.rotation.order = 'ZXY'; e.lid.rotation.x = lerp(-0.72, 0.95, blink); e.lid.rotation.z = -e.s * brow * 0.3 * (1 - blink); e.hi[0].visible = blink < 0.3; e.hi[1].visible = blink < 0.6; e.br.rotation.z = Math.PI / 2 - e.s * brow * 0.34; e.br.position.y = e.er * (1.42 + Math.max(0, brow) * 0.12); } jaw.rotation.x = open * 0.5; mo.visible = open > 0.05; return api; },
    flap(k) { ears.forEach((h) => { h.rotation.y = h.userData.s * (0.5 - k * 0.6); }); return api; },
    tears(t, t0 = 0.3) { eyes.forEach((e, i) => { const f = clamp((t - t0 - i * 0.4) / 2); e.dr.visible = f > 0 && f < 1; const r = e.er; e.dr.position.set(e.s * -0.2 * r, lerp(-0.75, -2.3, f * f) * r, lerp(0.86, 0.72, f) * r); e.dr.scale.set(1, 1.5, 1); }); return api; },
    walk(t, sp = 0.7, st = 0.3) { const p = t * sp * 6.283; legs.forEach((l) => { const a = p + l.ph * 6.283; l.h.rotation.x = -Math.sin(a) * st; l.k.rotation.x = Math.max(0, Math.cos(a)) * st * 1.5; }); B.position.y = Math.abs(Math.sin(p * 2)) * 0.03; B.rotation.z = Math.sin(p) * 0.02; HD.rotation.x = Math.sin(p * 2) * 0.03; return api; },
    glowEyes(k) { eyes.forEach((e) => { e.im.emissive.set(0xffb030); e.im.emissiveIntensity = 0.7 + k * 5; }); return api; },
  };
  api.look().flap(0.3).rest(0); return api;
}
/** Big brass temple bell, crown at the origin, about 1.25 tall. ring(a) swings it with a lagging clapper; mouth() is the clapper end in world space. */
export function bell(size = 1) {
  const g = new THREE.Group(), S = new THREE.Group(), br = mat(0xd09a3a, { metalness: 0.65, roughness: 0.3, emissive: 0x5a3408, emissiveIntensity: 0.55, rim: 0.9, rimColor: 0xffe8b0, side: THREE.DoubleSide }); g.add(S); mesh(new THREE.TorusGeometry(0.11, 0.035, 10, 26), br, 0, -0.06, 0, S); mesh(lathe([[0.001, -0.15], [0.16, -0.16], [0.27, -0.22], [0.32, -0.34], [0.34, -0.6], [0.38, -0.86], [0.46, -1.04], [0.52, -1.12], [0.5, -1.15], [0.45, -1.1], [0.36, -0.88], [0.31, -0.6], [0.001, -0.3]], 56), br, 0, 0, 0, S); for (const [y, r, w] of [[-0.4, 0.33, 0.014], [-0.46, 0.334, 0.009], [-0.84, 0.385, 0.016], [-0.92, 0.41, 0.01], [-1.12, 0.51, 0.022]]) mesh(new THREE.TorusGeometry(r, w, 8, 56), br, 0, y, 0, S).rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, l = mesh(sph(0.045, 10, 8), br, Math.cos(a) * 0.355, -0.66, Math.sin(a) * 0.355, S); l.scale.set(0.9, 1.7, 0.9); } const C = new THREE.Group(); C.position.y = -0.3; S.add(C); mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.86, 10), br, 0, -0.43, 0, C); mesh(sph(0.095, 20, 14), br, 0, -0.9, 0, C); const e = new THREE.Object3D(); e.position.y = -1.0; C.add(e); g.scale.setScalar(size); g.ring = (a) => { S.rotation.z = a; C.rotation.z = -a * 0.75; return g; }; g.mouth = () => { g.updateWorldMatrix(true, true); return e.getWorldPosition(V(0, 0, 0)); }; return g;
}
/** Overgrown ruin: stepped platform (top y = 0.45), carved gate holding the bell at (0, 3.55, 0), small roofless shrine and roots behind. */
export function ruin({ stone = 0x7f8f86, moss = 0x3f7a4a, shrine = true } = {}) {
  const g = new THREE.Group(), R = rng(33), bl = [], add = (x, y, z, w, h, d, r = 0) => bl.push([x, y, z, w, h, d, r]); for (const [y, w, d] of [[0, 5.6, 4.4], [0.15, 5, 3.8], [0.3, 4.4, 3.2]]) for (let z = -d / 2; z < d / 2 - 0.05; z += 0.55) { let x = -w / 2; while (x < w / 2 - 0.1) { const q = Math.min(w / 2 - x, 0.5 + R() * 0.55); add(x + q / 2, y + 0.075 + (R() - 0.5) * 0.012, z + 0.27, q - 0.02, 0.15, 0.53); x += q; } }
  for (const s of [-1, 1]) { add(s * 1.35, 0.57, 0, 0.74, 0.24, 0.74); for (let i = 0; i < 6; i++) add(s * 1.35 + (R() - 0.5) * 0.02, 0.9 + i * 0.43, 0, i % 2 ? 0.46 : 0.54, 0.42, i % 2 ? 0.46 : 0.54, (R() - 0.5) * 0.05); add(s * 1.35, 3.4, 0, 0.8, 0.22, 0.72); } for (const [x, w] of [[-1.3, 1.15], [-0.08, 1.24], [1.2, 1.25]]) add(x, 3.68, 0, w, 0.34, 0.6, (R() - 0.5) * 0.02); add(-0.75, 3.97, 0, 1.3, 0.24, 0.5); add(0.45, 3.98, 0, 1.0, 0.26, 0.5, 0.03); add(-0.2, 4.22, 0, 0.8, 0.24, 0.42, -0.02); add(2.6, 0.14, 1.6, 0.6, 0.4, 0.5, 0.5); add(-2.9, 0.12, 1.2, 0.7, 0.36, 0.5, -0.7);
  if (shrine) { for (let y = 0; y < 6; y++) for (const s of [-1, 1]) { add(s * 0.95, 0.65 + y * 0.4, -3.1, 0.8, 0.39, 1.5, 0); } add(0, 3.05, -3.1, 2.9, 0.35, 1.7); for (let i = 0; i < 7; i++) { const w = 2.5 * Math.pow(1 - i / 8, 0.8); add((R() - 0.5) * 0.05, 3.38 + i * 0.36, -3.2, w, 0.35, w * 0.62, (R() - 0.5) * 0.04); } }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { roughness: 0.95, rim: 0.25, rimColor: 0xa8f0e0, map: hide(), bumpMap: hide(), bumpScale: 2 }), bl.length), o = new THREE.Object3D(), a = new THREE.Color(stone), b = new THREE.Color(moss), c = new THREE.Color(); bl.forEach(([x, y, z, w, h, d, r], i) => { o.position.set(x, y, z); o.rotation.set(0, r, r * 0.25); o.scale.set(w, h, d); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.copy(a).lerp(b, R() < 0.35 ? 0.3 + R() * 0.5 : R() * 0.15).offsetHSL(0, 0, (R() - 0.5) * 0.08)); }); im.castShadow = im.receiveShadow = true; g.add(im);
  if (shrine) mesh(new THREE.PlaneGeometry(1.15, 2.4), new THREE.MeshBasicMaterial({ color: 0x020808 }), 0, 1.6, -2.9, g).castShadow = false; const rt = mat(0x4a4034, { roughness: 1, rim: 0.3, rimColor: 0xa0e0d0 }); for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, x = s * (1.1 + R() * 0.5), zz = i < 4 ? 0.3 : -2.25; taper([[x * 0.6, i < 4 ? 4.1 : 4.6, zz - 0.25], [x, i < 4 ? 3.9 : 3.4, zz], [x + (R() - 0.5) * 0.3, 2.5, zz + 0.04], [x + (R() - 0.5) * 0.4, 1.3 + R(), zz + 0.05], [x + s * R() * 0.4, i < 4 ? 1.2 : 0.4, zz + 0.12]], (q) => 0.055 * (1 - q * 0.75), rt, g, 30, 7); }
  const lf = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 6, 4), mat(moss, { roughness: 0.9, rim: 0.2 }), 260); for (let i = 0; i < 260; i++) { const k = R(); const [x, y, z] = k < 0.5 ? [(R() - 0.5) * 3.6, 3.86 + R() * 0.18, (R() - 0.5) * 0.6] : k < 0.8 ? [(R() < 0.5 ? -1 : 1) * 1.35 + (R() - 0.5) * 0.6, 3.3 - R() * R() * 2.2, 0.27 + R() * 0.06] : [(R() - 0.5) * 5, 0.46, (R() < 0.5 ? -1 : 1) * (1.2 + R() * 0.35)]; o.position.set(x, y, z); o.rotation.set(R() * 3, R() * 3, 0); o.scale.set(0.7 + R(), 0.4 + R() * 0.5, 0.7 + R()); o.updateMatrix(); lf.setMatrixAt(i, o.matrix); } lf.castShadow = true; g.add(lf); return g;
}
/** Arching fern leaves in clumps at [x, y, z, size]. */
export function ferns(P, color = 0x2f8a5a, seed = 6, per = 13) {
  const ps = [], ix = [], n = 9; for (let i = 0; i <= n; i++) { const u = i / n, w = 0.085 * Math.sin(Math.PI * Math.pow(u, 0.7)) * (i % 2 ? 1 : 0.62) + 0.004, y = Math.sin(u * 2.1) * 0.55, z = u * 0.85; ps.push(-w, y - 0.02, z, 0, y, z, w, y - 0.02, z); if (i < n) { const a = i * 3; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setIndex(ix); g.computeVertexNormals();
  const im = new THREE.InstancedMesh(g, mat(0xffffff, { side: THREE.DoubleSide, roughness: 0.75, rim: 0.3, rimColor: 0xc0fff0 }), P.length * per), R = rng(seed), o = new THREE.Object3D(), b = new THREE.Color(color), c = new THREE.Color(); let k = 0; for (const [x, y, z, s = 1] of P) for (let i = 0; i < per; i++) { o.position.set(x, y, z); o.rotation.set((R() - 0.5) * 0.5, i / per * 6.283 + R() * 0.3, 0, 'YXZ'); o.scale.setScalar(s * (0.7 + R() * 0.5)); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k++, c.copy(b).offsetHSL((R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.1)); } im.castShadow = im.receiveShadow = true; return im;
}
/** Hanging jungle vines around the view at [x, z, top, length]. */
export function vines(P, color = 0x2a5a48) { const g = new THREE.Group(), m = mat(color, { roughness: 1, rim: 0.4, rimColor: 0xa0f0e0 }), R = rng(15); for (const [x, z, y, l] of P) { taper([[x, y, z], [x + (R() - 0.5) * 0.3, y - l * 0.4, z], [x + (R() - 0.5) * 0.4, y - l * 0.75, z], [x + (R() - 0.5) * 0.4, y - l, z]], (s) => 0.035 * (1 - s * 0.6), m, g, 20, 6); for (let i = 0; i < 7; i++) { const lf = mesh(sph(0.09, 8, 6), m, x + (R() - 0.5) * 0.24, y - l * (0.3 + R() * 0.7), z + (R() - 0.5) * 0.15, g); lf.scale.set(0.6, 1.3, 0.3); lf.rotation.z = R() * 2; } } return g; }
/** Low drifting mist made of soft sprites. tick(t). */
export function mist(n = 16, color = 0x5fb8b0, box = [12, 1.4, 8], op = 0.16, size = 5, seed = 3) { const R = rng(seed), g = new THREE.Group(), a = []; for (let i = 0; i < n; i++) { const s = glow(color, size * (0.6 + R() * 0.8), op * (0.6 + R() * 0.6)); s.material.blending = THREE.NormalBlending; const q = { s, x: (R() - 0.5) * box[0], y: R() * box[1], z: (R() - 0.5) * box[2], v: 0.15 + R() * 0.3 }; s.scale.y *= 0.5; g.add(s); a.push(q); } g.tick = (t) => a.forEach((q, i) => q.s.position.set(((q.x + t * q.v + box[0] * 1.5) % box[0]) - box[0] / 2, q.y + Math.sin(t * 0.6 + i) * 0.1, q.z)); g.tick(0); return g; }
/** Hand lantern hanging from its ring at the origin. */
export function lantern(power = 6, dist = 8) {
  const g = new THREE.Group(), b = mat(0x8a5a24, { metalness: 0.6, roughness: 0.35, emissive: 0x3a1c04, rim: 0.7 }); mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 24), b, 0, -0.06, 0, g); mesh(new THREE.ConeGeometry(0.085, 0.06, 20), b, 0, -0.145, 0, g); mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.045, 20), b, 0, -0.355, 0, g); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.78; mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.17, 6), b, Math.cos(a) * 0.07, -0.255, Math.sin(a) * 0.07, g); } const gl = mesh(sph(0.066, 20, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.85, 0.25), transparent: true, opacity: 0.55, depthWrite: false }), 0, -0.255, 0, g); gl.scale.y = 1.2; gl.castShadow = false; const f = mesh(sph(0.024, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, 1.3) }), 0, -0.26, 0, g); f.scale.y = 1.9; f.castShadow = false; const h = glow(0xffa040, 1.1, 0.7); h.position.y = -0.255; g.add(h); const l = new THREE.PointLight(0xffb060, power, dist, 1.4); l.position.set(0.05, -0.15, 0.5); g.add(l); g.light = l; g.tick = (t) => { const k = 1 + Math.sin(t * 12) * 0.06 + Math.sin(t * 21) * 0.05; l.intensity = power * k; h.scale.setScalar(1.1 * k); f.scale.y = 1.9 * k; }; return g;
}
/** Forest floor with a steep pit (radius 1.5, depth 1.9) at the origin; ramp 0..1 digs a slope out of it towards +x. H(x, z) gives the height. */
export function pitLand({ grassC = 0x2f5a40, soil = 0x7a4c30, depth = 1.9, bump = 0.3 } = {}) {
  const N = 230, warp = (u) => 26 * (0.2 * u + 0.8 * u * u * u), g = new THREE.PlaneGeometry(2, 2, N, N); g.rotateX(-Math.PI / 2); const p = g.attributes.position, c = [], R = rng(9), A = new THREE.Color(grassC), S = new THREE.Color(soil), k = new THREE.Color(), nz = []; for (let i = 0; i < p.count; i++) { p.setX(i, warp(p.getX(i))); p.setZ(i, warp(p.getZ(i))); nz.push(R()); c.push(0, 0, 0); } let ramp = 0;
  const pit = (x, z) => { const a = Math.atan2(z, x), r = Math.hypot(x, z) / (1.5 + Math.sin(a * 3 + 1) * 0.07 + Math.sin(a * 7) * 0.04), h = -depth * (1 - ease((r - 0.86) / 0.2)), q = x > 0 ? -depth * clamp(1 - (x - 0.7) / 4.3) * (1 - ease((Math.abs(z) - 0.95) / 0.35)) * ramp : 0; return Math.min(h, q); }, H = (x, z) => { const d = Math.hypot(x, z); return pit(x, z) + (Math.sin(x * 0.7) * Math.cos(z * 0.6) + Math.sin(x * 1.4 + z) * 0.4) * bump * clamp((d - 5) / 6) + 0.1 * Math.exp(-Math.pow((d - 1.95) / 0.3, 2)) * (x > 0 && Math.abs(z) < 1.4 ? 1 - ramp : 1); };
  const m = mesh(g, mat(0xffffff, { vertexColors: true, roughness: 1, rim: 0, side: THREE.DoubleSide })); m.H = H; g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); m.dig = (v) => { ramp = v; const C = g.attributes.color; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = H(x, z), q = pit(x, z); p.setY(i, y + (q < -0.05 ? (nz[i] - 0.5) * 0.05 : 0)); const e = Math.max(clamp(-q * 4), Math.exp(-Math.pow((Math.hypot(x, z) - 1.85) / 0.4, 2)) * 0.8); k.copy(A).lerp(S, e).offsetHSL(0, 0, (nz[i] - 0.5) * 0.05 + (q < -0.1 ? Math.sin(y * 13) * 0.025 : 0)); C.setXYZ(i, k.r, k.g, k.b); } p.needsUpdate = C.needsUpdate = true; g.computeVertexNormals(); return m; }; return m.dig(0);
}
/** Village house facing +z with clay tile roof, painted walls and a double door. door(0 shut .. 1 open), light(0..1). */
export function hut({ wall = 0xc88a5a, paint = 0xf6ead0, doorC = 0x2f7a8a, w = 2.4, h = 1.75, d = 1.9, seed = 1 } = {}) {
  const g = new THREE.Group(), W = mat(wall, { roughness: 0.95 }), P = mat(paint, { roughness: 0.95, rim: 0 }), wd = mat(0x5a3a22), D = mat(doorC, { roughness: 0.6 }); mesh(new THREE.BoxGeometry(w, h, d), W, 0, h / 2, 0, g); mesh(new THREE.BoxGeometry(w + 0.5, 0.18, d + 0.7), mat(0xa06a44, { roughness: 1 }), 0, 0.02, 0.12, g); const gs = new THREE.Shape(); gs.moveTo(-d / 2, 0); gs.lineTo(d / 2, 0); gs.lineTo(0, 0.85); for (const s of [-1, 1]) { const e = mesh(new THREE.ShapeGeometry(gs), W.clone(), s * w / 2, h, 0, g); e.material.side = THREE.DoubleSide; e.rotation.y = Math.PI / 2; }
  const R = rng(seed), n = 17, rows = 7, tl = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.095, 0.105, 0.28, 10, 1, false), mat(0xffffff, { roughness: 0.9 }), n * rows * 2), o = new THREE.Object3D(), c = new THREE.Color(); let k = 0; const L = Math.hypot(d / 2 + 0.35, 0.98), an = Math.atan2(0.98, d / 2 + 0.35); for (const s of [-1, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { const u = (j + 0.5) / rows * L; o.position.set((i / (n - 1) - 0.5) * (w + 0.4), h + 0.9 - Math.sin(an) * u + 0.02, s * Math.cos(an) * u); o.rotation.set(s * (Math.PI / 2 - an) * 1 + (s > 0 ? 0 : 0), 0, 0); o.rotation.x = s * (Math.PI / 2 - an + 0.06); o.scale.setScalar(1); o.updateMatrix(); tl.setMatrixAt(k, o.matrix); tl.setColorAt(k++, c.set(0xb4532e).offsetHSL((R() - 0.5) * 0.03, 0, (R() - 0.5) * 0.1)); } tl.castShadow = tl.receiveShadow = true; g.add(tl); const rg = mesh(new THREE.CylinderGeometry(0.1, 0.1, w + 0.5, 12), mat(0x9a4426), 0, h + 0.93, 0, g); rg.rotation.z = Math.PI / 2;
  const z = d / 2 + 0.011; mesh(new THREE.BoxGeometry(w, 0.32, 0.01), P, 0, 0.27, z, g); for (let i = 0; i < 12; i++) { const t = mesh(new THREE.CircleGeometry(0.075, 3), mat(0xb8402a, { rim: 0 }), (i / 11 - 0.5) * (w - 0.24), 0.26, z + 0.008, g); t.rotation.z = Math.PI / 2 + (i % 2) * Math.PI; t.castShadow = false; } const inn = new THREE.MeshBasicMaterial({ color: 0xffa040 }), dx = -0.42; mesh(new THREE.PlaneGeometry(0.78, 1.32), inn, dx, 0.78, z + 0.004, g).castShadow = false; for (const [x, y, a, b] of [[dx, 1.48, 0.98, 0.1], [dx - 0.44, 0.78, 0.1, 1.4], [dx + 0.44, 0.78, 0.1, 1.4], [0.68, 1.38, 0.66, 0.07], [0.68, 0.76, 0.66, 0.07], [0.38, 1.07, 0.07, 0.62], [0.98, 1.07, 0.07, 0.62]]) mesh(new THREE.BoxGeometry(a, b, 0.1), wd, x, y, z + 0.02, g); mesh(new THREE.PlaneGeometry(0.56, 0.58), inn, 0.68, 1.07, z + 0.004, g).castShadow = false; for (const x of [0.58, 0.78]) mesh(new THREE.BoxGeometry(0.025, 0.58, 0.03), wd, x, 1.07, z + 0.02, g);
  const lv = [-1, 1].map((s) => { const q = new THREE.Group(); q.position.set(dx + s * 0.39, 0.78, z + 0.03); g.add(q); mesh(new THREE.BoxGeometry(0.385, 1.3, 0.04), D, -s * 0.193, 0, 0, q); for (const y of [-0.32, 0.32]) mesh(new THREE.BoxGeometry(0.25, 0.46, 0.02), mat(0xe8b040), -s * 0.193, y, 0.018, q).scale.set(1, 1, 0.8); return [s, q]; }); for (let i = 0; i < 7; i++) mesh(sph(0.045, 8, 6), mat(i % 2 ? 0xffb020 : 0xf0701a), dx + (i / 6 - 0.5) * 0.8, 1.42 - Math.sin(i / 6 * Math.PI) * 0.1, z + 0.09, g); g.door = (v) => { lv.forEach(([s, q]) => { q.rotation.y = s * v * 1.9; }); return g; }; const cc = new THREE.Color(0xffa040), c0 = new THREE.Color(0x0a1218); g.light = (v) => { inn.color.copy(c0).lerp(cc, v); return g; }; g.door(0).light(1); return g;
}
/** Burning torch, handle end at the origin, flame at y = 0.75. */
export function torch(light = 0) { const g = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.7, 10), mat(0x5a3820), 0, 0.33, 0, g); mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.12, 12), mat(0x2a1a12), 0, 0.68, 0, g); const f = fire(0.5, light); f.position.y = 0.7; g.add(f); g.tick = f.tick; return g; }

/** Scene shell with key, fill and rim lights. */
export function stage({ key = 0xffe0b0, keyI = 3, keyPos = [3, 5, 4], hemi = [0xbfd4ff, 0x6b4a30, 1.1], back = [0x9ab8ff, 1.4, [-3, 3, -4]], fog, shadow = 5 } = {}) {
  const s = new THREE.Scene(); const k = new THREE.DirectionalLight(key, keyI); k.position.set(...keyPos); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 0.1, far: 30 }); k.shadow.bias = -0.0006; k.shadow.normalBias = 0.02; k.shadow.radius = 4; s.add(k, k.target);
  const h = new THREE.HemisphereLight(...hemi); s.add(h); const b = new THREE.DirectionalLight(back[0], back[1]); b.position.set(...back[2]); s.add(b); if (fog) s.fog = new THREE.Fog(...fog); s.userData = { key: k, hemi: h, back: b }; return s;
}
