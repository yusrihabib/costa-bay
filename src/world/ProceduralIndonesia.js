import * as THREE from 'three';

/**
 * Procedural low-poly Indonesian cultural, coastal, culinary, and street assets
 * for items not present in PandhuWibowo/asia-3d-assets.
 * All units in meters, origin at ground (y=0), front facing +Z.
 */

export function createBannerTexture(title, subtitle, bg = '#d93829', accent = '#ffd43b') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = accent;
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(subtitle, 256, 118);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignTexture(title, lines, bg = '#1e293b', fg = '#f8fafc', accent = '#ebb038') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 300);
  ctx.fillStyle = accent;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 64);
  ctx.fillStyle = fg;
  ctx.font = '22px sans-serif';
  lines.forEach((ln, i) => ctx.fillText(ln, 256, 122 + i * 38));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Minangkabau Rumah Gadang (stylized curved gonjong roof + carved timber walls + stilts).
 */
export function buildRumahGadang() {
  const g = new THREE.Group();
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x5c3621, roughness: 0.85 });
  const woodAccent = new THREE.MeshStandardMaterial({ color: 0x9c2f24, roughness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a841, roughness: 0.55, metalness: 0.25 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2d3238, roughness: 0.65, metalness: 0.25 });

  // Stilts
  const stiltGeo = new THREE.CylinderGeometry(0.16, 0.19, 1.8, 6);
  for (let x = -4.2; x <= 4.2; x += 2.8) {
    for (let z = -2.2; z <= 2.2; z += 2.2) {
      const s = new THREE.Mesh(stiltGeo, woodDark);
      s.position.set(x, 0.9, z);
      s.castShadow = true;
      g.add(s);
    }
  }

  // Main raised body
  const body = new THREE.Mesh(new THREE.BoxGeometry(10.2, 3.0, 5.2), woodAccent);
  body.position.y = 3.2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Decorative gold horizontal trim & windows
  const trim = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.28, 5.4), goldMat);
  trim.position.y = 2.0;
  g.add(trim);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.35 });
  for (let x = -3.6; x <= 3.6; x += 2.4) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 0.12), winMat);
    w.position.set(x, 3.25, 2.62);
    g.add(w);
  }

  // Front entrance stairs
  const stair = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.6), woodDark);
  stair.position.set(0, 0.9, 3.2);
  g.add(stair);

  // Iconic multi-peak Gonjong roof
  const peakPositions = [-4.9, -2.5, 0, 2.5, 4.9];
  const peakHeights = [8.9, 7.6, 8.2, 7.6, 8.9];
  const spine = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.5, 5.8), roofMat);
  spine.position.y = 5.3;
  spine.castShadow = true;
  g.add(spine);

  peakPositions.forEach((px, i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9, peakHeights[i] - 4.7, 4), roofMat);
    cone.position.set(px, 4.7 + (peakHeights[i] - 4.7) * 0.5, 0);
    cone.rotation.y = Math.PI / 4;
    cone.rotation.z = px < 0 ? 0.16 : px > 0 ? -0.16 : 0;
    cone.scale.set(0.85, 1, 1.35);
    cone.castShadow = true;
    g.add(cone);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 4), goldMat);
    tip.position.set(px + (px < 0 ? -0.32 : px > 0 ? 0.32 : 0), peakHeights[i] + 0.15, 0);
    g.add(tip);
  });

  return g;
}

/**
 * Toraja Tongkonan (boat-shaped curved saddle roof + carved red/black/ochre facade).
 */
