import * as THREE from 'three';
import {
  ROAD_COORDS as TH_ROAD_COORDS,
  ROAD_WIDTH as TH_ROAD_WIDTH,
  WORLD_LIMIT as TH_WORLD_LIMIT,
  getGroundHeight,
} from './TerrainHeight.js';

export const ROAD_COORDS = TH_ROAD_COORDS;
export const ROAD_WIDTH = TH_ROAD_WIDTH;
export const SIDEWALK_WIDTH = 3.5;
export const WORLD_LIMIT = TH_WORLD_LIMIT;

function createAsphaltTexture(horizontal = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#333942';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3600; i++) {
    const v = 46 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Indonesian road markings: crisp WHITE dashed centerline + white solid edge lines
  ctx.fillStyle = 'rgba(248,250,252,0.88)';
  if (!horizontal) {
    for (let y = 16; y < 512; y += 96) {
      ctx.fillRect(252, y, 8, 52);
    }
    ctx.fillStyle = 'rgba(245,247,250,0.72)';
    ctx.fillRect(14, 0, 6, 512);
    ctx.fillRect(492, 0, 6, 512);
  } else {
    for (let x = 16; x < 512; x += 96) {
      ctx.fillRect(x, 252, 52, 8);
    }
    ctx.fillStyle = 'rgba(245,247,250,0.72)';
    ctx.fillRect(0, 14, 512, 6);
    ctx.fillRect(0, 492, 512, 6);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createIntersectionTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#313740';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1800; i++) {
    const v = 45 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  ctx.fillStyle = 'rgba(250,248,242,0.88)';
  for (let i = 0; i < 7; i++) {
    const p = 66 + i * 58;
    ctx.fillRect(p, 16, 30, 54);
    ctx.fillRect(p, 442, 30, 54);
    ctx.fillRect(16, p, 54, 30);
    ctx.fillRect(442, p, 54, 30);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSidewalkTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7dbc6';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(135,118,96,0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CityBuilder {
  constructor(scene, assets, sky = null) {
    this.scene = scene;
    this.assets = assets;
    this.sky = sky;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.colliders = []; // { minX, maxX, minZ, maxZ }
    this.poleColliders = []; // { x, z, r }
    this.speedBumps = []; // { x, z, hw, hd, alongX }
    this.mapBuildings = []; // for radar
    this.doors = []; // { id, name, subtitle, x, z, returnX, returnZ, returnYaw, mesh }
    this.beaconMeshes = [];
    this.districts = [
      { name: 'SUNSET VILLAS', minX: -110, maxX: -28, minZ: 28, maxZ: 115 },
      { name: 'PALMA BEACHFRONT', minX: -28, maxX: 28, minZ: 28, maxZ: 115 },
      { name: 'MARINA STRIP', minX: 28, maxX: 110, minZ: 28, maxZ: 115 },
      { name: 'CENTRAL PLAZA', minX: -28, maxX: 28, minZ: -28, maxZ: 28 },
      { name: 'DOWNTOWN COSTA', minX: -110, maxX: 110, minZ: -110, maxZ: -28 },
    ];
  }

  getDistrictAt(x, z) {
    for (const d of this.districts) {
      if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) return d.name;
    }
    return 'COSTA BAY';
  }

  build() {
    this.buildTerrainAndBeach();
    this.buildRoadNetwork();
    this.buildBlocksAndBuildings();
    this.buildCentralPlaza();
    this.buildInstancedProps();
    this.buildCoastalHills();
    return {
      root: this.root,
      colliders: this.colliders,
      poleColliders: this.poleColliders,
      speedBumps: this.speedBumps,
      mapBuildings: this.mapBuildings,
      doors: this.doors,
    };
  }

  buildTerrainAndBeach() {
    const baseGeo = new THREE.PlaneGeometry(280, 214);
    baseGeo.rotateX(-Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x6ea85c, roughness: 0.92 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(0, -0.04, -10);
    base.receiveShadow = true;
    this.root.add(base);

    // Sloped southern sand beach descending cleanly into ocean around z=110
    const beachGeo = new THREE.PlaneGeometry(370, 24, 1, 12);
    beachGeo.rotateX(-Math.PI / 2);
    const pos = beachGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const wz = pos.getZ(i) + 108.6;
      pos.setY(i, getGroundHeight(lx, Math.max(96.7, wz)));
    }
    beachGeo.computeVertexNormals();
    const beachMat = new THREE.MeshStandardMaterial({ color: 0xf4d8a1, roughness: 0.88 });
    const beach = new THREE.Mesh(beachGeo, beachMat);
    beach.position.set(0, 0, 108.6);
    beach.receiveShadow = true;
    this.root.add(beach);

    // Boardwalk top at exact y = 0.19
    const walkGeo = new THREE.BoxGeometry(208, 0.24, 5.6);
    const walkMat = new THREE.MeshStandardMaterial({ color: 0xdfb07a, roughness: 0.82 });
    const walk = new THREE.Mesh(walkGeo, walkMat);
    walk.position.set(0, 0.07, 93.8);
    walk.receiveShadow = true;
    this.root.add(walk);
  }

  buildRoadNetwork() {
    const segVTex = createAsphaltTexture(false);
    segVTex.repeat.set(1, 3.2);
    const segHTex = createAsphaltTexture(true);
    segHTex.repeat.set(3.2, 1);

    const interTex = createIntersectionTexture();
    const sidewalkTex = createSidewalkTexture();

    const segLen = 56 - ROAD_WIDTH; // 43m between intersection edges
    const interMat = new THREE.MeshStandardMaterial({ map: interTex, roughness: 0.86 });

    const interGeo = new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_WIDTH);
    interGeo.rotateX(-Math.PI / 2);
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        const m = new THREE.Mesh(interGeo, interMat);
        m.position.set(rx, 0.015, rz);
        m.receiveShadow = true;
        this.root.add(m);
      }
    }

    const segVMat = new THREE.MeshStandardMaterial({ map: segVTex, roughness: 0.85 });
    const segVGeo = new THREE.PlaneGeometry(ROAD_WIDTH, segLen);
    segVGeo.rotateX(-Math.PI / 2);

    const segHMat = new THREE.MeshStandardMaterial({ map: segHTex, roughness: 0.85 });
    const segHGeo = new THREE.PlaneGeometry(segLen, ROAD_WIDTH);
    segHGeo.rotateX(-Math.PI / 2);

    const midCoords = [-56, 0, 56];
    for (const rx of ROAD_COORDS) {
      for (const mz of midCoords) {
        const m = new THREE.Mesh(segVGeo, segVMat);
        m.position.set(rx, 0.012, mz);
        m.receiveShadow = true;
        this.root.add(m);
      }
    }
    for (const rz of ROAD_COORDS) {
      for (const mx of midCoords) {
        const m = new THREE.Mesh(segHGeo, segHMat);
        m.position.set(mx, 0.012, rz);
        m.receiveShadow = true;
        this.root.add(m);
      }
    }

    const blockSpan = 56 - ROAD_WIDTH;
    const padTex = sidewalkTex.clone();
    padTex.needsUpdate = true;
    padTex.repeat.set(10, 10);
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.88 });
    const padGeo = new THREE.BoxGeometry(blockSpan, 0.22, blockSpan);

    for (const bx of midCoords) {
      for (const bz of midCoords) {
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.set(bx, 0.07, bz);
        pad.receiveShadow = true;
        this.root.add(pad);
      }
    }
  }

  applyCoastalPalette(root, palette) {
    if (!palette) return;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const next = mats.map((orig) => {
        if (!orig || !orig.isMeshStandardMaterial) return orig;
        const m = orig.clone();
        const n = (m.name || '').toLowerCase();
        if (n === 'main' && palette.wall) {
          m.color.setHex(palette.wall);
          m.roughness = 0.78;
        } else if (n === 'bricks' && palette.accent) {
          m.color.setHex(palette.accent);
          m.roughness = 0.82;
        } else if ((n === 'roofbricks' || n === 'dark') && palette.trim) {
          m.color.setHex(palette.trim);
          m.roughness = 0.72;
        } else if (n === 'white') {
          m.color.setHex(0xfbf6ee);
          m.roughness = 0.65;
        } else if (n === 'glass' || n === 'windows') {
          m.color.setHex(palette.glass || 0x4ea3c8);
          m.roughness = 0.16;
          m.metalness = 0.35;
        } else if (n === 'light') {
          m.color.setHex(0xffdf9e);
          m.emissive.setHex(0xffb85c);
          m.emissiveIntensity = 0.35;
        }
        return m;
      });
      obj.material = Array.isArray(obj.material) ? next : next[0];
    });
  }

  placeBuilding(key, x, z, { targetHeight, rotY = 0, label = '', door = null, radarColor = '#d4a872', palette = null } = {}) {
    const raw = this.assets.cloneStatic(key);
    this.applyCoastalPalette(raw, palette);
    const fitted = this.assets.fitModel(raw, { targetHeight, rotY });
    fitted.position.set(x, 0.18, z);
    this.root.add(fitted);

    // Compute accurate AABB collider
    fitted.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(fitted);
    const shrink = 0.25;
    const col = {
      minX: box.min.x + shrink,
      maxX: box.max.x - shrink,
      minZ: box.min.z + shrink,
      maxZ: box.max.z - shrink,
    };
    this.colliders.push(col);
    this.mapBuildings.push({
      x: (col.minX + col.maxX) * 0.5,
      z: (col.minZ + col.maxZ) * 0.5,
      w: col.maxX - col.minX,
      d: col.maxZ - col.minZ,
      color: radarColor,
      label,
    });

    if (door) {
      const dx = x + door.offsetX;
      const dz = z + door.offsetZ;
      const beacon = this.createDoorBeacon(dx, dz, door.color || 0x38bdf8);
      this.root.add(beacon);
      this.beaconMeshes.push(beacon);
      this.doors.push({
        id: door.id,
        name: door.name,
        subtitle: door.subtitle,
        x: dx,
        z: dz,
        returnX: dx + (door.returnOffsetX || 0),
        returnZ: dz + (door.returnOffsetZ || 2.2),
        returnYaw: door.returnYaw || 0,
        mesh: beacon,
      });
    }
  }

  createDoorBeacon(x, z, colorHex) {
    const g = new THREE.Group();
    g.position.set(x, 0.22, z);
    const ringGeo = new THREE.TorusGeometry(1.05, 0.09, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: colorHex });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    g.add(ring);

    const cylGeo = new THREE.CylinderGeometry(0.95, 0.95, 1.9, 20, 1, true);
    const cylMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cyl = new THREE.Mesh(cylGeo, cylMat);
    cyl.position.y = 0.95;
    g.add(cyl);
    return g;
  }

  buildBlocksAndBuildings() {
    // Curated Vice City / Los Santos Tropical Golden-Hour Palettes
    const P = {
      creamVilla: { wall: 0xf4e4cb, accent: 0xdfb98a, trim: 0xc85e3d, glass: 0x4fa8cc },
      coralCafe:  { wall: 0xf09d78, accent: 0xf5d4b0, trim: 0x5c3e32, glass: 0x59b8d4 },
      seaMarket:  { wall: 0x7bcbb9, accent: 0xebe4d4, trim: 0x2f6b64, glass: 0x4ea3c2 },
      peachHotel: { wall: 0xf2b59b, accent: 0xf5dfc3, trim: 0x8f4e45, glass: 0x4ca6cc },
      ochreApt:   { wall: 0xebc682, accent: 0xd9a166, trim: 0x6b4e38, glass: 0x4a9bc2 },
      skyApt:     { wall: 0x93c5de, accent: 0xeaf0f2, trim: 0x3b637d, glass: 0x3f88b5 },
      ivoryTower: { wall: 0xebe2d2, accent: 0xd4c3ab, trim: 0x4e5d6c, glass: 0x3f8fb8 },
      coastalHi:  { wall: 0xdfe7eb, accent: 0xbacbd6, trim: 0x365066, glass: 0x3a84b0 },
    };

    // 1. SUNSET VILLAS (-56, +56): Safehouse + Coastal Villas
    this.placeBuilding('safehouse', -62, 62, {
      targetHeight: 8.6,
      rotY: 0,
      label: 'Safehouse',
      radarColor: '#4cc9f0',
      palette: P.creamVilla,
      door: {
        id: 'safehouse',
        name: 'SAFEHOUSE',
        subtitle: 'Rumah & Garasi Sunset Villas',
        offsetX: 0,
        offsetZ: 6.4,
        returnOffsetX: 0,
        returnOffsetZ: 1.8,
        returnYaw: 0,
        color: 0x38bdf8,
      },
    });
    this.placeBuilding('house_round', -46, 46, { targetHeight: 7.4, rotY: Math.PI / 2, radarColor: '#e5b887', palette: P.peachHotel });
    this.placeBuilding('apt_balcony', -65, 44, { targetHeight: 11.5, rotY: 0, radarColor: '#dfad7d', palette: P.ochreApt });

    // 2. PALMA BEACHFRONT (0, +56): Café Palma + Boutique Hotel
    this.placeBuilding('cafe', -8, 63, {
      targetHeight: 8.2,
      rotY: 0,
      label: 'Café Palma',
      radarColor: '#f59e0b',
      palette: P.coralCafe,
      door: {
        id: 'cafe',
        name: 'CAFÉ PALMA',
        subtitle: 'Kopi Tropis & Info Kota',
        offsetX: 0,
        offsetZ: 6.2,
        returnOffsetX: 0,
        returnOffsetZ: 1.8,
        returnYaw: 0,
        color: 0xf59e0b,
      },
    });
    this.placeBuilding('hotel_3f', 9, 55, { targetHeight: 15.8, rotY: 0, label: 'Palma Hotel', radarColor: '#e6b17e', palette: P.peachHotel });
    this.placeBuilding('house_round', -9, 44, { targetHeight: 7.2, rotY: Math.PI, radarColor: '#d9a474', palette: P.creamVilla });

    // 3. MARINA STRIP (+56, +56): Apartments & Marina Depot
    this.placeBuilding('apt_balcony', 46, 61, { targetHeight: 12.2, rotY: 0, radarColor: '#d4a373', palette: P.skyApt });
    this.placeBuilding('market', 65, 58, { targetHeight: 10.6, rotY: -Math.PI / 2, radarColor: '#e0a96d', palette: P.ochreApt });
    this.placeBuilding('hotel_3f', 56, 42, { targetHeight: 15.2, rotY: Math.PI, radarColor: '#cf9d6f', palette: P.creamVilla });

    // 4. CENTRAL PLAZA (0, 0): Coastal Market on North side
    this.placeBuilding('market', 0, -10, {
      targetHeight: 11.0,
      rotY: 0,
      label: 'Coastal Market',
      radarColor: '#34d399',
      palette: P.seaMarket,
      door: {
        id: 'market',
        name: 'COASTAL MARKET',
        subtitle: 'Toko & Kontrak Pengiriman',
        offsetX: 0,
        offsetZ: 6.8,
        returnOffsetX: 0,
        returnOffsetZ: 2.0,
        returnYaw: 0,
        color: 0x34d399,
      },
    });

    // 5. WEST MIDTOWN (-56, 0)
    this.placeBuilding('hotel_3f', -65, -8, { targetHeight: 16.0, rotY: Math.PI / 2, radarColor: '#d8a676', palette: P.coralCafe });
    this.placeBuilding('apt_balcony', -46, -9, { targetHeight: 12.0, rotY: 0, radarColor: '#cca077', palette: P.creamVilla });
    this.placeBuilding('cafe', -46, 9, { targetHeight: 8.5, rotY: Math.PI / 2, radarColor: '#e2b37c', palette: P.seaMarket });
    this.placeBuilding('house_round', -65, 9, { targetHeight: 7.5, rotY: 0, radarColor: '#d4aa80', palette: P.ochreApt });

    // 6. EAST MIDTOWN (+56, 0)
    this.placeBuilding('tower_4f', 48, -8, { targetHeight: 19.5, rotY: 0, radarColor: '#c9a37e', palette: P.ivoryTower });
    this.placeBuilding('apt_balcony', 65, 8, { targetHeight: 12.5, rotY: -Math.PI / 2, radarColor: '#d9aa78', palette: P.peachHotel });
    this.placeBuilding('hotel_3f', 47, 9, { targetHeight: 14.8, rotY: Math.PI / 2, radarColor: '#cfa279', palette: P.skyApt });

    // 7. DOWNTOWN SKYLINE (-56, -56), (0, -56), (+56, -56)
    this.placeBuilding('highrise_6f', -64, -62, { targetHeight: 28.0, rotY: 0, radarColor: '#b99c80', palette: P.coastalHi });
    this.placeBuilding('tower_4f', -46, -48, { targetHeight: 20.5, rotY: Math.PI / 2, radarColor: '#c7a483', palette: P.ivoryTower });

    this.placeBuilding('highrise_6f', -8, -62, { targetHeight: 31.0, rotY: Math.PI / 2, label: 'Costa Tower', radarColor: '#b4977a', palette: P.ivoryTower });
    this.placeBuilding('tower_4f', 10, -52, { targetHeight: 22.0, rotY: 0, radarColor: '#c5a282', palette: P.skyApt });
    this.placeBuilding('apt_balcony', -10, -44, { targetHeight: 12.8, rotY: 0, radarColor: '#d4aa7c', palette: P.ochreApt });

    this.placeBuilding('highrise_6f', 62, -62, { targetHeight: 27.0, rotY: -Math.PI / 2, radarColor: '#b99c80', palette: P.coastalHi });
    this.placeBuilding('hotel_3f', 46, -48, { targetHeight: 16.5, rotY: 0, radarColor: '#d2a57a', palette: P.peachHotel });
  }

  buildCentralPlaza() {
    // Lush park lawn in southern half of Central Plaza (0, +8)
    const lawnGeo = new THREE.BoxGeometry(34, 0.14, 18);
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x5ca84f, roughness: 0.9 });
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.position.set(0, 0.2, 8);
    lawn.receiveShadow = true;
    this.root.add(lawn);

    // Fountain basin in the center of the park
    const basinGeo = new THREE.CylinderGeometry(3.4, 3.7, 0.65, 24);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe6dbc8, roughness: 0.78 });
    const basin = new THREE.Mesh(basinGeo, stoneMat);
    basin.position.set(0, 0.55, 8);
    basin.castShadow = true;
    basin.receiveShadow = true;
    this.root.add(basin);

    const waterGeo = new THREE.CylinderGeometry(2.9, 2.9, 0.15, 24);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x35c9cf, roughness: 0.12, metalness: 0.15 });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(0, 0.85, 8);
    this.root.add(water);

    const spireGeo = new THREE.CylinderGeometry(0.45, 0.7, 2.2, 12);
    const spire = new THREE.Mesh(spireGeo, stoneMat);
    spire.position.set(0, 1.5, 8);
    spire.castShadow = true;
    this.root.add(spire);

    this.colliders.push({ minX: -3.5, maxX: 3.5, minZ: 4.5, maxZ: 11.5 });
  }

  /**
   * Builds GPU-instanced versions of any static GLB for minimal draw calls on mobile!
   */
  addInstancedModel(key, transforms, targetHeight) {
    if (!transforms.length) return;
    const raw = this.assets.cloneStatic(key);
    const fitted = this.assets.fitModel(raw, { targetHeight });
    fitted.updateMatrixWorld(true);

    const dummy = new THREE.Object3D();
    const partMatrix = new THREE.Matrix4();

    fitted.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const inst = new THREE.InstancedMesh(obj.geometry, mat, transforms.length);
      inst.castShadow = true;
      inst.receiveShadow = true;

      for (let i = 0; i < transforms.length; i++) {
        const t = transforms[i];
        dummy.position.set(t.x, t.y ?? 0.18, t.z);
        dummy.rotation.set(0, t.rotY || 0, 0);
        const sc = t.scale || 1;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        partMatrix.multiplyMatrices(dummy.matrix, obj.matrixWorld);
        inst.setMatrixAt(i, partMatrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.root.add(inst);
    });
  }

  buildInstancedProps() {
    const palms1 = [], palms2 = [], palms3 = [], trees = [], bushes = [], lights = [], traffic = [];

    // Iconic palm-lined Palma Beachfront Boardwalk!
    for (let x = -96; x <= 96; x += 12) {
      const target = Math.abs(x) % 24 === 0 ? palms1 : Math.abs(x) % 36 === 0 ? palms2 : palms3;
      target.push({ x, y: 0.12, z: 97.5 + (x % 3) * 0.5, rotY: x * 0.7, scale: 0.92 + (Math.abs(x) % 5) * 0.05 });
    }

    // Palm trees along main avenue corners
    for (const bx of [-56, 0, 56]) {
      for (const bz of [-56, 0, 56]) {
        const corners = [
          [bx - 19.5, bz - 19.5], [bx + 19.5, bz - 19.5],
          [bx - 19.5, bz + 19.5], [bx + 19.5, bz + 19.5],
        ];
        corners.forEach(([cx, cz], idx) => {
          const pArr = idx % 3 === 0 ? palms1 : idx % 3 === 1 ? palms2 : palms3;
          pArr.push({ x: cx, y: 0.18, z: cz, rotY: cx + cz, scale: 0.88 + (idx * 0.05) });
          bushes.push({ x: cx + (idx % 2 ? -1.4 : 1.4), y: 0.18, z: cz, rotY: idx * 1.2, scale: 0.9 });
        });
      }
    }

    // Lush trees inside Central Park Plaza
    const parkTrees = [
      [-13, 3], [13, 3], [-13, 13], [13, 13], [-7, 15], [7, 15],
    ];
    for (const [tx, tz] of parkTrees) {
      trees.push({ x: tx, y: 0.24, z: tz, rotY: tx * 0.5, scale: 1.0 });
      bushes.push({ x: tx + 1.5, y: 0.24, z: tz - 0.8, rotY: tz, scale: 0.85 });
    }

    // Streetlights lining the avenues (with lightweight sprite halos for night!)
    for (const rx of ROAD_COORDS) {
      for (const z of [-66, -46, -10, 10, 46, 66]) {
        lights.push({ x: rx + 7.4, y: 0.18, z, rotY: -Math.PI / 2, scale: 1.0 });
        this.poleColliders.push({ x: rx + 7.4, z, r: 0.36 });
        if (this.sky) this.sky.addLampHalo(rx + 6.4, 5.9, z, 4.4, 0xffd288);
      }
    }
    for (const rz of ROAD_COORDS) {
      for (const x of [-66, -46, -10, 10, 46, 66]) {
        lights.push({ x, y: 0.18, z: rz + 7.4, rotY: 0, scale: 1.0 });
        this.poleColliders.push({ x, z: rz + 7.4, r: 0.36 });
        if (this.sky) this.sky.addLampHalo(x, 5.9, rz + 6.4, 4.4, 0xffd288);
      }
    }

    // Traffic lights at the 4 central intersections
    for (const ix of [-28, 28]) {
      for (const iz of [-28, 28]) {
        traffic.push({ x: ix + 7.2, y: 0.18, z: iz + 7.2, rotY: -Math.PI / 2, scale: 1.0 });
        this.poleColliders.push({ x: ix + 7.2, z: iz + 7.2, r: 0.42 });
        traffic.push({ x: ix - 7.2, y: 0.18, z: iz - 7.2, rotY: Math.PI / 2, scale: 1.0 });
        this.poleColliders.push({ x: ix - 7.2, z: iz - 7.2, r: 0.42 });
      }
    }

    this.addInstancedModel('palm_1', palms1, 8.8);
    this.addInstancedModel('palm_2', palms2, 8.2);
    this.addInstancedModel('palm_3', palms3, 7.6);
    this.addInstancedModel('tree_1', trees, 6.2);
    this.addInstancedModel('bush_1', bushes, 1.35);
    this.addInstancedModel('streetlight', lights, 6.4);
    this.addInstancedModel('trafficlight', traffic, 4.8);
  }

  buildCoastalHills() {
    // Low-poly sunlit tropical hills framing the north, west, and east horizon
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x5c9b52, roughness: 0.94, flatShading: true });
    const hills = [
      [-155, -135, 65, 36, 48], [-55, -150, 75, 44, 52], [55, -148, 80, 48, 55], [155, -130, 68, 34, 48],
      [-165, -35, 50, 26, 65], [-162, 45, 45, 20, 55],
      [165, -30, 52, 28, 65], [162, 45, 46, 21, 52],
    ];
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);
    for (const [x, z, rx, h, rz] of hills) {
      const m = new THREE.Mesh(coneGeo, hillMat);
      m.position.set(x, h * 0.45, z);
      m.scale.set(rx, h, rz);
      m.rotation.y = x * 0.1;
      this.root.add(m);
    }
  }

  update(elapsed) {
    for (const b of this.beaconMeshes) {
      b.position.y = 0.22 + Math.sin(elapsed * 3.0) * 0.08;
      b.rotation.y = elapsed * 0.9;
    }
  }
}
