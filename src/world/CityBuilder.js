import * as THREE from 'three';
import {
  ROAD_COORDS as TH_ROAD_COORDS,
  ROAD_WIDTH as TH_ROAD_WIDTH,
  WORLD_LIMIT as TH_WORLD_LIMIT,
  getGroundHeight,
} from './TerrainHeight.js';
import {
  buildRumahGadang,
  buildTongkonan,
  buildWoodenBoat,
  buildStreetCart,
  buildJemuran,
  buildUmbulUmbul,
  buildInfoBoard,
  buildTikarMat,
  buildSpeedBump,
  createBannerTexture,
} from './ProceduralIndonesia.js';

export const ROAD_COORDS = TH_ROAD_COORDS;
export const ROAD_WIDTH = TH_ROAD_WIDTH;
export const SIDEWALK_WIDTH = 3.5;
export const WORLD_LIMIT = TH_WORLD_LIMIT;

function createAsphaltTexture(horizontal = false) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#30363e';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const v = 42 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Indonesian white dashed centerline & solid white edge lines
  ctx.fillStyle = 'rgba(248,250,252,0.88)';
  if (!horizontal) {
    for (let y = 16; y < 512; y += 96) ctx.fillRect(252, y, 8, 52);
    ctx.fillStyle = 'rgba(245,247,250,0.72)';
    ctx.fillRect(14, 0, 6, 512);
    ctx.fillRect(492, 0, 6, 512);
  } else {
    for (let x = 16; x < 512; x += 96) ctx.fillRect(x, 252, 52, 8);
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
  ctx.fillStyle = '#2e343c';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    const v = 42 + Math.floor(Math.random() * 18);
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
  ctx.fillStyle = '#d8cdba';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(110,98,82,0.22)';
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
  constructor(scene, assets, sky = null, effects = null) {
    this.scene = scene;
    this.assets = assets;
    this.sky = sky;
    this.effects = effects;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.colliders = [];
    this.poleColliders = [];
    this.speedBumps = [];
    this.safeZones = []; // Masjid Al-Ikhlas safe zone (no chase, no crime, no vehicles!)
    this.mapBuildings = [];
    this.doors = [];
    this.pois = []; // Big Map & GPS markers
    this.serviceZones = []; // Bengkel, SPBU, Kuliner, Info Boards
    this.haltes = []; // Angkot mission bus stops
    this.beaconMeshes = [];
    this.nightStalls = []; // Pecel lele opens 16:00-02:00
    this.grillSmokeTimer = 0;
    this.populatedBundles = new Set();

    this.districts = [
      { name: 'KAMPUNG MELATI', minX: -110, maxX: -28, minZ: 28, maxZ: 115 },
      { name: 'PANTAI PALMA', minX: -28, maxX: 28, minZ: 28, maxZ: 120 },
      { name: 'PELABUHAN BAHARI', minX: 28, maxX: 115, minZ: 28, maxZ: 120 },
      { name: 'TAMAN NUSANTARA', minX: -110, maxX: -28, minZ: -28, maxZ: 28 },
      { name: 'ALUN-ALUN', minX: -28, maxX: 28, minZ: -28, maxZ: 28 },
      { name: 'PUSAT KOTA', minX: -110, maxX: 115, minZ: -110, maxZ: 28 },
    ];
  }

  getDistrictAt(x, z) {
    for (let i = 0; i < this.districts.length; i++) {
      const d = this.districts[i];
      if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) return d.name;
    }
    return 'COSTA BAY';
  }

  isInSafeZone(x, z) {
    for (let i = 0; i < this.safeZones.length; i++) {
      const s = this.safeZones[i];
      if (Math.hypot(x - s.x, z - s.z) <= s.r) return s;
    }
    return null;
  }

  build() {
    this.buildTerrainAndBeach();
    this.buildRoadNetwork();
    this.buildDrainageAndSpeedBumps();
    this.buildKampungMelati();
    this.buildPantaiPalma();
    this.buildPelabuhanBahari();
    this.buildAlunAlunCore();
    this.buildPusatKota();
    this.buildTamanNusantaraCore();
    this.buildStreetInfra();
    this.buildInstancedFoliage();
    this.buildDistantLandmarks();

    return {
      root: this.root,
      colliders: this.colliders,
      poleColliders: this.poleColliders,
      speedBumps: this.speedBumps,
      safeZones: this.safeZones,
      mapBuildings: this.mapBuildings,
      doors: this.doors,
      pois: this.pois,
      serviceZones: this.serviceZones,
      haltes: this.haltes,
    };
  }

  /**
   * Adds lazy-loaded district props after startup so initial core download stays <= 12 MB!
   */
  populateDistrict(bundleName) {
    if (this.populatedBundles.has(bundleName)) return;
    this.populatedBundles.add(bundleName);

    if (bundleName === 'alun_alun') {
      // Pecel Lele Tent (opens 16:00-02:00!)
      const tentGroup = new THREE.Group();
      const tent = this.placeAsia('pecel_lele_tent', -9.5, 4.5, { rotY: Math.PI / 2, solid: true, parent: tentGroup, label: 'Tenda Pecel Lele' });
      const banner = this.placeAsia('pecel_lele_banner', -9.5, 8.3, { rotY: 0, parent: tentGroup });
      // Custom fictional spanduk Bu Sri mounted cleanly on tent front
      const spTex = createBannerTexture('PECEL LELE BU SRI', 'LAMONGAN ASLI · SAMBAL TERASI', '#c92a2a', '#ffd43b');
      const sp = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 1.15),
        new THREE.MeshBasicMaterial({ map: spTex, side: THREE.DoubleSide })
      );
      sp.position.set(-9.5, 2.75, 6.85);
      tentGroup.add(sp);
      if (this.sky) {
        this.sky.addLampHalo(-9.5, 2.5, 4.5, 5.2, 0xffcc70);
        this.sky.addLampHalo(-7.5, 2.4, 6.2, 3.8, 0xffd890);
      }
      this.root.add(tentGroup);
      this.nightStalls.push({ group: tentGroup, grillX: -8.5, grillZ: 4.5 });

      // Bakso carved stall + cart + delman display + gamelan
      this.placeAsia('bakso_stall_carved', 9.5, 4.5, { rotY: -Math.PI / 2, solid: true, label: 'Warung Bakso' });
      this.placeAsia('bakso_cart_aluminium', 6.5, 13.5, { rotY: Math.PI * 0.85, solid: true });
      this.placeAsia('delman', -12.5, 14.5, { rotY: 0.45, solid: true, label: 'Delman Hias' });
      this.placeAsia('gamelan_set', 10.5, -13.5, { rotY: -0.3, solid: true });

      // Pasar Rakyat stalls around north Alun-Alun
      const stallPos = [[-13, -15], [-7, -15], [7, -15], [13, -15]];
      stallPos.forEach(([sx, sz], i) => {
        this.placeAsia('market_stall', sx, sz, { rotY: i < 2 ? 0.1 : -0.1, solid: true });
      });
    }

    if (bundleName === 'nusantara') {
      this.placeAsia('joglo', -62, -9.5, { rotY: 0, solid: true, label: 'Joglo Jawa', radarColor: '#d9a743' });
      this.placeAsia('borobudur_stupa', -44.5, -10.5, { rotY: 0, solid: true, label: 'Stupa Borobudur' });
      this.placeAsia('borobudur_stupa_open', -44.5, -5.0, { rotY: 0.4, solid: true });
      this.placeAsia('gamelan_set', -62, -0.5, { rotY: 0, solid: true });
    }

    if (bundleName === 'extras_vehicles') {
      // Pedestrian bridge spanning X over Jalan Barat (X = -28) at Z = -4 (clear of all buildings!)
      this.placeAsia('pedestrian_bridge', -28, -4, { rotY: 0, solid: false, label: 'Jembatan Penyeberangan' });
    }
  }

  placeAsia(key, x, z, { rotY = 0, solid = false, label = '', radarColor = '#c8a97e', door = null, parent = null, yOverride = null } = {}) {
    if (!this.assets.has(key)) return null;
    const raw = this.assets.cloneStatic(key);
    const wrapped = this.assets.fitModel(raw, { isAsia: true, rotY });
    const y = yOverride !== null ? yOverride : getGroundHeight(x, z, this.speedBumps);
    wrapped.position.set(x, y, z);
    (parent || this.root).add(wrapped);

    if (solid) {
      wrapped.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrapped);
      const shrink = 0.22;
      const col = {
        minX: box.min.x + shrink,
        maxX: box.max.x - shrink,
        minZ: box.min.z + shrink,
        maxZ: box.max.z - shrink,
      };
      this.colliders.push(col);
      if (label) {
        this.mapBuildings.push({
          x: (col.minX + col.maxX) * 0.5,
          z: (col.minZ + col.maxZ) * 0.5,
          w: Math.max(2, col.maxX - col.minX),
          d: Math.max(2, col.maxZ - col.minZ),
          color: radarColor,
          label,
        });
      }
    }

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
        returnZ: dz + (door.returnOffsetZ || 2.1),
        returnYaw: door.returnYaw || 0,
        mesh: beacon,
      });
    }
    return wrapped;
  }

  placeProcedural(obj, x, z, { rotY = 0, solid = false, label = '', radarColor = '#c8a97e', yOverride = null } = {}) {
    obj.rotation.y = rotY;
    const y = yOverride !== null ? yOverride : getGroundHeight(x, z, this.speedBumps);
    obj.position.set(x, y, z);
    this.root.add(obj);
    if (solid) {
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const col = {
        minX: box.min.x + 0.2,
        maxX: box.max.x - 0.2,
        minZ: box.min.z + 0.2,
        maxZ: box.max.z - 0.2,
      };
      this.colliders.push(col);
      if (label) {
        this.mapBuildings.push({
          x: (col.minX + col.maxX) * 0.5,
          z: (col.minZ + col.maxZ) * 0.5,
          w: Math.max(2, col.maxX - col.minX),
          d: Math.max(2, col.maxZ - col.minZ),
          color: radarColor,
          label,
        });
      }
    }
    return obj;
  }

  createDoorBeacon(x, z, colorHex) {
    const g = new THREE.Group();
    const gy = getGroundHeight(x, z, this.speedBumps);
    g.position.set(x, gy + 0.04, z);
    const ringGeo = new THREE.TorusGeometry(0.95, 0.08, 10, 24);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: colorHex }));
    g.add(ring);

    const cylGeo = new THREE.CylinderGeometry(0.88, 0.88, 1.75, 18, 1, true);
    const cyl = new THREE.Mesh(cylGeo, new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    cyl.position.y = 0.88;
    g.add(cyl);
    g.userData.baseY = gy + 0.04;
    return g;
  }

  buildTerrainAndBeach() {
    const baseGeo = new THREE.PlaneGeometry(340, 240);
    baseGeo.rotateX(-Math.PI / 2);
    const base = new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({ color: 0x629952, roughness: 0.94 }));
    base.position.set(0, -0.04, -20);
    base.receiveShadow = true;
    this.root.add(base);

    // Sloped southern sand beach descending cleanly into ocean around z = 110
    const beachGeo = new THREE.PlaneGeometry(370, 24, 1, 12);
    beachGeo.rotateX(-Math.PI / 2);
    const pos = beachGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const wz = pos.getZ(i) + 108.6;
      pos.setY(i, getGroundHeight(lx, Math.max(96.7, wz)));
    }
    beachGeo.computeVertexNormals();
    const beach = new THREE.Mesh(beachGeo, new THREE.MeshStandardMaterial({ color: 0xf1d399, roughness: 0.9 }));
    beach.position.set(0, 0, 108.6);
    beach.receiveShadow = true;
    this.root.add(beach);

    // Boardwalk top at exact y = 0.19
    const walk = new THREE.Mesh(
      new THREE.BoxGeometry(208, 0.24, 5.6),
      new THREE.MeshStandardMaterial({ color: 0xc99c6b, roughness: 0.84 })
    );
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
    const segLen = 56 - ROAD_WIDTH;

    const interGeo = new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_WIDTH);
    interGeo.rotateX(-Math.PI / 2);
    const interMat = new THREE.MeshStandardMaterial({ map: interTex, roughness: 0.88 });
    const dummy = new THREE.Object3D();
    const interInst = new THREE.InstancedMesh(interGeo, interMat, ROAD_COORDS.length * ROAD_COORDS.length);
    interInst.receiveShadow = true;
    let idx = 0;
    for (const rx of ROAD_COORDS) {
      for (const rz of ROAD_COORDS) {
        dummy.position.set(rx, 0.015, rz);
        dummy.updateMatrix();
        interInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    interInst.instanceMatrix.needsUpdate = true;
    this.root.add(interInst);

    const midCoords = [-56, 0, 56];
    const segVMat = new THREE.MeshStandardMaterial({ map: segVTex, roughness: 0.86 });
    const segVGeo = new THREE.PlaneGeometry(ROAD_WIDTH, segLen);
    segVGeo.rotateX(-Math.PI / 2);
    const segVInst = new THREE.InstancedMesh(segVGeo, segVMat, ROAD_COORDS.length * midCoords.length);
    segVInst.receiveShadow = true;
    idx = 0;
    for (const rx of ROAD_COORDS) {
      for (const mz of midCoords) {
        dummy.position.set(rx, 0.015, mz);
        dummy.updateMatrix();
        segVInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    segVInst.instanceMatrix.needsUpdate = true;
    this.root.add(segVInst);

    const segHMat = new THREE.MeshStandardMaterial({ map: segHTex, roughness: 0.86 });
    const segHGeo = new THREE.PlaneGeometry(segLen, ROAD_WIDTH);
    segHGeo.rotateX(-Math.PI / 2);
    const segHInst = new THREE.InstancedMesh(segHGeo, segHMat, ROAD_COORDS.length * midCoords.length);
    segHInst.receiveShadow = true;
    idx = 0;
    for (const rz of ROAD_COORDS) {
      for (const mx of midCoords) {
        dummy.position.set(mx, 0.015, rz);
        dummy.updateMatrix();
        segHInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    segHInst.instanceMatrix.needsUpdate = true;
    this.root.add(segHInst);

    const padTex = sidewalkTex.clone();
    padTex.needsUpdate = true;
    padTex.repeat.set(10, 10);
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.9 });
    const padGeo = new THREE.BoxGeometry(43, 0.22, 43);
    const padInst = new THREE.InstancedMesh(padGeo, padMat, midCoords.length * midCoords.length);
    padInst.receiveShadow = true;
    idx = 0;
    for (const bx of midCoords) {
      for (const bz of midCoords) {
        dummy.position.set(bx, 0.07, bz);
        dummy.updateMatrix();
        padInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    padInst.instanceMatrix.needsUpdate = true;
    this.root.add(padInst);
  }

  buildDrainageAndSpeedBumps() {
    // Selokan grates near Kampung Melati curb (instanced = 1 draw call)
    const grateMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.72, metalness: 0.45 });
    const grateGeo = new THREE.BoxGeometry(1.1, 0.02, 0.55);
    const grates = [];
    for (let x = -72; x <= 72; x += 24) grates.push(x);
    const grateInst = new THREE.InstancedMesh(grateGeo, grateMat, grates.length);
    const dummy = new THREE.Object3D();
    grates.forEach((x, i) => {
      dummy.position.set(x, 0.022, 77.6);
      dummy.updateMatrix();
      grateInst.setMatrixAt(i, dummy.matrix);
    });
    grateInst.instanceMatrix.needsUpdate = true;
    this.root.add(grateInst);

    // Polisi tidur (speed bumps) on Kampung Melati entrance road
    const bumpCoords = [
      { x: -56, z: 84, hw: 0.85, hd: 5.8, alongX: true },
      { x: -28, z: 58, hw: 5.8, hd: 0.85, alongX: false },
    ];
    for (const b of bumpCoords) {
      this.speedBumps.push(b);
      const mesh = buildSpeedBump(b.alongX ? b.hd * 2 : b.hw * 2, 1.6);
      mesh.rotation.y = b.alongX ? Math.PI / 2 : 0;
      mesh.position.set(b.x, 0.015, b.z);
      this.root.add(mesh);
    }
  }

  // 1. KAMPUNG MELATI (-56, +56)
  buildKampungMelati() {
    // Rumah Kontrakan (Safehouse, enterable)
    this.placeAsia('kampung_house', -62, 62, {
      rotY: 0, solid: true, label: 'Rumah Kontrakan', radarColor: '#38bdf8',
      door: {
        id: 'safehouse',
        name: 'RUMAH KONTRAKAN',
        subtitle: 'Kampung Melati · Istirahat & Garasi',
        offsetX: 0, offsetZ: 6.2, returnOffsetX: 0, returnOffsetZ: 2.0, returnYaw: 0, color: 0x38bdf8,
      },
    });
    this.pois.push({ id: 'rumah', kind: 'rumah', label: 'Rumah Kontrakan', x: -62, z: 68.2 });

    // Masjid Al-Ikhlas (respectful, Safe Zone: no chase, no crime, no vehicles!)
    this.placeAsia('small_mosque', -45, 44, {
      rotY: 0, solid: true, label: 'Masjid Al-Ikhlas', radarColor: '#22c55e',
    });
    this.safeZones.push({ name: 'Masjid Al-Ikhlas', x: -45, z: 44, r: 10.5 });
    // Safe zone courtyard collider stops vehicles cleanly while allowing foot access
    this.pois.push({ id: 'masjid', kind: 'masjid', label: 'Masjid Al-Ikhlas', x: -45, z: 44 });
    // Tempat wudu minimalist tiled awning beside mosque
    const wudu = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.16, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.7 })
    );
    wudu.position.set(-51.8, 2.3, 44);
    this.root.add(wudu);
    const wuduBase = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 0.5, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xd9e2e8, roughness: 0.55 })
    );
    wuduBase.position.set(-51.8, 0.43, 44);
    this.root.add(wuduBase);

    // Gapura Kampung Melati at eastern block entrance
    this.placeAsia('split_gate', -35.8, 66, { rotY: Math.PI / 2, solid: false, label: 'Gapura Melati' });

    // Pos Ronda + Jemuran
    this.placeAsia('guard_post', -43, 66, { rotY: -Math.PI / 2, solid: true, label: 'Pos Ronda' });
    this.placeProcedural(buildJemuran(), -70, 56, { rotY: Math.PI / 2, solid: false });
    this.placeProcedural(buildJemuran(), -69, 46, { rotY: 0, solid: false });

    // Bengkel Bang Jaka (outdoor repair bay)
    this.placeAsia('warung', -67, 41, { rotY: 0, solid: true, label: 'Bengkel Bang Jaka', radarColor: '#f59e0b' });
    this.serviceZones.push({ id: 'bengkel', kind: 'repair', label: 'BENGKEL BANG JAKA (Rp25.000)', x: -67, z: 47, r: 4.5 });
    this.pois.push({ id: 'bengkel', kind: 'bengkel', label: 'Bengkel Bang Jaka', x: -67, z: 47 });
    this.haltes.push({ label: 'Halte Kampung Melati', x: -42, z: 79.5 });
  }

  // 2. PANTAI PALMA (0, +56 & sandy beach)
  buildPantaiPalma() {
    // Warkop Palma (enterable!)
    this.placeAsia('coffee_kiosk', -8, 64, {
      rotY: 0, solid: true, label: 'Warkop Palma', radarColor: '#f59e0b',
      door: {
        id: 'cafe',
        name: 'WARKOP PALMA',
        subtitle: 'Kopi Tubruk & Es Kelapa Pantai',
        offsetX: 0, offsetZ: 3.4, returnOffsetX: 0, returnOffsetZ: 1.8, returnYaw: 0, color: 0xf59e0b,
      },
    });
    this.pois.push({ id: 'warkop', kind: 'kuliner', label: 'Warkop Palma', x: -8, z: 67.4 });

    // Warung Kelapa Muda & seating
    this.placeAsia('warung', 9, 64, { rotY: 0, solid: true, label: 'Warung Kelapa' });
    this.serviceZones.push({ id: 'kelapa_pantai', kind: 'food', foodId: 'es_kelapa', label: 'ES KELAPA MUDA (Rp10.000)', x: 9, z: 68.0, r: 3.6 });
    this.placeAsia('wooden_table', 2, 68, { rotY: 0, solid: true });
    this.placeAsia('plastic_chair', 0.8, 68, { rotY: Math.PI / 2 });
    this.placeAsia('plastic_chair', 3.2, 68, { rotY: -Math.PI / 2 });

    // Beach umbrellas, tikar mats, and colorful perahu nelayan!
    this.placeProcedural(buildTikarMat(0xe11d48), -12, 102, { rotY: 0.2 });
    this.placeProcedural(buildTikarMat(0x0284c7), 12, 102.5, { rotY: -0.15 });
    this.placeProcedural(buildWoodenBoat(false), -18, 107.5, { rotY: 0.35, yOverride: -0.18 });
    this.placeProcedural(buildWoodenBoat(false), 18, 108.5, { rotY: -0.25, yOverride: -0.22 });
    this.haltes.push({ label: 'Halte Pantai Palma', x: 0, z: 79.5 });
  }

  // 3. PELABUHAN BAHARI (+56, +56 & east pier)
  buildPelabuhanBahari() {
    // TPI Pelelangan Ikan (enterable/interactable fish depot)
    this.placeAsia('closed_kiosk', 56, 62, {
      rotY: 0, solid: true, label: 'TPI Pelabuhan Bahari', radarColor: '#0ea5e9',
    });
    this.pois.push({ id: 'pelabuhan', kind: 'pelabuhan', label: 'Pelabuhan Bahari', x: 56, z: 67.5 });
    this.placeAsia('goods_sack', 49, 64, { rotY: 0.4, solid: true });
    this.placeAsia('goods_sack', 50.2, 65.2, { rotY: -0.2 });
    this.placeAsia('wooden_crate', 62.5, 64, { rotY: 0.1, solid: true });
    this.placeAsia('wooden_crate', 63.4, 64, { rotY: -0.3 });
    this.placeAsia('wooden_crate', 62.9, 64.9, { rotY: 0.6 });

    // Wooden pier extending into the turquoise bay + large wooden boat!
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 0.38, 22),
      new THREE.MeshStandardMaterial({ color: 0x7a5638, roughness: 0.88 })
    );
    pier.position.set(56, 0.12, 105);
    pier.receiveShadow = true;
    this.root.add(pier);
    this.placeProcedural(buildWoodenBoat(true), 64.5, 114, { rotY: 0.08, yOverride: -0.36 });
    this.placeProcedural(buildWoodenBoat(false), 47.5, 112, { rotY: -0.2, yOverride: -0.28 });
    this.haltes.push({ label: 'Halte Pelabuhan', x: 56, z: 79.5 });
  }

  // 4. ALUN-ALUN (0, 0)
  buildAlunAlunCore() {
    // Central lawn (exact top y = 0.27)
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.18, 18),
      new THREE.MeshStandardMaterial({ color: 0x5ca84f, roughness: 0.92 })
    );
    lawn.position.set(0, 0.18, 8);
    lawn.receiveShadow = true;
    this.root.add(lawn);

    // Fountain basin
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe6dbc8, roughness: 0.78 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.4, 0.65, 22), stoneMat);
    basin.position.set(0, 0.56, 8);
    basin.castShadow = true;
    basin.receiveShadow = true;
    this.root.add(basin);
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(2.65, 2.65, 0.15, 20),
      new THREE.MeshStandardMaterial({ color: 0x2ec4ca, roughness: 0.12, metalness: 0.18 })
    );
    water.position.set(0, 0.85, 8);
    this.root.add(water);
    this.colliders.push({ minX: -3.4, maxX: 3.4, minZ: 4.6, maxZ: 11.4 });

    // Pasar Rakyat door kiosk (enterable!)
    this.placeAsia('warung', 0, -10.5, {
      rotY: 0, solid: true, label: 'Pasar Rakyat', radarColor: '#10b981',
      door: {
        id: 'market',
        name: 'PASAR RAKYAT',
        subtitle: 'Alun-Alun · Pusat Warga & Cerita',
        offsetX: 0, offsetZ: 3.6, returnOffsetX: 0, returnOffsetZ: 1.9, returnYaw: 0, color: 0x10b981,
      },
    });
    this.pois.push({ id: 'kuliner_alun', kind: 'kuliner', label: 'Kuliner Alun-Alun', x: -8.5, z: 6.5 });
    this.pois.push({ id: 'pasar', kind: 'kuliner', label: 'Pasar Rakyat', x: 0, z: -6.9 });

    // Procedural Indonesian street food carts (Sate, Nasi Goreng, Martabak, Es Kelapa)
    this.placeProcedural(buildStreetCart('SATE AYAM', 'MADURA ASLI · Rp22.000', 0xd9480f), -13.5, 1.5, { rotY: Math.PI / 2, solid: true });
    this.placeProcedural(buildStreetCart('NASI GORENG', 'TEK-TEK MALAM · Rp22.000', 0x1d4ed8), 13.5, 1.5, { rotY: -Math.PI / 2, solid: true });
    this.placeProcedural(buildStreetCart('MARTABAK', 'MANIS & TELUR · Rp25.000', 0xb45309), -13.5, 10.5, { rotY: Math.PI / 2, solid: true });
    this.placeProcedural(buildStreetCart('ES KELAPA', 'SEGAR PANTAI · Rp10.000', 0x0f766e), 13.5, 10.5, { rotY: -Math.PI / 2, solid: true });

    this.serviceZones.push({ id: 'pecel_lele', kind: 'food', foodId: 'pecel_lele', label: 'PECEL LELE BU SRI (Rp20.000)', x: -7.5, z: 6.2, r: 4.0 });
    this.serviceZones.push({ id: 'bakso', kind: 'food', foodId: 'bakso', label: 'BAKSO HANGAT (Rp18.000)', x: 7.5, z: 5.5, r: 3.8 });
    this.serviceZones.push({ id: 'sate', kind: 'food', foodId: 'sate', label: 'SATE AYAM (Rp22.000)', x: -11.5, z: 1.5, r: 3.2 });
    this.serviceZones.push({ id: 'nasgor', kind: 'food', foodId: 'nasgor', label: 'NASI GORENG (Rp22.000)', x: 11.5, z: 1.5, r: 3.2 });
    this.haltes.push({ label: 'Halte Alun-Alun', x: 0, z: 22.8 });
  }

  // 5. PUSAT KOTA (North row + East Midtown)
  buildPusatKota() {
    // Shophouse (Ruko) row spaced every exact 4.5 meters (instanced = minimal draw calls!)
    const rukoTransforms = [];
    for (let i = 0; i < 6; i++) {
      rukoTransforms.push({ x: -68 + i * 4.5, z: -56, rotY: 0 });
    }
    this.addInstancedAsia('shophouse', rukoTransforms);
    this.mapBuildings.push({ x: -57, z: -56, w: 28, d: 13, color: '#b09070', label: 'Deretan Ruko' });
    // Single combined collider for tight ruko row
    this.colliders.push({ minX: -71, maxX: -43, minZ: -62.5, maxZ: -49.5 });

    // Fictional Minimarket ("Mart Nusantara")
    this.placeAsia('minimarket', 2, -52, { rotY: 0, solid: true, label: 'Mart Nusantara', radarColor: '#3b82f6' });

    // Fictional SPBU ("SPBU Bahari") with fuel/repair bay
    this.placeAsia('fuel_station', 56, -54, { rotY: 0, solid: false, label: 'SPBU Bahari', radarColor: '#ef4444' });
    this.colliders.push({ minX: 46, maxX: 66, minZ: -61, maxZ: -56.5 });
    this.serviceZones.push({ id: 'spbu', kind: 'repair', label: 'SPBU & SERVIS BAHARI (Rp25.000)', x: 56, z: -48, r: 5.5 });
    this.pois.push({ id: 'spbu', kind: 'spbu', label: 'SPBU Bahari', x: 56, z: -48 });

    // Modern skyscrapers (back edge, far from roads)
    this.placeAsia('tower_fins', 58, -10, { rotY: 0, solid: true, label: 'Menara Bahari', radarColor: '#64748b' });
    this.placeAsia('tower_ribbon', -8, -72, { rotY: Math.PI / 2, solid: true, label: 'Menara Costa', radarColor: '#64748b' });
    this.placeAsia('tower_fins', 20, -72, { rotY: Math.PI, solid: true, label: 'Menara Melati', radarColor: '#64748b' });
    this.haltes.push({ label: 'Halte Pusat Kota', x: 0, z: -34.2 });
  }

  // 6. TAMAN NUSANTARA (-56, 0)
  buildTamanNusantaraCore() {
    this.placeProcedural(buildRumahGadang(), -56, 10.5, { rotY: Math.PI, solid: true, label: 'Rumah Gadang', radarColor: '#b91c1c' });
    this.placeProcedural(buildTongkonan(), -45.5, 9.5, { rotY: -Math.PI / 2, solid: true, label: 'Tongkonan', radarColor: '#92400e' });
    this.placeProcedural(buildInfoBoard('TAMAN NUSANTARA', [
      'Joglo — Rumah Adat Jawa',
      'Rumah Gadang — Minangkabau',
      'Tongkonan — Tana Toraja',
      'Stupa Borobudur — Jawa Tengah',
    ]), -56, 18.2, { rotY: 0, solid: false });
    this.pois.push({ id: 'taman', kind: 'masjid', label: 'Taman Nusantara', x: -56, z: 10 });
  }

  buildStreetInfra() {
    // utility_pole spaced every exact 30 m along main avenues (instanced!)
    const poleTransforms = [];
    for (let x = -75; x <= 75; x += 30) {
      poleTransforms.push({ x, z: 77.6, rotY: 0 });
      this.poleColliders.push({ x, z: 77.6, r: 0.32 });
    }
    for (let x = -75; x <= 75; x += 30) {
      poleTransforms.push({ x, z: -34.4, rotY: 0 });
      this.poleColliders.push({ x, z: -34.4, r: 0.32 });
    }
    this.addInstancedAsia('utility_pole', poleTransforms);

    // Traffic lights at the 4 central intersections (instanced!)
    const lightTransforms = [];
    for (const ix of [-28, 28]) {
      for (const iz of [-28, 28]) {
        lightTransforms.push({ x: ix + 7.1, z: iz + 7.1, rotY: -Math.PI / 2 });
        this.poleColliders.push({ x: ix + 7.1, z: iz + 7.1, r: 0.38 });
        lightTransforms.push({ x: ix - 7.1, z: iz - 7.1, rotY: Math.PI / 2 });
        this.poleColliders.push({ x: ix - 7.1, z: iz - 7.1, r: 0.38 });
      }
    }
    this.addInstancedAsia('traffic_light', lightTransforms);

    // Streetlight night halos (zero extra PointLights!)
    if (this.sky) {
      for (const rx of ROAD_COORDS) {
        for (const z of [-60, -28, 0, 28, 60]) {
          this.sky.addLampHalo(rx + 6.4, 6.2, z, 4.8, 0xffd288);
        }
      }
    }

    // Festive umbul-umbul flags around Alun-Alun & Kampung Melati
    const flagRed = buildUmbulUmbul(0xdc2626);
    const flagGold = buildUmbulUmbul(0xeab308);
    const redPos = [[-20, 20], [20, 20], [-20, -20], [20, -20], [-36, 72], [-36, 60]];
    redPos.forEach(([fx, fz], i) => {
      this.placeProcedural((i % 2 === 0 ? flagRed : flagGold).clone(), fx, fz, { rotY: i * 0.8 });
    });
  }

  addInstancedAsia(key, transforms) {
    if (!transforms.length || !this.assets.has(key)) return;
    const raw = this.assets.cloneStatic(key);
    raw.updateMatrixWorld(true);
    const dummy = new THREE.Object3D();
    const partMatrix = new THREE.Matrix4();

    raw.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const inst = new THREE.InstancedMesh(obj.geometry, mat, transforms.length);
      inst.castShadow = false; // keep mobile shadow draw calls ultra low!
      inst.receiveShadow = true;
      for (let i = 0; i < transforms.length; i++) {
        const t = transforms[i];
        dummy.position.set(t.x, t.y !== undefined ? t.y : getGroundHeight(t.x, t.z), t.z);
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

  buildInstancedFoliage() {
    const palms = [], mangos = [], bananas = [], bamboos = [], umbrellas = [], stools = [];

    // Palm-lined Pantai Palma boardwalk!
    for (let x = -96; x <= 96; x += 14) {
      palms.push({ x, z: 97.6 + (Math.abs(x) % 3) * 0.4, rotY: x * 0.5, scale: 0.92 + (Math.abs(x) % 4) * 0.05 });
    }
    // Avenue corners palms
    for (const bx of [-56, 0, 56]) {
      for (const bz of [-56, 0, 56]) {
        if (bx === -56 && bz === -56) continue;
        palms.push({ x: bx + 19.2, z: bz + 19.2, rotY: bx + bz, scale: 0.88 });
      }
    }

    // Kampung Melati tropical trees (kept clear of spawn camera & starter bike!)
    mangos.push({ x: -73, z: 68, rotY: 0.4 }, { x: -53, z: 38, rotY: 1.8 });
    bananas.push({ x: -71, z: 62, rotY: 0.2 }, { x: -72, z: 51, rotY: 1.1 }, { x: -72, z: 72, rotY: 2.3 });
    bamboos.push({ x: -74, z: 40, rotY: 0.5 }, { x: -74, z: 74, rotY: 1.6 });

    // Giant Beringin (rain_tree) at Alun-Alun park corners
    this.addInstancedAsia('rain_tree', [
      { x: -15, z: 15, rotY: 0.4, scale: 1.15 },
      { x: 15, z: 15, rotY: 2.1, scale: 1.05 },
    ]);

    // Beach & warung umbrellas + plastic stools
    for (let x = -14; x <= 14; x += 14) {
      umbrellas.push({ x, z: 100.5, rotY: x * 0.3 });
    }
    umbrellas.push({ x: -8, z: 69, rotY: 0.4 }, { x: 9, z: 69, rotY: 1.2 });
    stools.push(
      { x: -8.5, z: 6.2, rotY: 0 }, { x: -7.5, z: 6.2, rotY: 0.8 },
      { x: 7.5, z: 5.5, rotY: 0.3 }, { x: 8.3, z: 5.5, rotY: 1.4 },
    );

    this.addInstancedAsia('coconut_palm', palms);
    this.addInstancedAsia('mango_tree', mangos);
    this.addInstancedAsia('banana_plant', bananas);
    this.addInstancedAsia('bamboo_clump', bamboos);
    this.addInstancedAsia('market_umbrella', umbrellas);
    this.addInstancedAsia('plastic_stool', stools);
  }

  buildDistantLandmarks() {
    // Full-scale _lod2 background landmarks OUTSIDE the 208m map (blended with horizon fog)
    if (this.assets.has('volcano')) {
      const v = this.assets.cloneStatic('volcano');
      v.position.set(-280, -18, -820);
      this.root.add(v);
    }
    if (this.assets.has('monas')) {
      const m = this.assets.cloneStatic('monas');
      m.position.set(22, -0.5, -260);
      this.root.add(m);
    }
  }

  update(elapsed, dt = 0.016, timeOfDay = 15.2) {
    for (let i = 0; i < this.beaconMeshes.length; i++) {
      const b = this.beaconMeshes[i];
      b.position.y = (b.userData.baseY || 0.22) + Math.sin(elapsed * 3.0) * 0.06;
      b.rotation.y = elapsed * 0.9;
    }

    // Pecel Lele tents open sore -> malam (16:00 - 02:00)
    const isPecelOpen = timeOfDay >= 16.0 || timeOfDay <= 2.0;
    this.grillSmokeTimer += dt;
    for (let i = 0; i < this.nightStalls.length; i++) {
      const st = this.nightStalls[i];
      st.group.visible = isPecelOpen;
      if (isPecelOpen && this.effects && this.grillSmokeTimer > 0.32) {
        this.effects.spawnSmoke(
          st.grillX + (Math.random() - 0.5) * 0.5,
          1.35,
          st.grillZ + (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.25,
          1.1,
          (Math.random() - 0.5) * 0.25,
          1.2,
          0.55,
          0xe2e8f0
        );
      }
    }
    if (this.grillSmokeTimer > 0.32) this.grillSmokeTimer = 0;
  }
}