export function buildTongkonan() {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.88 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xa13226, roughness: 0.8 });
  const ochreMat = new THREE.MeshStandardMaterial({ color: 0xd9a743, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x453932, roughness: 0.85 });

  // Stilts
  const stiltGeo = new THREE.BoxGeometry(0.32, 2.2, 0.32);
  for (const x of [-1.8, 0, 1.8]) {
    for (const z of [-2.8, 0, 2.8]) {
      const s = new THREE.Mesh(stiltGeo, darkMat);
      s.position.set(x, 1.1, z);
      s.castShadow = true;
      g.add(s);
    }
  }
  // Central tall pole supporting curved front prow
  const poleF = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 6.2, 8), darkMat);
  poleF.position.set(0, 3.1, 4.9);
  g.add(poleF);

  // Body
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.5, 6.4), redMat);
  body.position.y = 3.4;
  body.castShadow = true;
  g.add(body);
  const band = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.45, 6.55), ochreMat);
  band.position.y = 2.6;
  g.add(band);

  // Curved boat-shaped roof segments
  const segCount = 7;
  for (let i = 0; i < segCount; i++) {
    const t = (i / (segCount - 1)) * 2 - 1; // -1..1
    const z = t * 4.5;
    const rise = t * t * 3.1;
    const seg = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.2, 4), roofMat);
    seg.position.set(0, 5.4 + rise, z);
    seg.rotation.y = Math.PI / 4;
    seg.rotation.x = t * 0.42;
    seg.scale.set(1.15, 1, 0.85);
    seg.castShadow = true;
    g.add(seg);
  }
  return g;
}

/**
 * Colorful Indonesian wooden fishing boat / kapal kayu.
 */
export function buildWoodenBoat(isLarge = false) {
  const g = new THREE.Group();
  const s = isLarge ? 1.75 : 1.0;
  const hullMat = new THREE.MeshStandardMaterial({ color: isLarge ? 0x265c85 : 0xd9483b, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: isLarge ? 0xf2c14e : 0x3fa3c4, roughness: 0.72 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5e3c, roughness: 0.85 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.9 * s, 0.9 * s, 5.8 * s), hullMat);
  hull.position.y = 0.45 * s;
  hull.castShadow = true;
  g.add(hull);

  // Bow & stern tapers
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.25 * s, 2.2 * s, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.0, 1, 0.55);
  bow.position.set(0, 0.55 * s, 3.85 * s);
  g.add(bow);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.65 * s, 0.14 * s, 5.2 * s), woodMat);
  deck.position.y = 0.92 * s;
  g.add(deck);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.2 * s, (isLarge ? 1.55 : 0.85) * s, 1.8 * s), trimMat);
  cabin.position.set(0, (isLarge ? 1.7 : 1.35) * s, -0.5 * s);
  cabin.castShadow = true;
  g.add(cabin);

  if (isLarge) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 6), woodMat);
    mast.position.set(0, 3.1, 1.2);
    g.add(mast);
  }
  return g;
}

/**
 * Fictional orange 3-wheeled Indonesian Bajaj with proper named wheels for steerPivot/spinPivot!
 */
export function buildBajaj() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xef6c20, roughness: 0.42, metalness: 0.25 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.52, roughness: 0.14, depthWrite: false });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.88 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.3, metalness: 0.65 });

  // Lower chassis
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.68, 2.35), bodyMat);
  base.position.set(0, 0.58, -0.05);
  base.castShadow = true;
  g.add(base);

  // Tapered front nose
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.65, 0.65), bodyMat);
  nose.position.set(0, 0.58, 1.15);
  nose.castShadow = true;
  g.add(nose);

  // Cabin canopy
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.82, 1.65), roofMat);
  cab.position.set(0, 1.32, -0.25);
  cab.castShadow = true;
  g.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.58, 0.1), glassMat);
  windshield.position.set(0, 1.24, 0.64);
  g.add(windshield);

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.14), chromeMat);
  bumper.position.set(0, 0.36, 1.48);
  g.add(bumper);

  // Three separate wheel meshes (named identically to asia-3d-assets so VehicleSystem rigs them automatically!)
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12);
  wheelGeo.rotateZ(Math.PI / 2);

  const wF = new THREE.Mesh(wheelGeo, tireMat);
  wF.name = 'wheel_front';
  wF.position.set(0, 0.28, 1.05);
  wF.castShadow = true;

  const wRL = new THREE.Mesh(wheelGeo, tireMat);
  wRL.name = 'wheel_left_rear';
  wRL.position.set(0.68, 0.28, -0.82);
  wRL.castShadow = true;

  const wRR = new THREE.Mesh(wheelGeo, tireMat);
  wRR.name = 'wheel_right_rear';
  wRR.position.set(-0.68, 0.28, -0.82);
  wRR.castShadow = true;

  g.add(wF, wRL, wRR);
  return g;
}

