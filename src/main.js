import * as THREE from 'three';
import { AssetManager } from './engine/AssetManager.js';
import { CharacterAnimator } from './engine/CharacterAnimator.js';
import { SkyAndLighting } from './engine/SkyAndLighting.js';
import { SoundEngine } from './engine/SoundEngine.js';
import { VehicleEffects } from './engine/VehicleEffects.js';
import { CityBuilder, WORLD_LIMIT } from './world/CityBuilder.js';
import { getGroundHeight } from './world/TerrainHeight.js';
import { InteriorManager } from './world/InteriorManager.js';
import { VehicleSystem } from './gameplay/VehicleSystem.js';
import { NpcAiSystem } from './gameplay/NpcAiSystem.js';
import { MissionSystem } from './gameplay/MissionSystem.js';
import { HudController } from './ui/HudController.js';
import { FOOD_ITEMS, REPAIR_PRICE, STARTING_CASH, formatRp } from './config/Economy.js';
import { createDefaultSave, loadSave, writeSave, clearSave } from './gameplay/SaveSystem.js';

// Pre-allocated scratch vectors (zero allocations inside RAF loop)
const _camFocus = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _noControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };

async function boot() {
  const canvas = document.getElementById('game-canvas');
  const loadFill = document.getElementById('load-bar-fill');
  const loadText = document.getElementById('load-text');
  const loadScreen = document.getElementById('loading-screen');

  const isMobile = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.25, 1600);

  const assets = new AssetManager();
  const sound = new SoundEngine();
  const sky = new SkyAndLighting(scene, renderer);

  // Core startup download (strictly <= 12 MB!)
  await assets.loadCore((p, key) => {
    loadFill.style.width = `${Math.round(p * 100)}%`;
    loadText.textContent = `Memuat ${key.replace(/_/g, ' ')} (${Math.round(p * 100)}%)`;
  });

  const effects = new VehicleEffects(scene);
  const city = new CityBuilder(scene, assets, sky, effects);
  const world = city.build();
  const interiors = new InteriorManager(scene, assets);
  const vehicles = new VehicleSystem(scene, assets, world.colliders, effects, world.speedBumps, world.safeZones);
  vehicles.spawnAll();
  const npcs = new NpcAiSystem(scene, assets);
  npcs.spawnAll();
  const missions = new MissionSystem(scene, sound);

  // Player character: ojol_rider (native 1:1m, full AnimationMixer with idle/walk/run/talk/sit!)
  const playerKey = assets.has('ojol_rider') ? 'ojol_rider' : 'char_player';
  const playerRaw = assets.cloneSkinned(playerKey);
  const playerMesh = assets.isAsia(playerKey)
    ? assets.fitModel(playerRaw, { isAsia: true })
    : assets.fitModel(playerRaw, { targetHeight: 1.78 });
  const playerAnimator = new CharacterAnimator(playerRaw, assets.getAnimations(playerKey), { hasKain: false });
  scene.add(playerMesh);

  const savedData = loadSave();
  const state = {
    x: -54,
    y: getGroundHeight(-54, 70),
    z: 70,
    vy: 0,
    yaw: 0.4,
    speed: 0,
    airborne: false,
    cash: STARTING_CASH,
    hp: 100,
    stamina: 100,
    speedBoost: 0,
    ownedVehicles: [],
    totalEarned: 0,
    district: 'KAMPUNG MELATI',
    qualityMode: 'auto',
    activeQuality: isMobile ? 'balanced' : 'ultra',
    isTransitioning: false,
    started: false,
  };
  sky.setQuality(state.activeQuality);
  npcs.setQuality(state.activeQuality);

  let currentActions = [];
  let lastSavedTime = 0;

  function applySaveToState(data) {
    state.cash = data.cash ?? STARTING_CASH;
    state.hp = data.hp ?? 100;
    state.stamina = data.stamina ?? 100;
    state.x = data.x ?? -54;
    state.z = data.z ?? 70;
    state.y = getGroundHeight(state.x, state.z, world.speedBumps);
    state.yaw = data.yaw ?? 0.4;
    state.ownedVehicles = Array.isArray(data.ownedVehicles) ? [...data.ownedVehicles] : [];
    state.totalEarned = data.totalEarned || 0;
    missions.completedIds = new Set(Array.isArray(data.completedMissions) ? data.completedMissions : []);
    if (typeof data.timeOfDay === 'number') sky.setTimeOfDay(data.timeOfDay);
  }

  function persistSave() {
    writeSave({
      cash: state.cash,
      hp: state.hp,
      stamina: state.stamina,
      x: interiors.isInside ? -62 : state.x,
      z: interiors.isInside ? 70 : state.z,
      yaw: state.yaw,
      timeOfDay: sky.timeOfDay,
      completedMissions: [...missions.completedIds],
      ownedVehicles: state.ownedVehicles,
      totalEarned: state.totalEarned,
    });
  }

  const camState = {
    yaw: Math.PI + 0.4,
    pitch: 0.25,
    dist: 6.0,
    pos: new THREE.Vector3(state.x, 4, state.z + 7),
    lookAt: new THREE.Vector3(state.x, 1.5, state.z),
    manualTimer: 0,
  };

  function snapCameraImmediate() {
    const lookY = state.y + 1.45;
    camState.lookAt.set(state.x, lookY, state.z);
    let cx = state.x + Math.sin(camState.yaw) * Math.cos(camState.pitch) * camState.dist;
    let cy = lookY + Math.sin(camState.pitch) * camState.dist;
    let cz = state.z + Math.cos(camState.yaw) * Math.cos(camState.pitch) * camState.dist;
    if (interiors.isInside) {
      const b = interiors.activeRoom.bounds;
      cx = Math.max(b.minX + 0.35, Math.min(b.maxX - 0.35, cx));
      cz = Math.max(b.minZ + 0.35, Math.min(b.maxZ - 0.35, cz));
      cy = Math.min(3.8, Math.max(1.2, cy));
    }
    camState.pos.set(cx, cy, cz);
    camera.position.copy(camState.pos);
    camera.lookAt(camState.lookAt);
  }

  function buyFoodItem(itemId) {
    const item = FOOD_ITEMS[itemId];
    if (!item) return;
    if (state.cash < item.price) {
      hud.showToast('UANG KURANG', `Butuh ${formatRp(item.price)} untuk ${item.name}.`);
      return;
    }
    state.cash -= item.price;
    state.hp = Math.min(100, state.hp + item.hp);
    state.stamina = Math.min(100, state.stamina + item.stamina);
    if (item.speedBoostSec > 0) state.speedBoost = Math.max(state.speedBoost, item.speedBoostSec);
    sound.playCash();
    persistSave();
    hud.showToast(`${item.name.toUpperCase()} · -${formatRp(item.price)}`, item.desc);
  }

  function repairNearestVehicle() {
    const target = vehicles.playerVehicle || vehicles.findNearestVehicle(state.x, state.z, 10.0);
    if (!target) {
      hud.showToast('TIDAK ADA KENDARAAN', 'Bawa kendaraan ke dekat Bengkel atau SPBU.');
      return;
    }
    if (target.health >= 99) {
      hud.showToast('KENDARAAN PRIMA', `${target.name} sudah 100% mulus.`);
      return;
    }
    if (state.cash < REPAIR_PRICE) {
      hud.showToast('UANG KURANG', `Butuh ${formatRp(REPAIR_PRICE)} untuk servis.`);
      return;
    }
    state.cash -= REPAIR_PRICE;
    target.health = 100;
    sound.playCash();
    persistSave();
    hud.showToast(`SERVIS SELESAI · -${formatRp(REPAIR_PRICE)}`, `${target.name} kembali prima!`);
  }

  vehicles.onImpact = (v, impact) => {
    if (v === vehicles.playerVehicle && impact > 9.0) {
      const dmg = Math.min(20, Math.round((impact - 7.5) * 1.1));
      state.hp = Math.max(0, state.hp - dmg);
      sound.playTone(95, 0.16, 0.08, 'sawtooth');
      if (state.hp <= 0) {
        // Gentle respawn at Rumah Kontrakan (no frustrating hard-lock)
        if (vehicles.playerVehicle) {
          vehicles.exitVehicle();
          attachPlayerToWorld();
        }
        state.hp = 100;
        state.stamina = 100;
        state.x = -54; state.z = 70;
        state.y = getGroundHeight(state.x, state.z, world.speedBumps);
        snapCameraImmediate();
        hud.showToast('DIRAWAT DI KAMPUNG MELATI', 'HP dipulihkan. Hati-hati berkendara!');
      }
    }
  };

  function attachPlayerToWorld() {
    if (playerMesh.parent !== scene) scene.add(playerMesh);
    playerMesh.visible = true;
    playerMesh.position.set(state.x, state.y, state.z);
    playerMesh.rotation.set(0, state.yaw, 0);
  }

  function attachPlayerToBike(bike) {
    const off = bike.spec.seatOffset || [0, 0.22, -0.18];
    bike.chassisPivot.add(playerMesh);
    playerMesh.position.set(off[0], off[1], off[2]);
    playerMesh.rotation.set(0, 0, 0);
    playerMesh.visible = true;
    playerAnimator.update(0.016, { seated: true });
  }

  const hud = new HudController({
    onFirstGesture: () => sound.unlock(),
    onStartGame: (useSave) => {
      if (useSave && savedData) applySaveToState(savedData);
      else {
        clearSave();
        applySaveToState(createDefaultSave());
      }
      state.started = true;
      hud.hideTitleScreen();
      snapCameraImmediate();
      hud.showToast('SELAMAT DATANG DI COSTA BAY', 'Motor Bebek 125 siap dipakai di depan Rumah Kontrakan!');
      // Lazy-load secondary districts & characters smoothly after start
      lazyLoadWorld();
    },
    onHorn: () => sound.playHorn(),
    onLights: () => vehicles.toggleHeadlights(),
    onPauseChange: (isPaused) => { if (isPaused) sound.updateEngine(false, 0); },
    onToggleMute: () => {
      sound.setMuted(!sound.muted);
      return sound.muted;
    },
    onQuality: (mode) => {
      state.qualityMode = mode;
      const target = mode === 'auto' ? (isMobile ? 'balanced' : 'ultra') : mode;
      state.activeQuality = target;
      sky.setQuality(target);
      npcs.setQuality(target);
      hud.showToast('KUALITAS VISUAL', `Mode ${target.toUpperCase()} diterapkan`);
    },
    onTimeJump: (hour) => {
      sky.setTimeOfDay(hour);
      hud.showToast('WAKTU DIUBAH', `Jam kota: ${sky.getClockString()}`);
    },
    onQuickMission: () => {
      if (!state.isTransitioning && !missions.active) missions.startNextSuggested();
    },
    onDialogueAction: (action) => {
      if (!action) return;
      if (action.type === 'close') {
        hud.closeDialogue();
      } else if (action.type === 'info') {
        hud.updateDialogueText(action.text);
      } else if (action.type === 'start_mission') {
        hud.closeDialogue();
        missions.startMission(action.id);
      } else if (action.type === 'buy_food') {
        buyFoodItem(action.itemId);
      } else if (action.type === 'repair_car') {
        repairNearestVehicle();
        hud.closeDialogue();
      }
    },
    onDialogueClose: () => { npcs.activeTalkNpc = null; },
    onAction: (slotIdx = 0) => handleContextAction(slotIdx),
  });

  missions.onNotify = (title, sub) => hud.showToast(title, sub);
  missions.onCashEarned = (amt) => {
    state.cash += amt;
    state.totalEarned += amt;
  };
  missions.onCompleteMission = () => persistSave();
  missions.onEvent = (ev, mission) => {
    if (ev === 'mount_passenger') {
      if (vehicles.playerVehicle) npcs.mountPassenger(vehicles.playerVehicle, 'civil_servant_woman');
      else hud.showToast('TIP OJEK', 'Naik motor agar penumpang bisa ikut dibonceng!');
    } else if (ev === 'unmount_passenger') {
      npcs.unmountPassenger();
    } else if (ev === 'start_race') {
      vehicles.spawnRivalForRace(mission.steps);
    } else if (ev === 'clear_race') {
      vehicles.clearRival();
    }
  };

  async function lazyLoadWorld() {
    await assets.loadDistrict('alun_alun');
    city.populateDistrict('alun_alun');
    await assets.loadDistrict('npcs_lite');
    npcs.upgradeLoadedModels();
    await assets.loadDistrict('nusantara');
    city.populateDistrict('nusantara');
    await assets.loadDistrict('extras_vehicles');
    city.populateDistrict('extras_vehicles');
    await assets.loadDistrict('npcs_kain');
    npcs.upgradeLoadedModels();
  }

  async function handleContextAction(slotIdx = 0) {
    if (state.isTransitioning || hud.titleOpen || hud.mapOpen) return;
    if (hud.dialogueOpen) { hud.closeDialogue(); return; }

    // Driving -> Exit on RIGHT side
    if (vehicles.playerVehicle) {
      const out = vehicles.exitVehicle();
      if (out) {
        state.x = out.x; state.z = out.z;
        state.y = getGroundHeight(state.x, state.z, world.speedBumps);
        state.yaw = out.yaw; state.vy = 0;
        attachPlayerToWorld();
        hud.setDrivingMode(false);
        sound.playDoor();
      }
      return;
    }

    const act = currentActions[slotIdx] || currentActions[0];
    if (!act) return;

    if (act.kind === 'car') {
      const car = act.target;
      vehicles.enterVehicle(car);
      if (car.spec.isBike) attachPlayerToBike(car);
      else playerMesh.visible = false;
      hud.setDrivingMode(true, car.name);
      sound.playDoor();
      hud.showToast(car.name.toUpperCase(), car.spec.isBike ? 'Motor siap! Miring otomatis saat belok.' : 'Gunakan GAS, REM, TARIK (rem tangan), dan setir.');
      return;
    }

    if (act.kind === 'door') {
      state.isTransitioning = true;
      sound.playDoor();
      try {
        if (act.isExit) {
          await hud.playFade(async () => {
            const ret = interiors.exit();
            world.root.visible = true;
            vehicles.root.visible = true;
            npcs.root.visible = true;
            effects.setVisible(true);
            sky.setIndoorMode(false);
            missions.setOutdoorVisible(true);
            if (ret) {
              state.x = ret.returnX; state.z = ret.returnZ;
              state.y = getGroundHeight(state.x, state.z, world.speedBumps);
              state.yaw = ret.returnYaw;
              camState.yaw = ret.returnYaw + Math.PI;
            }
            snapCameraImmediate();
          });
        } else {
          await hud.playFade(async () => {
            await interiors.enter(act.target, (room) => {
              world.root.visible = false;
              vehicles.root.visible = false;
              npcs.root.visible = false;
              effects.setVisible(false);
              sky.setIndoorMode(true);
              missions.setOutdoorVisible(false);
              state.x = room.spawn.x; state.z = room.spawn.z; state.y = 0;
              state.yaw = room.spawn.yaw;
              camState.yaw = room.spawn.yaw + Math.PI;
              camState.dist = 4.2;
              snapCameraImmediate();
              hud.showToast(act.target.name, act.target.subtitle);
            });
          });
        }
      } catch (err) {
        console.error('Interior transition failed:', err);
        world.root.visible = true;
        vehicles.root.visible = true;
        npcs.root.visible = true;
        effects.setVisible(true);
        sky.setIndoorMode(false);
        hud.showToast('GAGAL MEMUAT INTERIOR', 'Silakan coba masuk lagi.');
      } finally {
        state.isTransitioning = false;
      }
      return;
    }

    if (act.kind === 'npc') {
      const npc = act.target;
      npcs.activeTalkNpc = npc;
      hud.openDialogue(npc, npc.greeting, npc.options || [{ label: 'Tutup', action: { type: 'close' } }]);
      return;
    }

    if (act.kind === 'service') {
      const s = act.target;
      if (s.kind === 'food') buyFoodItem(s.foodId);
      else if (s.kind === 'repair') repairNearestVehicle();
      return;
    }

    if (act.kind === 'prop') {
      if (act.target.action === 'heal') {
        state.hp = 100; state.stamina = 100;
        sound.playCash(); persistSave();
        hud.showToast('STAMINA PENUH', 'Beristirahat di Rumah Kontrakan.');
      } else if (act.target.action === 'garage') {
        hud.openGarage(state.cash, state.ownedVehicles, async (vehDef, owned) => {
          if (!owned) {
            if (state.cash < vehDef.price) {
              hud.showToast('UANG KURANG', `Butuh ${formatRp(vehDef.price)} untuk ${vehDef.name}.`);
              return;
            }
            state.cash -= vehDef.price;
            state.ownedVehicles.push(vehDef.id);
            persistSave();
          }
          await assets.loadDistrict('extras_vehicles');
          await assets.loadKey(vehDef.modelKey);
          const spawned = vehicles.spawnOwnedVehicle(vehDef.modelKey, -56, 74.5, Math.PI / 2);
          sound.playCash();
          hud.showToast(vehDef.name.toUpperCase(), spawned ? 'Sudah terparkir di depan Rumah Kontrakan!' : 'Kendaraan siap dipakai.');
        });
      } else if (act.target.action === 'coffee') {
        buyFoodItem('kopi');
      } else if (act.target.action === 'mission_fish') {
        missions.startMission('antar_ikan');
      }
    }
  }

  function resolveAABB(x, z, r, colliders) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        const dxMin = Math.abs((x + r) - c.minX);
        const dxMax = Math.abs(c.maxX - (x - r));
        const dzMin = Math.abs((z + r) - c.minZ);
        const dzMax = Math.abs(c.maxZ - (z - r));
        const m = Math.min(dxMin, dxMax, dzMin, dzMax);
        if (m === dxMin) x = c.minX - r;
        else if (m === dxMax) x = c.maxX + r;
        else if (m === dzMin) z = c.minZ - r;
        else z = c.maxZ + r;
      }
    }
    return { x, z };
  }

  function resolveFootCollisions(nx, nz) {
    const r = 0.45;
    if (interiors.isInside) {
      const b = interiors.activeRoom.bounds;
      let x = Math.max(b.minX, Math.min(b.maxX, nx));
      let z = Math.max(b.minZ, Math.min(b.maxZ, nz));
      if (interiors.activeRoom.colliders) {
        const res = resolveAABB(x, z, r, interiors.activeRoom.colliders);
        x = res.x; z = res.z;
      }
      return { x, z };
    }

    let x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, nx));
    let z = Math.max(-WORLD_LIMIT, Math.min(109.5, nz));
    const bRes = resolveAABB(x, z, r, world.colliders);
    x = bRes.x; z = bRes.z;

    for (let i = 0; i < world.poleColliders.length; i++) {
      const p = world.poleColliders[i];
      const dx = x - p.x, dz = z - p.z;
      const minD = r + p.r;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minD) { x += (dx / d) * (minD - d); z += (dz / d) * (minD - d); }
    }
    for (let i = 0; i < vehicles.vehicles.length; i++) {
      const v = vehicles.vehicles[i];
      const dx = x - v.x, dz = z - v.z;
      const minD = r + v.radius * 0.78;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minD) { x += (dx / d) * (minD - d); z += (dz / d) * (minD - d); }
    }
    return { x, z };
  }

  /**
   * Returns up to 2 nearest contextual actions (Door, Vehicle, NPC, Food/Repair Service).
   */
  function detectContextActions() {
    if (vehicles.playerVehicle || state.isTransitioning) return [];
    const list = [];

    if (interiors.isInside) {
      const room = interiors.activeRoom;
      if (Math.hypot(state.x - room.exit.x, state.z - room.exit.z) < 2.3) {
        list.push({ kind: 'door', isExit: true, shortLabel: 'KELUAR', dist: Math.hypot(state.x - room.exit.x, state.z - room.exit.z) });
      }
      const nearNpc = npcs.findNearestNpc(state.x, state.z, room.indoorNpcs, 3.0);
      if (nearNpc) list.push({ kind: 'npc', target: nearNpc, shortLabel: 'BICARA', dist: Math.hypot(state.x - nearNpc.x, state.z - nearNpc.z) });
      for (const it of room.interactables) {
        const d = Math.hypot(state.x - it.x, state.z - it.z);
        if (d < it.radius) list.push({ kind: 'prop', target: it, shortLabel: it.label, dist: d });
      }
      return list.sort((a, b) => a.dist - b.dist).slice(0, 2);
    }

    for (const d of world.doors) {
      const dist = Math.hypot(state.x - d.x, state.z - d.z);
      if (dist < 2.9) list.push({ kind: 'door', isExit: false, target: d, shortLabel: 'MASUK', dist });
    }
    const nearCar = vehicles.findNearestVehicle(state.x, state.z, 4.4);
    if (nearCar) list.push({ kind: 'car', target: nearCar, shortLabel: nearCar.spec.isBike ? 'NAIK' : 'SETIR', dist: Math.hypot(state.x - nearCar.x, state.z - nearCar.z) });

    const nearNpc = npcs.findNearestNpc(state.x, state.z, [], 3.8);
    if (nearNpc) list.push({ kind: 'npc', target: nearNpc, shortLabel: 'BICARA', dist: Math.hypot(state.x - nearNpc.x, state.z - nearNpc.z) });

    for (const s of world.serviceZones) {
      const dist = Math.hypot(state.x - s.x, state.z - s.z);
      if (dist < s.r) list.push({ kind: 'service', target: s, shortLabel: s.kind === 'repair' ? 'SERVIS' : 'BELI', dist });
    }
    return list.sort((a, b) => a.dist - b.dist).slice(0, 2);
  }

  function clipCameraToWorld(origin, target) {
    if (interiors.isInside) {
      const b = interiors.activeRoom.bounds;
      target.x = Math.max(b.minX + 0.35, Math.min(b.maxX - 0.35, target.x));
      target.z = Math.max(b.minZ + 0.35, Math.min(b.maxZ - 0.35, target.z));
      target.y = Math.min(3.85, Math.max(0.95, target.y));
      return;
    }
    const steps = 8;
    const dx = target.x - origin.x, dy = target.y - origin.y, dz = target.z - origin.z;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = origin.x + dx * t, sz = origin.z + dz * t;
      for (let i = 0; i < world.colliders.length; i++) {
        const c = world.colliders[i];
        if (sx > c.minX - 0.25 && sx < c.maxX + 0.25 && sz > c.minZ - 0.25 && sz < c.maxZ + 0.25) {
          const safeT = Math.max(0.28, (s - 1) / steps);
          target.x = origin.x + dx * safeT;
          target.y = origin.y + dy * safeT;
          target.z = origin.z + dz * safeT;
          return;
        }
      }
    }
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    hud.syncRadarHiDPI();
  });

  window.__COSTA_STATS = () => ({
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    quality: state.activeQuality,
    timeOfDay: +sky.timeOfDay.toFixed(2),
    player: { x: +state.x.toFixed(2), y: +state.y.toFixed(2), z: +state.z.toFixed(2) },
  });

  loadScreen.classList.add('done');
  setTimeout(() => loadScreen.remove(), 450);
  hud.showTitleScreen(Boolean(savedData));
  snapCameraImmediate();

  let fpsFrames = 0, fpsAccum = 0, currentFps = 60, lowFpsStreak = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (hud.paused || hud.mapOpen) {
      sound.updateEngine(false, 0);
      hud.updateStats({
        cash: state.cash, district: state.district, hp: state.hp, stamina: state.stamina,
        speedKmh: 0, fps: currentFps,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        preset: state.activeQuality,
        clock: sky.getClockString(),
      });
      return;
    }

    elapsed += dt;
    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 1.0) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      fpsFrames = 0;
      fpsAccum = 0;
      if (state.qualityMode === 'auto' && state.started) {
        if (currentFps < 28) {
          lowFpsStreak++;
          if (lowFpsStreak >= 2 && state.activeQuality === 'ultra') {
            state.activeQuality = 'balanced'; sky.setQuality('balanced'); npcs.setQuality('balanced');
          } else if (lowFpsStreak >= 4 && state.activeQuality === 'balanced') {
            state.activeQuality = 'battery'; sky.setQuality('battery'); npcs.setQuality('battery');
          }
        } else lowFpsStreak = 0;
      }
    }

    // Auto-save every 15 seconds while playing
    if (state.started && elapsed - lastSavedTime > 15) {
      lastSavedTime = elapsed;
      persistSave();
    }

    const input = hud.pollInputs();
    if (!hud.titleOpen && !hud.dialogueOpen && (Math.abs(input.dYaw) > 0.0001 || Math.abs(input.dPitch) > 0.0001)) {
      camState.yaw += input.dYaw;
      camState.pitch = Math.max(0.06, Math.min(1.05, camState.pitch + input.dPitch));
      camState.manualTimer = 1.8;
    } else if (camState.manualTimer > 0) {
      camState.manualTimer -= dt;
    }

    if (state.speedBoost > 0) state.speedBoost = Math.max(0, state.speedBoost - dt);
    const isDriving = Boolean(vehicles.playerVehicle);
    const groundY = interiors.isInside ? 0 : getGroundHeight(state.x, state.z, world.speedBumps);

    if (hud.titleOpen) {
      // Gentle scenic idle preview orbit behind Title screen
      camState.yaw += dt * 0.14;
      vehicles.update(dt, _noControls, null, sound);
    } else if (hud.dialogueOpen) {
      if (!interiors.isInside) vehicles.update(dt, _noControls, state, sound);
      sound.updateEngine(false, 0);
      playerAnimator.update(dt, { speed: 0, talking: true });
    } else if (isDriving) {
      vehicles.update(dt, input, null, sound);
      const pv = vehicles.playerVehicle;
      state.x = pv.x; state.y = pv.y; state.z = pv.z; state.yaw = pv.yaw;
      state.speed = Math.abs(pv.speed);
      if (pv.spec.isBike) playerAnimator.update(dt, { seated: true });
    } else {
      const fwdX = -Math.sin(camState.yaw), fwdZ = -Math.cos(camState.yaw);
      const rightX = Math.cos(camState.yaw), rightZ = -Math.sin(camState.yaw);
      const wx = rightX * input.moveX + fwdX * (-input.moveY);
      const wz = rightZ * input.moveX + fwdZ * (-input.moveY);
      const mag = Math.min(1, Math.hypot(wx, wz));

      const canSprint = input.sprint && state.stamina > 4 && mag > 0.35;
      const boostMul = state.speedBoost > 0 ? 1.25 : 1.0;
      const baseMax = canSprint ? 7.5 : (mag < 0.5 ? 2.2 : 4.5);
      const maxSpd = baseMax * boostMul;

      if (canSprint) state.stamina = Math.max(0, state.stamina - dt * 18);
      else state.stamina = Math.min(100, state.stamina + dt * 14);

      state.speed += (mag * maxSpd - state.speed) * Math.min(1, dt * 12);

      const prevX = state.x, prevZ = state.z;
      if (mag > 0.06) {
        let diff = Math.atan2(wx, wz) - state.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        state.yaw += diff * Math.min(1, dt * 12);
        const resolved = resolveFootCollisions(state.x + (wx / mag) * state.speed * dt, state.z + (wz / mag) * state.speed * dt);
        state.x = resolved.x; state.z = resolved.z;
      }

      const movedDist = Math.hypot(state.x - prevX, state.z - prevZ);
      if (input.jump && !state.airborne) { state.vy = 7.2; state.airborne = true; }
      state.vy -= 21.0 * dt;
      state.y += state.vy * dt;
      if (state.y <= groundY) { state.y = groundY; state.vy = 0; state.airborne = false; }

      playerMesh.position.set(state.x, state.y, state.z);
      playerMesh.rotation.y = state.yaw;
      playerAnimator.update(dt, { speed: movedDist / dt, maxSpeed: 7.5, movedDist, airborne: state.airborne });
      sound.updateFootsteps(dt, state.speed, state.airborne);

      if (!interiors.isInside) vehicles.update(dt, _noControls, state, sound);
    }

    if (interiors.isInside) {
      interiors.update(dt);
      state.district = interiors.activeRoom.name;
    } else {
      city.update(elapsed, dt, sky.timeOfDay);
      npcs.update(dt, elapsed, state, hud.dialogueOpen, vehicles.vehicles);
      state.district = city.getDistrictAt(state.x, state.z);
      effects.update(dt);
    }

    // Pause mission timer during dialogue, pause, fade, or title screen
    const timerPaused = hud.dialogueOpen || hud.paused || state.isTransitioning || hud.titleOpen;
    let racePosLabel = '';
    let rivalInfo = null;
    if (missions.active && missions.active.isRace && vehicles.rivalVehicle) {
      const pIdx = missions.stepIdx;
      const rIdx = vehicles.rivalWpIdx;
      const pStep = missions.currentStep;
      const pD = pStep ? Math.hypot(state.x - pStep.x, state.z - pStep.z) : 0;
      const rStep = missions.active.steps[Math.min(rIdx, missions.active.steps.length - 1)];
      const rD = rStep ? Math.hypot(vehicles.rivalVehicle.x - rStep.x, vehicles.rivalVehicle.z - rStep.z) : 0;
      const playerAhead = pIdx > rIdx || (pIdx === rIdx && pD < rD);
      racePosLabel = playerAhead ? 'Posisi 1/2' : 'Posisi 2/2';
      rivalInfo = { rivalFinishedFirst: rIdx >= missions.active.steps.length };
    }

    missions.update(timerPaused ? 0 : dt, elapsed, state, !interiors.isInside, rivalInfo);
    sky.update(dt, elapsed, state);

    if (isDriving && camState.manualTimer <= 0 && Math.abs(vehicles.playerVehicle.speed) > 1.0) {
      let diff = (vehicles.playerVehicle.yaw + Math.PI) - camState.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      camState.yaw += diff * Math.min(1, dt * 3.8);
    }

    const targetDist = interiors.isInside ? 4.2 : isDriving ? (vehicles.playerVehicle.spec.isBike ? 5.8 : 8.4) + Math.min(2.0, state.speed * 0.08) : 5.8;
    camState.dist += (targetDist - camState.dist) * Math.min(1, dt * 5);
    const lookY = isDriving ? state.y + 1.45 : state.y + 1.42;
    _camFocus.set(state.x, lookY, state.z);
    _camDesired.set(
      state.x + Math.sin(camState.yaw) * Math.cos(camState.pitch) * camState.dist,
      Math.max(0.85, lookY + Math.sin(camState.pitch) * camState.dist),
      state.z + Math.cos(camState.yaw) * Math.cos(camState.pitch) * camState.dist
    );
    clipCameraToWorld(_camFocus, _camDesired);

    const camLerp = Math.min(1, dt * 10);
    camState.pos.x += (_camDesired.x - camState.pos.x) * camLerp;
    camState.pos.y += (_camDesired.y - camState.pos.y) * camLerp;
    camState.pos.z += (_camDesired.z - camState.pos.z) * camLerp;
    camState.lookAt.x += (state.x - camState.lookAt.x) * Math.min(1, dt * 14);
    camState.lookAt.y += (lookY - camState.lookAt.y) * Math.min(1, dt * 14);
    camState.lookAt.z += (state.z - camState.lookAt.z) * Math.min(1, dt * 14);

    camera.position.copy(camState.pos);
    camera.lookAt(camState.lookAt);

    currentActions = detectContextActions();
    hud.setContextActions(currentActions);

    const step = missions.currentStep;
    const missionDist = step ? Math.hypot(state.x - step.x, state.z - step.z) : 0;
    hud.updateMissionBanner(missions.active, step, missionDist, missions.timeLeft, racePosLabel);
    hud.updateStats({
      cash: state.cash,
      district: state.district,
      hp: state.hp,
      stamina: state.stamina,
      speedKmh: isDriving ? Math.abs(vehicles.playerVehicle.speed) * 3.6 : 0,
      fps: currentFps,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      preset: state.activeQuality,
      clock: sky.getClockString(),
    });

    hud.drawRadar({
      playerX: state.x, playerZ: state.z, camYaw: camState.yaw,
      mapBuildings: world.mapBuildings, pois: world.pois,
      vehicles: vehicles.vehicles, missionStep: step,
      isInside: interiors.isInside,
    });

    renderer.render(scene, camera);
  }

  requestAnimationFrame(loop);
}

boot().catch((err) => {
  console.error('Boot error:', err);
  const t = document.getElementById('load-text');
  if (t) t.textContent = `Gagal memuat: ${err.message}`;
});
