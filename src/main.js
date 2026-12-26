import * as THREE from 'three';
import { AssetManager } from './engine/AssetManager.js';
import { CharacterRig } from './engine/CharacterRig.js';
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

  // Core systems
  const assets = new AssetManager();
  const sound = new SoundEngine();
  const sky = new SkyAndLighting(scene, renderer);

  await assets.loadCore((p, key) => {
    loadFill.style.width = `${Math.round(p * 100)}%`;
    loadText.textContent = `Memuat aset ${key.replace('_', ' ')} (${Math.round(p * 100)}%)`;
  });

  const city = new CityBuilder(scene, assets, sky);
  const world = city.build();
  const effects = new VehicleEffects(scene);
  const interiors = new InteriorManager(scene, assets);
  const vehicles = new VehicleSystem(scene, assets, world.colliders, effects, world.speedBumps);
  vehicles.spawnAll();
  const npcs = new NpcAiSystem(scene, assets);
  npcs.spawnAll();
  const missions = new MissionSystem(scene, sound);

  const playerRaw = assets.cloneSkinned('char_player');
  const playerMesh = assets.fitModel(playerRaw, { targetHeight: 1.8 });
  const playerRig = new CharacterRig(playerRaw);
  scene.add(playerMesh);

  const startX = -58, startZ = 73.5;
  const state = {
    x: startX,
    y: getGroundHeight(startX, startZ, world.speedBumps),
    z: startZ,
    vy: 0,
    yaw: 0.3,
    speed: 0,
    airborne: false,
    cash: 250000,
    hp: 100,
    stamina: 100,
    speedBoost: 0,
    district: 'SUNSET VILLAS',
    qualityMode: 'auto',
    activeQuality: isMobile ? 'balanced' : 'ultra',
    isTransitioning: false,
  };
  sky.setQuality(state.activeQuality);

  const camState = {
    yaw: Math.PI + 0.3,
    pitch: 0.26,
    dist: 6.2,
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

  let currentContextAction = null;

  vehicles.onImpact = (v, impact) => {
    if (v === vehicles.playerVehicle && impact > 9.5) {
      const dmg = Math.min(22, Math.round((impact - 8) * 1.1));
      state.hp = Math.max(0, state.hp - dmg);
      sound.playTone(95, 0.16, 0.08, 'sawtooth');
    }
  };

  const hud = new HudController({
    onFirstGesture: () => sound.unlock(),
    onHorn: () => sound.playHorn(),
    onLights: () => vehicles.toggleHeadlights(),
    onPauseChange: (isPaused) => {
      if (isPaused) sound.updateEngine(false, 0);
    },
    onToggleMute: () => {
      sound.setMuted(!sound.muted);
      return sound.muted;
    },
    onQuality: (mode) => {
      state.qualityMode = mode;
      const target = mode === 'auto' ? (isMobile ? 'balanced' : 'ultra') : mode;
      state.activeQuality = target;
      sky.setQuality(target);
      hud.showToast('KUALITAS VISUAL', `Mode ${mode.toUpperCase()} diterapkan`);
    },
    onTimeJump: (hour) => {
      sky.setTimeOfDay(hour);
      hud.showToast('WAKTU DIUBAH', `Jam kota: ${sky.getClockString()}`);
    },
    onQuickMission: () => {
      if (state.isTransitioning) return;
      if (!missions.active) missions.startNextSuggested();
    },
    onDialogueReply: (txt) => {
      const npc = npcs.activeTalkNpc;
      if (!npc) return;
      const res = npcs.generateReply(npc, txt, {
        cash: state.cash,
        completedCount: missions.completedCount,
        district: state.district,
        speedBoost: state.speedBoost,
      });
      hud.updateDialogueText(res.text);
      if (res.triggerMission) {
        missions.startMission(res.triggerMission);
      }
    },
    onDialogueClose: () => {
      npcs.activeTalkNpc = null;
    },
    onAction: () => handleContextAction(),
  });

  missions.onNotify = (title, sub) => hud.showToast(title, sub);
  missions.onCashEarned = (amt) => {
    state.cash += amt;
  };

  async function handleContextAction() {
    if (state.isTransitioning) return;

    if (hud.dialogueOpen) {
      hud.closeDialogue();
      return;
    }

    if (vehicles.playerVehicle) {
      const out = vehicles.exitVehicle();
      if (out) {
        state.x = out.x;
        state.z = out.z;
        state.y = getGroundHeight(state.x, state.z, world.speedBumps);
        state.yaw = out.yaw;
        state.vy = 0;
        playerMesh.visible = true;
        hud.setDrivingMode(false);
        sound.playDoor();
      }
      return;
    }

    if (!currentContextAction) return;
    const act = currentContextAction;

    if (act.kind === 'car') {
      vehicles.enterVehicle(act.target);
      playerMesh.visible = false;
      hud.setDrivingMode(true, act.target.name);
      sound.playDoor();
      hud.showToast(act.target.name.toUpperCase(), 'Gunakan GAS, REM, TARIK (rem tangan), dan setir');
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
              state.x = ret.returnX;
              state.z = ret.returnZ;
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
              state.x = room.spawn.x;
              state.z = room.spawn.z;
              state.y = 0;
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
      npcs.activeTalkNpc = act.target;
      const open = npcs.getOpeningDialogue(act.target, {
        cash: state.cash,
        completedCount: missions.completedCount,
        district: state.district,
        speedBoost: state.speedBoost,
      });
      hud.openDialogue(act.target, open.text, open.replies);
      return;
    }

    if (act.kind === 'prop') {
      if (act.target.action === 'heal') {
        state.hp = 100;
        state.stamina = 100;
        sound.playCash();
        hud.showToast('STAMINA PENUH', 'Energi & kesehatan dipulihkan.');
      } else if (act.target.action === 'coffee') {
        if (state.cash >= 5000) {
          state.cash -= 5000;
          state.speedBoost = 60;
          state.stamina = 100;
          sound.playCash();
          hud.showToast('KOPI PANAS · -Rp5.000', 'Kecepatan lari meningkat selama 60 detik!');
        } else {
          hud.showToast('UANG KURANG', 'Butuh Rp5.000 untuk membeli Kopi.');
        }
      } else if (act.target.action === 'mission_vip') {
        missions.startMission('vip_delivery');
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
        x = res.x;
        z = res.z;
      }
      return { x, z };
    }

    let x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, nx));
    let z = Math.max(-WORLD_LIMIT, Math.min(109.5, nz));

    // Buildings
    const bRes = resolveAABB(x, z, r, world.colliders);
    x = bRes.x;
    z = bRes.z;

    // Street / utility poles
    if (world.poleColliders) {
      for (let i = 0; i < world.poleColliders.length; i++) {
        const p = world.poleColliders[i];
        const dx = x - p.x, dz = z - p.z;
        const minD = r + p.r;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < minD) {
          x += (dx / d) * (minD - d);
          z += (dz / d) * (minD - d);
        }
      }
    }

    // Parked / moving vehicles
    for (let i = 0; i < vehicles.vehicles.length; i++) {
      const v = vehicles.vehicles[i];
      const dx = x - v.x, dz = z - v.z;
      const minD = r + v.radius * 0.78;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minD) {
        x += (dx / d) * (minD - d);
        z += (dz / d) * (minD - d);
      }
    }

    return { x, z };
  }

  function detectContextAction() {
    if (vehicles.playerVehicle || state.isTransitioning) return null;

    if (interiors.isInside) {
      const room = interiors.activeRoom;
      if (Math.hypot(state.x - room.exit.x, state.z - room.exit.z) < 2.2) {
        return { kind: 'door', isExit: true, shortLabel: 'KELUAR' };
      }
      const nearIndoorNpc = npcs.findNearestNpc(state.x, state.z, room.indoorNpcs, 3.0);
      if (nearIndoorNpc) {
        return { kind: 'npc', target: nearIndoorNpc, shortLabel: 'BICARA' };
      }
      for (const it of room.interactables) {
        if (Math.hypot(state.x - it.x, state.z - it.z) < it.radius) {
          return { kind: 'prop', target: it, shortLabel: 'PAKAI' };
        }
      }
      return null;
    }

    for (const d of world.doors) {
      if (Math.hypot(state.x - d.x, state.z - d.z) < 2.8) {
        return { kind: 'door', isExit: false, target: d, shortLabel: 'MASUK' };
      }
    }
    const nearCar = vehicles.findNearestVehicle(state.x, state.z, 4.4);
    if (nearCar) {
      return { kind: 'car', target: nearCar, shortLabel: 'SETIR' };
    }
    const nearNpc = npcs.findNearestNpc(state.x, state.z, [], 3.6);
    if (nearNpc) {
      return { kind: 'npc', target: nearNpc, shortLabel: 'BICARA' };
    }
    return null;
  }

  /**
   * Step-march camera line-of-sight against building AABBs to prevent clipping inside walls.
   */
  function clipCameraToWorld(origin, target) {
    if (interiors.isInside) {
      const b = interiors.activeRoom.bounds;
      target.x = Math.max(b.minX + 0.35, Math.min(b.maxX - 0.35, target.x));
      target.z = Math.max(b.minZ + 0.35, Math.min(b.maxZ - 0.35, target.z));
      target.y = Math.min(3.85, Math.max(0.95, target.y));
      return;
    }
    const steps = 8;
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dz = target.z - origin.z;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sx = origin.x + dx * t;
      const sz = origin.z + dz * t;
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
  });

  // Expose lightweight performance inspection hook
  window.__COSTA_STATS = () => ({
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    quality: state.activeQuality,
    player: { x: +state.x.toFixed(2), y: +state.y.toFixed(2), z: +state.z.toFixed(2) },
    isInside: interiors.isInside,
    isDriving: Boolean(vehicles.playerVehicle),
  });

  loadScreen.classList.add('done');
  setTimeout(() => loadScreen.remove(), 500);
  hud.showToast('SELAMAT DATANG DI COSTA BAY', 'Dekati Palma GT untuk menyetir atau ketuk MISI');

  let fpsFrames = 0, fpsAccum = 0, currentFps = 60, lowFpsStreak = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (hud.paused) {
      sound.updateEngine(false, 0);
      return;
    }
    elapsed += dt;

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 1.0) {
      currentFps = Math.round(fpsFrames / fpsAccum);
      fpsFrames = 0;
      fpsAccum = 0;
      if (state.qualityMode === 'auto') {
        if (currentFps < 30) {
          lowFpsStreak++;
          if (lowFpsStreak >= 2 && state.activeQuality === 'ultra') {
            state.activeQuality = 'balanced';
            sky.setQuality('balanced');
          } else if (lowFpsStreak >= 4 && state.activeQuality === 'balanced') {
            state.activeQuality = 'battery';
            sky.setQuality('battery');
          }
        } else {
          lowFpsStreak = 0;
        }
      }
    }

    const input = hud.pollInputs();
    if (!hud.dialogueOpen && (Math.abs(input.dYaw) > 0.0001 || Math.abs(input.dPitch) > 0.0001)) {
      camState.yaw += input.dYaw;
      camState.pitch = Math.max(0.06, Math.min(1.05, camState.pitch + input.dPitch));
      camState.manualTimer = 1.8;
    } else if (camState.manualTimer > 0) {
      camState.manualTimer -= dt;
    }

    if (state.speedBoost > 0) state.speedBoost = Math.max(0, state.speedBoost - dt);

    const isDriving = Boolean(vehicles.playerVehicle);
    const groundY = interiors.isInside ? 0 : getGroundHeight(state.x, state.z, world.speedBumps);

    if (hud.dialogueOpen) {
      // Traffic & pedestrians keep living while chatting!
      if (!interiors.isInside) {
        vehicles.update(dt, _noControls, state, sound);
      }
      sound.updateEngine(false, 0);
    } else if (isDriving) {
      vehicles.update(dt, input, null, sound);
      const pv = vehicles.playerVehicle;
      state.x = pv.x;
      state.y = pv.y;
      state.z = pv.z;
      state.yaw = pv.yaw;
      state.speed = Math.abs(pv.speed);
    } else {
      // On-foot movement: Walk 2.2, Jog 4.5, Sprint 7.5 m/s
      const fwdX = -Math.sin(camState.yaw);
      const fwdZ = -Math.cos(camState.yaw);
      const rightX = Math.cos(camState.yaw);
      const rightZ = -Math.sin(camState.yaw);

      const wx = rightX * input.moveX + fwdX * (-input.moveY);
      const wz = rightZ * input.moveX + fwdZ * (-input.moveY);
      const mag = Math.min(1, Math.hypot(wx, wz));

      const canSprint = input.sprint && state.stamina > 4 && mag > 0.35;
      const boostMul = state.speedBoost > 0 ? 1.25 : 1.0;
      const baseMax = canSprint ? 7.5 : (mag < 0.5 ? 2.2 : 4.5);
      const maxSpd = baseMax * boostMul;

      if (canSprint) state.stamina = Math.max(0, state.stamina - dt * 18);
      else state.stamina = Math.min(100, state.stamina + dt * 14);

      const targetSpeed = mag * maxSpd;
      state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 12);

      const prevX = state.x, prevZ = state.z;
      if (mag > 0.06) {
        const targetYaw = Math.atan2(wx, wz);
        let diff = targetYaw - state.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        state.yaw += diff * Math.min(1, dt * 12);

        const nx = state.x + (wx / mag) * state.speed * dt;
        const nz = state.z + (wz / mag) * state.speed * dt;
        const resolved = resolveFootCollisions(nx, nz);
        state.x = resolved.x;
        state.z = resolved.z;
      }

      const movedDist = Math.hypot(state.x - prevX, state.z - prevZ);

      // Jump & Gravity grounded on terrainHeight
      if (input.jump && !state.airborne) {
        state.vy = 7.2;
        state.airborne = true;
      }
      state.vy -= 21.0 * dt;
      state.y += state.vy * dt;
      if (state.y <= groundY) {
        state.y = groundY;
        state.vy = 0;
        state.airborne = false;
      }

      playerMesh.position.set(state.x, state.y, state.z);
      playerMesh.rotation.y = state.yaw;
      playerRig.update(dt, {
        speed: movedDist / dt,
        maxSpeed: 7.5,
        movedDist,
        airborne: state.airborne,
      });
      sound.updateFootsteps(dt, state.speed, state.airborne);

      if (!interiors.isInside) {
        vehicles.update(dt, _noControls, state, sound);
      }
    }

    if (interiors.isInside) {
      interiors.update(dt);
      state.district = interiors.activeRoom.name;
    } else {
      city.update(elapsed);
      npcs.update(dt, elapsed, state, hud.dialogueOpen, vehicles.vehicles);
      state.district = city.getDistrictAt(state.x, state.z);
      effects.update(dt);
    }

    // Pause mission timer during dialogue, pause, or interior fade transition
    const timerPaused = hud.dialogueOpen || hud.paused || state.isTransitioning;
    missions.update(timerPaused ? 0 : dt, elapsed, state, !interiors.isInside);
    sky.update(dt, elapsed, state);

    // Camera follow with anti-clipping
    if (isDriving && camState.manualTimer <= 0 && Math.abs(vehicles.playerVehicle.speed) > 1.0) {
      const desiredYaw = vehicles.playerVehicle.yaw + Math.PI;
      let diff = desiredYaw - camState.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      camState.yaw += diff * Math.min(1, dt * 3.8);
    }

    const targetDist = interiors.isInside ? 4.2 : isDriving ? 8.6 + Math.min(2.2, state.speed * 0.08) : 6.0;
    camState.dist += (targetDist - camState.dist) * Math.min(1, dt * 5);

    const lookY = isDriving ? state.y + 1.5 : state.y + 1.45;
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

    currentContextAction = detectContextAction();
    hud.setContextAction(currentContextAction);

    const step = missions.currentStep;
    const missionDist = step ? Math.hypot(state.x - step.x, state.z - step.z) : 0;
    hud.updateMissionBanner(missions.active, step, missionDist, missions.timeLeft);
    hud.updateStats({
      cash: state.cash,
      district: state.district,
      hp: state.hp,
      stamina: state.stamina,
      speedKmh: isDriving ? Math.abs(vehicles.playerVehicle.speed) * 3.6 : 0,
      fps: currentFps,
    });

    hud.drawRadar({
      playerX: state.x,
      playerZ: state.z,
      camYaw: camState.yaw,
      mapBuildings: world.mapBuildings,
      doors: world.doors,
      vehicles: vehicles.vehicles,
      npcs: npcs.npcs,
      missionStep: step,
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