/**
 * Indonesian street food cart (Sate / Nasi Goreng / Martabak / Es Kelapa).
 */
export function buildStreetCart(title, subtitle, colorHex = 0x2563eb) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.62 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.75 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.9 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.92, 0.95), bodyMat);
  base.position.y = 0.84;
  base.castShadow = true;
  g.add(base);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.08, 1.05), roofMat);
  counter.position.y = 1.32;
  g.add(counter);

  // Corner poles + awning roof
  for (const x of [-0.9, 0.9]) {
    for (const z of [-0.42, 0.42]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 6), frameMat);
      p.position.set(x, 1.88, z);
      g.add(p);
    }
  }
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.12, 1.45), bodyMat);
  awning.position.y = 2.46;
  awning.castShadow = true;
  g.add(awning);

  // Front painted banner
  const tex = createBannerTexture(title, subtitle, '#' + colorHex.toString(16).padStart(6, '0'));
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.92, 0.56),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })
  );
  sign.position.set(0, 0.88, 0.49);
  g.add(sign);

  // Wheels
  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 10);
  wGeo.rotateZ(Math.PI / 2);
  const wL = new THREE.Mesh(wGeo, tireMat); wL.position.set(-0.65, 0.32, 0);
  const wR = new THREE.Mesh(wGeo, tireMat); wR.position.set(0.65, 0.32, 0);
  g.add(wL, wR);

  return g;
}

/**
 * Kampung clothesline (jemuran) with colorful swaying shirts.
 */
export function buildJemuran() {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.9 });
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 6), poleMat); p1.position.set(-1.6, 0.95, 0);
  const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.9, 6), poleMat); p2.position.set(1.6, 0.95, 0);
  const line = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.025, 0.025), poleMat); line.position.set(0, 1.75, 0);
  g.add(p1, p2, line);

  const colors = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981, 0xf97316];
  colors.forEach((c, i) => {
    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.56, 0.04),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 })
    );
    cloth.position.set(-1.1 + i * 0.55, 1.46, 0);
    g.add(cloth);
  });
  return g;
}

/**
 * Indonesian festival pennant / umbul-umbul (single flag mesh for instancing or direct placement).
 */
export function buildUmbulUmbul(colorHex = 0xdc2626) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.055, 4.8, 6),
    new THREE.MeshStandardMaterial({ color: 0xc29b61, roughness: 0.85 })
  );
  pole.position.y = 2.4;
  g.add(pole);

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 3.2, 0.58),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.8, side: THREE.DoubleSide })
  );
  flag.position.set(0, 3.05, 0.3);
  g.add(flag);
  return g;
}

/**
 * Indonesian cultural info signboard (Papan Info Taman Nusantara).
 */
export function buildInfoBoard(title, lines) {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.85 });
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), frameMat); p1.position.set(-1.05, 1.1, 0);
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), frameMat); p2.position.set(1.05, 1.1, 0);
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.45, 0.12), frameMat); board.position.set(0, 1.65, 0);
  const tex = createSignTexture(title, lines);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(2.18, 1.3),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
  );
  face.position.set(0, 1.65, 0.07);
  g.add(p1, p2, board, face);
  return g;
}

/**
 * Beach tikar mat with bright Indonesian coastal stripes.
 */
export function buildTikarMat(colorHex = 0xe11d48) {
  const g = new THREE.Group();
  const mat = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.04, 1.6),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.94 })
  );
  mat.position.y = 0.02;
  mat.receiveShadow = true;
  g.add(mat);
  return g;
}

/**
 * Painted yellow-black Indonesian speed bump (polisi tidur).
 */
export function buildSpeedBump(width = 11.8, depth = 1.6) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#1f2937';
    ctx.fillRect(i * 32, 0, 32, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.CylinderGeometry(depth * 0.5, depth * 0.5, width, 10, 1, false, 0, Math.PI);
  geo.rotateZ(Math.PI / 2);
  geo.scale(1, 0.12, 1);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  mesh.receiveShadow = true;
  return mesh;
}
