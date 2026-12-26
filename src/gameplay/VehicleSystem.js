import * as THREE from 'three';
import {
  ROAD_COORDS,
  WORLD_LIMIT,
  getGroundHeight,
  getLeftLaneOffset,
} from '../world/TerrainHeight.js';
import { buildBajaj } from '../world/ProceduralIndonesia.js';

const CAR_SPECS = {
  underbone_motorcycle: { name: 'Bebek 125', maxSpeed: 28, accel: 24, brake: 29, turnRate: 2.8, radius: 1.05, isBike: true, seatOffset: [0, 0.22, -0.18], pillionOffset: [0, 0.26, -0.62] },
  maxi_scooter_sport:   { name: 'Skutik 160', maxSpeed: 31, accel: 26, brake: 31, turnRate: 2.85, radius: 1.08, isBike: true, seatOffset: [0, 0.20, -0.15], pillionOffset: [0, 0.26, -0.60] },
  bajaj:                { name: 'Bajaj Oranye', maxSpeed: 19, accel: 14, brake: 22, turnRate: 2.75, radius: 1.35, isBike: false, procedural: 'bajaj' },
  becak:                { name: 'Becak Palma', maxSpeed: 13, accel: 10, brake: 18, turnRate: 2.6, radius: 1.25, isBike: false },
  angkot:               { name: 'Angkot 04', maxSpeed: 23, accel: 16, brake: 23, turnRate: 2.15, radius: 1.85, isBike: false },
  pickup_truck:         { name: 'Pikap Bahari', maxSpeed: 24, accel: 17, brake: 23, turnRate: 2.05, radius: 1.95, isBike: false },
  luxury_mpv:           { name: 'MPV Nusantara', maxSpeed: 29, accel: 20, brake: 26, turnRate: 2.15, radius: 2.15, isBike: false },
  city_bus:             { name: 'Bus Kota', maxSpeed: 19, accel: 11, brake: 20, turnRate: 1.55, radius: 3.1, isBus: true },
};

const DIRS = [
  { dx: 1, dz: 0, yaw: Math.PI / 2 },
  { dx: -1, dz: 0, yaw: -Math.PI / 2 },
  { dx: 0, dz: 1, yaw: 0 },
  { dx: 0, dz: -1, yaw: Math.PI },
];

const SIGNAL_INTERSECTIONS = [
  [-28, -28], [28, -28], [-28, 28], [28, 28],
];

const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _wp = new THREE.Vector3();
const _invGroup = new THREE.Matrix4();

/**
 * Indonesian Vehicle Fleet + Arcade Physics + Left-Hand Traffic (Jalur Kiri).
 * Supports:
 * - Asia 3D Assets real 1:1 meter scale (NO targetHeight scaling!)
 * - Strict steerPivot (Y) > spinPivot (X) > mesh wheel rig
 * - Motorbike lean into turns + handlebar steering + seated player & ojek passenger
 * - Masjid Al-Ikhlas Safe Zone vehicle exclusion
 * - Bezier curved intersection turns, traffic signals, 4s deadlock breaker
 * - Head-to-head AI Race Rival support
 */
export class VehicleSystem {
  constructor(scene, assets, colliders, effects = null, speedBumps = null, safeZones = []) {
    this.scene = scene;
    this.assets = assets;
    this.colliders = colliders;
    this.effects = effects;
    this.speedBumps = speedBumps;
    this.safeZones = safeZones;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.vehicles = [];
    this.playerVehicle = null;
    this.rivalVehicle = null;
    this.rivalWaypoints = null;
    this.rivalWpIdx = 0;

    this.signalTimer = 0;
    this.signalPhase = 0;
    this.onImpact = null;
    this.fxTimer = 0;
  }

  getSignalState(axisNS) {
    if (axisNS) return this.signalPhase === 0 ? 'green' : this.signalPhase === 1 ? 'yellow' : 'red';
    return this.signalPhase === 2 ? 'green' : this.signalPhase === 3 ? 'yellow' : 'red';
  }

  spawnAll() {
    // Hero parked Indonesian vehicles around key districts
    this.spawnCar('underbone_motorcycle', -55.5, 72.5, Math.PI / 2, false); // Kampung Melati (player's starter motor!)
    this.spawnCar('angkot', -18, 22, 0, false);                              // Alun-Alun angkot stand
    this.spawnCar('pickup_truck', 50, 72.5, Math.PI / 2, false);             // Pelabuhan Bahari fish pickup
    this.spawnCar('becak', 14, 71.5, -Math.PI / 2, false);                   // Pantai Palma becak
    this.spawnCar('bajaj', -16, 73.5, Math.PI / 2, false);                   // Fictional orange bajaj at Pantai Palma!

    // 8 AI vehicles cruising Indonesian LEFT-HAND lanes
    const trafficDefs = [
      ['angkot', -84, -40, 2],
      ['pickup_truck', -84, 38, 3],
      ['angkot', -28, -55, 2],
      ['underbone_motorcycle', -28, 45, 3],
      ['city_bus', 28, -45, 2],
      ['pickup_truck', 28, 35, 3],
      ['angkot', 84, -32, 2],
      ['bajaj', -45, 84, 0],
    ];
    trafficDefs.forEach(([key, x, z, dirIdx], i) => {
      const d = DIRS[dirIdx];
      const { ox, oz } = getLeftLaneOffset(d.dx, d.dz, 3.1);
      const car = this.spawnCar(key, x + ox, z + oz, d.yaw, true);
      if (car) {
        car.aiDirIdx = dirIdx;
        car.aiCruiseSpeed = key === 'city_bus' ? 7.5 : key === 'bajaj' ? 7.0 : 9.0 + (i % 3) * 1.4;
      }
    });
  }

  spawnOwnedVehicle(modelKey, x, z, yaw = 0) {
    const car = this.spawnCar(modelKey, x, z, yaw, false);
    return car;
  }

  spawnRivalForRace(waypoints) {
    this.clearRival();
    const start = waypoints[0];
    const next = waypoints[1];
    const yaw = Math.atan2(next.x - start.x, next.z - start.z);
    const car = this.spawnCar('pickup_truck', start.x - 3.5, start.z, yaw, false);
    if (!car) return null;
    car.isRival = true;
    // Tint rival bright racing yellow-gold so it stands out
    car.chassisPivot.traverse((o) => {
      if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !/(glass|wheel|tire)/i.test(o.material.name || '')) {
        const m = o.material.clone();
        m.color.setHex(0xeab308);
        o.material = m;
      }
    });
    this.rivalVehicle = car;
    this.rivalWaypoints = waypoints;
    this.rivalWpIdx = 1;
    return car;
  }

  clearRival() {
    if (!this.rivalVehicle) return;
    this.root.remove(this.rivalVehicle.group);
    const idx = this.vehicles.indexOf(this.rivalVehicle);
    if (idx >= 0) this.vehicles.splice(idx, 1);
    this.rivalVehicle = null;
    this.rivalWaypoints = null;
    this.rivalWpIdx = 0;
  }

  wrapWheelNode(nodeObj, canSteer) {
    if (!nodeObj || !nodeObj.parent) return null;
    const parent = nodeObj.parent;
    parent.updateMatrixWorld(true);

    // Compute bounding box of the whole wheel mesh/group
    const bb = new THREE.Box3().setFromObject(nodeObj);
    if (bb.isEmpty()) return null;
    bb.getCenter(_center);
    bb.getSize(_size);
    const radius = Math.max(0.22, _size.y * 0.5);

    // Convert world center back into parent local space
    const localCenter = parent.worldToLocal(_center.clone());

    const steerPivot = new THREE.Group();
    steerPivot.name = `steer_${nodeObj.name}`;
    steerPivot.position.copy(localCenter);

    const spinPivot = new THREE.Group();
    spinPivot.name = `spin_${nodeObj.name}`;
    steerPivot.add(spinPivot);

    const delta = nodeObj.position.clone().sub(localCenter);
    parent.remove(nodeObj);
    nodeObj.position.copy(delta);
    spinPivot.add(nodeObj);
    parent.add(steerPivot);

    return { steerPivot, spinPivot, canSteer, radius, localX: 0, localZ: 0 };
  }

  spawnCar(key, x, z, yaw, isAi) {
    const spec = CAR_SPECS[key] || CAR_SPECS.angkot;
    let raw;
    if (spec.procedural === 'bajaj') {
      raw = buildBajaj();
    } else if (this.assets.has(key)) {
      raw = this.assets.cloneStatic(key);
    } else {
      return null;
    }

    const group = new THREE.Group();
    const chassisPivot = new THREE.Group();
    group.add(chassisPivot);
    // Keep 1:1 native meter scale for asia-3d-assets & procedural vehicles
    chassisPivot.add(raw);

    // Wrap separate wheels (and handlebar 'steering' on motorbikes!)
    const wheelNodes = [];
    let handlebarNode = null;
    const wheelTargets = [];
    raw.traverse((obj) => {
      const n = (obj.name || '').toLowerCase();
      if (n === 'steering' || n.includes('handlebar')) {
        handlebarNode = obj;
      } else if (obj.isMesh && n.includes('wheel_')) {
        wheelTargets.push({ obj, canSteer: n.includes('front') });
      }
    });
    // Fallback if wheel_* is a Group rather than Mesh
    if (wheelTargets.length === 0) {
      raw.traverse((obj) => {
        const n = (obj.name || '').toLowerCase();
        if (n.startsWith('wheel_') && !n.startsWith('steer_') && !n.startsWith('spin_')) {
          wheelTargets.push({ obj, canSteer: n.includes('front') });
        }
      });
    }
    for (const item of wheelTargets) {
      const rig = this.wrapWheelNode(item.obj, item.canSteer);
      if (rig) wheelNodes.push(rig);
    }

    // Store wheel local offsets relative to vehicle root for per-wheel getGroundHeight sampling
    group.updateMatrixWorld(true);
    _invGroup.copy(group.matrixWorld).invert();
    for (let i = 0; i < wheelNodes.length; i++) {
      wheelNodes[i].steerPivot.getWorldPosition(_wp);
      _wp.applyMatrix4(_invGroup);
      wheelNodes[i].localX = _wp.x;
      wheelNodes[i].localZ = _wp.z;
    }

    // Lightweight headlights & brake lights
    const frontZ = spec.isBus ? 5.95 : spec.isBike ? 0.92 : key === 'bajaj' ? 1.48 : 1.95;
    const rearZ = spec.isBus ? -5.95 : spec.isBike ? -0.92 : key === 'bajaj' ? -1.2 : -1.95;
    const lampW = spec.isBike ? 0.16 : 0.28;
    const lampGeo = new THREE.BoxGeometry(lampW, 0.14, 0.08);
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const tlL = new THREE.Mesh(lampGeo, tlMat);
    const tlR = new THREE.Mesh(lampGeo, tlMat);
    tlL.position.set(spec.isBike ? 0 : -0.58, spec.isBike ? 0.72 : 0.68, rearZ);
    tlR.position.set(spec.isBike ? 0 : 0.58, spec.isBike ? 0.72 : 0.68, rearZ);
    tlL.visible = false;
    tlR.visible = false;

    const beamGeo = new THREE.ConeGeometry(spec.isBike ? 1.6 : 2.5, 11, 12, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })
    );
    beam.position.set(0, 0.58, frontZ + 5.2);
    beam.visible = false;

    chassisPivot.add(tlL, tlR, beam);

    const gy = getGroundHeight(x, z, this.speedBumps);
    group.position.set(x, gy, z);
    group.rotation.y = yaw;
    this.root.add(group);

    const vehicle = {
      key,
      name: spec.name,
      spec,
      group,
      chassisPivot,
      wheelNodes,
      handlebarNode,
      beam,
      taillights: [tlL, tlR],
      headlightsOn: false,
      x, y: gy, z, yaw,
      speed: 0, vx: 0, vz: 0, prevSpeed: 0,
      steerAngle: 0,
      chassisPitch: 0, chassisRoll: 0, suspVel: 0,
      health: 100,
      isAi,
      isRival: false,
      aiDirIdx: 0,
      aiCruiseSpeed: 9.5,
      aiTurnCooldown: 0,
      aiStuckTimer: 0,
      curve: null,
      radius: spec.radius,
    };
    this.vehicles.push(vehicle);
    return vehicle;
  }

  findNearestVehicle(x, z, maxDist = 4.5) {
    let best = null, bestD = maxDist;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.isRival) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  enterVehicle(v) {
    this.playerVehicle = v;
    v.isAi = false;
    v.curve = null;
    v.speed *= 0.5;
    v.vx = Math.sin(v.yaw) * v.speed;
    v.vz = Math.cos(v.yaw) * v.speed;
  }

  /**
   * Indonesia right-hand drive: exit on the RIGHT side of vehicle.
   */
  exitVehicle() {
    const v = this.playerVehicle;
    if (!v) return null;
    this.playerVehicle = null;
    v.beam.visible = false;
    v.headlightsOn = false;
    const dist = v.spec.isBike ? 1.35 : 2.3;
    const rightX = -Math.cos(v.yaw) * dist;
    const rightZ = Math.sin(v.yaw) * dist;
    return {
      x: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, v.x + rightX)),
      z: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, v.z + rightZ)),
      yaw: v.yaw,
    };
  }

  toggleHeadlights() {
    if (!this.playerVehicle) return false;
    this.playerVehicle.headlightsOn = !this.playerVehicle.headlightsOn;
    this.playerVehicle.beam.visible = this.playerVehicle.headlightsOn;
    return this.playerVehicle.headlightsOn;
  }

  resolveBuildingCollision(v, nextX, nextZ, vx, vz) {
    const pad = v.radius * 0.85;
    let x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, nextX));
    let z = Math.max(-WORLD_LIMIT, Math.min(91.5, nextZ));
    let outVx = vx, outVz = vz;
    let maxImpact = 0;

    if (x !== nextX) {
      const nx = x > nextX ? 1 : -1;
      const vn = outVx * nx;
      if (vn < 0) { maxImpact = Math.max(maxImpact, -vn); outVx -= vn * nx; }
    }
    if (z !== nextZ) {
      const nz = z > nextZ ? 1 : -1;
      const vn = outVz * nz;
      if (vn < 0) { maxImpact = Math.max(maxImpact, -vn); outVz -= vn * nz; }
    }

    // Prevent ANY vehicle from entering Masjid Al-Ikhlas Safe Zone!
    for (let i = 0; i < this.safeZones.length; i++) {
      const sz = this.safeZones[i];
      const dx = x - sz.x, dz = z - sz.z;
      const minD = sz.r + pad * 0.5;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minD) {
        const nx = dx / d, nz = dz / d;
        x = sz.x + nx * minD;
        z = sz.z + nz * minD;
        const dot = outVx * nx + outVz * nz;
        if (dot < 0) { outVx -= dot * nx; outVz -= dot * nz; }
      }
    }

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (x + pad > c.minX && x - pad < c.maxX && z + pad > c.minZ && z - pad < c.maxZ) {
        const dxMin = Math.abs((x + pad) - c.minX);
        const dxMax = Math.abs(c.maxX - (x - pad));
        const dzMin = Math.abs((z + pad) - c.minZ);
        const dzMax = Math.abs(c.maxZ - (z - pad));
        const m = Math.min(dxMin, dxMax, dzMin, dzMax);
        let nx = 0, nz = 0;
        if (m === dxMin) { x = c.minX - pad; nx = -1; }
        else if (m === dxMax) { x = c.maxX + pad; nx = 1; }
        else if (m === dzMin) { z = c.minZ - pad; nz = -1; }
        else { z = c.maxZ + pad; nz = 1; }

        const dot = outVx * nx + outVz * nz;
        if (dot < 0) {
          maxImpact = Math.max(maxImpact, -dot);
          outVx -= dot * nx;
          outVz -= dot * nz;
        }
      }
    }
    return { x, z, vx: outVx, vz: outVz, impact: maxImpact };
  }

  updateTrafficSignals(dt) {
    this.signalTimer += dt;
    const durations = [10, 2, 10, 2];
    if (this.signalTimer >= durations[this.signalPhase]) {
      this.signalTimer -= durations[this.signalPhase];
      this.signalPhase = (this.signalPhase + 1) % 4;
    }
  }

  update(dt, controls, playerPos, sound) {
    this.updateTrafficSignals(dt);
    this.fxTimer += dt;

    const pv = this.playerVehicle;
    if (pv) {
      const { throttle, brake, steer, handbrake } = controls;
      const sp = pv.spec;
      pv.prevSpeed = pv.speed;

      const healthMul = pv.health < 25 ? 0.65 : pv.health < 55 ? 0.85 : 1.0;
      const maxSpd = sp.maxSpeed * healthMul;

      if (throttle > 0.05) pv.speed += throttle * sp.accel * dt;
      else if (brake > 0.05) {
        if (pv.speed > 1.2) pv.speed -= brake * sp.brake * dt;
        else pv.speed -= brake * (sp.accel * 0.62) * dt;
      } else {
        pv.speed *= Math.max(0, 1 - dt * 2.1);
        if (Math.abs(pv.speed) < 0.06) pv.speed = 0;
      }
      if (handbrake) pv.speed *= Math.max(0, 1 - dt * 3.8);
      pv.speed = Math.max(-9.5, Math.min(maxSpd, pv.speed));

      const targetSteer = -steer * 0.44;
      pv.steerAngle += (targetSteer - pv.steerAngle) * Math.min(1, dt * 8.5);
      const speedFactor = Math.min(1, Math.abs(pv.speed) / 4.2);
      const revSign = pv.speed >= -0.05 ? 1 : -1;
      const driftBoost = handbrake ? 1.42 : 1.0;
      pv.yaw += (pv.steerAngle / 0.44) * sp.turnRate * driftBoost * speedFactor * revSign * dt;

      const fx = Math.sin(pv.yaw), fz = Math.cos(pv.yaw);
      let vx = fx * pv.speed;
      let vz = fz * pv.speed;

      const res = this.resolveBuildingCollision(pv, pv.x + vx * dt, pv.z + vz * dt, vx, vz);
      pv.x = res.x; pv.z = res.z;
      vx = res.vx; vz = res.vz;

      if (res.impact > 0.2) {
        pv.speed = vx * fx + vz * fz;
        if (res.impact > 8.5) {
          pv.health = Math.max(0, pv.health - (res.impact - 7) * 1.4);
          if (this.onImpact) this.onImpact(pv, res.impact);
        }
      }

      for (let i = 0; i < this.vehicles.length; i++) {
        const other = this.vehicles[i];
        if (other === pv) continue;
        const dx = pv.x - other.x, dz = pv.z - other.z;
        const minDist = (pv.radius + other.radius) * 0.85;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist, nz = dz / dist;
          const overlap = minDist - dist;
          pv.x += nx * overlap * 0.55; pv.z += nz * overlap * 0.55;
          other.x -= nx * overlap * 0.45; other.z -= nz * overlap * 0.45;
          const relVn = (vx - other.vx) * nx + (vz - other.vz) * nz;
          if (relVn < 0) {
            const imp = -relVn;
            vx -= relVn * nx * 0.6; vz -= relVn * nz * 0.6;
            pv.speed = vx * fx + vz * fz;
            other.vx += relVn * nx * 0.4; other.vz += relVn * nz * 0.4;
            other.speed = other.vx * Math.sin(other.yaw) + other.vz * Math.cos(other.yaw);
            if (imp > 8.0) {
              pv.health = Math.max(0, pv.health - (imp - 6) * 1.1);
              if (this.onImpact) this.onImpact(pv, imp);
            }
          }
        }
      }

      pv.vx = Math.sin(pv.yaw) * pv.speed;
      pv.vz = Math.cos(pv.yaw) * pv.speed;
      pv.taillights[0].visible = brake > 0.1 || handbrake;
      pv.taillights[1].visible = brake > 0.1 || handbrake;

      const isDrifting = (handbrake && Math.abs(pv.speed) > 4.5) || (brake > 0.5 && pv.speed > 10);
      if (this.effects && isDrifting && this.fxTimer >= 0.045) {
        const bx = pv.x - fx * (sp.isBike ? 0.7 : 1.25);
        const bz = pv.z - fz * (sp.isBike ? 0.7 : 1.25);
        this.effects.spawnSkid(bx, bz, pv.yaw, this.speedBumps);
        this.effects.spawnSmoke(bx, pv.y + 0.18, bz, (Math.random() - 0.5) * 0.7, 0.9, (Math.random() - 0.5) * 0.7, 0.6, 0.7, 0xf0ece2);
        this.fxTimer = 0;
      }

      if (sound) sound.updateEngine(true, pv.speed / sp.maxSpeed);
    } else if (sound) {
      sound.updateEngine(false, 0);
    }

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.isRival && this.rivalWaypoints) {
        this.updateRivalCar(v, dt);
      } else if (v.isAi) {
        this.updateAiCar(v, dt, playerPos);
      } else if (v !== pv) {
        if (Math.abs(v.speed) > 0.05) {
          v.speed *= Math.max(0, 1 - dt * 3.4);
          const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
          const res = this.resolveBuildingCollision(v, v.x + fx * v.speed * dt, v.z + fz * v.speed * dt, fx * v.speed, fz * v.speed);
          v.x = res.x; v.z = res.z; v.vx = res.vx; v.vz = res.vz;
          v.speed = v.vx * fx + v.vz * fz;
        } else {
          v.speed = 0; v.vx = 0; v.vz = 0;
        }
        v.taillights[0].visible = false;
        v.taillights[1].visible = false;
      }

      if (this.effects && v.health < 45 && Math.random() < dt * 4.5) {
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
        this.effects.spawnSmoke(v.x + fx * 1.1, v.y + 0.95, v.z + fz * 1.1, (Math.random() - 0.5) * 0.5, 1.4, (Math.random() - 0.5) * 0.5, 1.0, 0.65, v.health < 20 ? 0x454545 : 0xb8b8b8);
      }

      // Per-wheel terrain elevation & spring suspension
      const cosY = Math.cos(v.yaw), sinY = Math.sin(v.yaw);
      let sumY = 0;
      if (v.wheelNodes.length > 0) {
        for (let k = 0; k < v.wheelNodes.length; k++) {
          const w = v.wheelNodes[k];
          const wx = v.x + w.localX * cosY + w.localZ * sinY;
          const wz = v.z - w.localX * sinY + w.localZ * cosY;
          sumY += getGroundHeight(wx, wz, this.speedBumps);
        }
      }
      const targetGroundY = v.wheelNodes.length > 0 ? (sumY / v.wheelNodes.length) : getGroundHeight(v.x, v.z, this.speedBumps);
      const force = (targetGroundY - v.y) * 95 - v.suspVel * 12;
      v.suspVel += force * dt;
      v.y += v.suspVel * dt;
      if (Math.abs(v.y - targetGroundY) > 0.35) v.y = targetGroundY;

      const accel = (v.speed - v.prevSpeed) / Math.max(0.001, dt);
      v.prevSpeed = v.speed;
      const targetPitch = Math.max(-0.06, Math.min(0.06, -accel * 0.003));
      // Motorbikes lean dramatically into turns!
      const rollStrength = v.spec.isBike ? 0.55 : 0.14;
      const targetRoll = -v.steerAngle * Math.min(1, Math.abs(v.speed) / 14) * rollStrength;
      v.chassisPitch += (targetPitch - v.chassisPitch) * Math.min(1, dt * 10);
      v.chassisRoll += (targetRoll - v.chassisRoll) * Math.min(1, dt * 10);

      v.group.position.set(v.x, v.y, v.z);
      v.group.rotation.y = v.yaw;
      v.chassisPivot.rotation.x = v.chassisPitch;
      v.chassisPivot.rotation.z = v.chassisRoll;

      if (v.handlebarNode) {
        v.handlebarNode.rotation.y = v.steerAngle * 0.9;
      }

      for (let k = 0; k < v.wheelNodes.length; k++) {
        const w = v.wheelNodes[k];
        w.spinPivot.rotation.x += (v.speed * dt) / Math.max(0.2, w.radius);
        if (w.canSteer) w.steerPivot.rotation.y = v.steerAngle;
      }
    }
  }

  updateRivalCar(v, dt) {
    const wp = this.rivalWaypoints[this.rivalWpIdx];
    if (!wp) { v.speed *= 0.92; return; }
    const dx = wp.x - v.x, dz = wp.z - v.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 6.5) {
      this.rivalWpIdx++;
      if (this.rivalWpIdx >= this.rivalWaypoints.length) {
        v.speed = 0;
        return;
      }
    }
    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - v.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    v.yaw += diff * Math.min(1, dt * 4.5);
    v.steerAngle = Math.max(-0.4, Math.min(0.4, diff * 0.8));
    const targetSpd = Math.abs(diff) > 0.6 ? 12 : 18.5;
    v.speed += (targetSpd - v.speed) * Math.min(1, dt * 2.5);
    v.x += Math.sin(v.yaw) * v.speed * dt;
    v.z += Math.cos(v.yaw) * v.speed * dt;
    v.vx = Math.sin(v.yaw) * v.speed;
    v.vz = Math.cos(v.yaw) * v.speed;
  }

  updateAiCar(v, dt, playerPos) {
    v.aiTurnCooldown = Math.max(0, v.aiTurnCooldown - dt);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);

    let blocked = false;
    if (playerPos) {
      const px = playerPos.x - v.x, pz = playerPos.z - v.z;
      const fwd = px * fx + pz * fz;
      const lat = Math.abs(px * fz - pz * fx);
      if (fwd > 0 && fwd < 7.2 && lat < 2.5) blocked = true;
    }
    if (!blocked) {
      for (let i = 0; i < this.vehicles.length; i++) {
        const other = this.vehicles[i];
        if (other === v) continue;
        const ox = other.x - v.x, oz = other.z - v.z;
        const fwd = ox * fx + oz * fz;
        const lat = Math.abs(ox * fz - oz * fx);
        if (fwd > 0 && fwd < 8.5 && lat < 2.4) { blocked = true; break; }
      }
    }

    if (!blocked && !v.curve) {
      const d = DIRS[v.aiDirIdx];
      const axisNS = d.dz !== 0;
      const sig = this.getSignalState(axisNS);
      if (sig === 'red' || sig === 'yellow') {
        for (let i = 0; i < SIGNAL_INTERSECTIONS.length; i++) {
          const [ix, iz] = SIGNAL_INTERSECTIONS[i];
          const toX = ix - v.x, toZ = iz - v.z;
          const distAhead = toX * d.dx + toZ * d.dz;
          const lat = Math.abs(toX * d.dz - toZ * d.dx);
          if (lat < 6.0 && distAhead > 7.0 && distAhead < 11.5) { blocked = true; break; }
        }
      }
    }

    if (blocked && Math.abs(v.speed) < 0.35) {
      v.aiStuckTimer += dt;
      if (v.aiStuckTimer > 4.0) { blocked = false; v.aiStuckTimer = 0; }
    } else {
      v.aiStuckTimer = 0;
    }

    const targetSpd = blocked ? 0 : (v.curve ? Math.min(7.5, v.aiCruiseSpeed) : v.aiCruiseSpeed);
    v.speed += (targetSpd - v.speed) * Math.min(1, dt * (blocked ? 5.5 : 2.3));
    v.taillights[0].visible = blocked;
    v.taillights[1].visible = blocked;

    if (v.curve) {
      const c = v.curve;
      c.t += (v.speed * dt) / Math.max(2.0, c.len);
      if (c.t >= 1) {
        v.x = c.p2x; v.z = c.p2z;
        v.aiDirIdx = c.nextDirIdx;
        v.yaw = DIRS[c.nextDirIdx].yaw;
        v.curve = null;
        v.aiTurnCooldown = 1.8;
      } else {
        const u = 1 - c.t;
        v.x = u * u * c.p0x + 2 * u * c.t * c.p1x + c.t * c.t * c.p2x;
        v.z = u * u * c.p0z + 2 * u * c.t * c.p1z + c.t * c.t * c.p2z;
        const tx = 2 * u * (c.p1x - c.p0x) + 2 * c.t * (c.p2x - c.p1x);
        const tz = 2 * u * (c.p1z - c.p0z) + 2 * c.t * (c.p2z - c.p1z);
        if (Math.hypot(tx, tz) > 0.01) {
          let diff = Math.atan2(tx, tz) - v.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          v.yaw += diff * Math.min(1, dt * 8);
          v.steerAngle = Math.max(-0.38, Math.min(0.38, diff * 1.1));
        }
      }
      v.vx = Math.sin(v.yaw) * v.speed;
      v.vz = Math.cos(v.yaw) * v.speed;
      return;
    }

    const d = DIRS[v.aiDirIdx];
    v.x += fx * v.speed * dt;
    v.z += fz * v.speed * dt;

    const { ox, oz } = getLeftLaneOffset(d.dx, d.dz, 3.1);
    if (d.dx !== 0) {
      let nearestZ = ROAD_COORDS[0], bestD = Math.abs(nearestZ - v.z);
      for (let i = 1; i < ROAD_COORDS.length; i++) {
        const dd = Math.abs(ROAD_COORDS[i] - v.z);
        if (dd < bestD) { bestD = dd; nearestZ = ROAD_COORDS[i]; }
      }
      v.z += ((nearestZ + oz) - v.z) * Math.min(1, dt * 4.5);
    } else {
      let nearestX = ROAD_COORDS[0], bestD = Math.abs(nearestX - v.x);
      for (let i = 1; i < ROAD_COORDS.length; i++) {
        const dd = Math.abs(ROAD_COORDS[i] - v.x);
        if (dd < bestD) { bestD = dd; nearestX = ROAD_COORDS[i]; }
      }
      v.x += ((nearestX + ox) - v.x) * Math.min(1, dt * 4.5);
    }

    if (v.aiTurnCooldown <= 0) {
      let nearX = null, nearZ = null;
      for (let i = 0; i < ROAD_COORDS.length; i++) {
        if (Math.abs(v.x - ROAD_COORDS[i]) < 7.6) nearX = ROAD_COORDS[i];
        if (Math.abs(v.z - ROAD_COORDS[i]) < 7.6) nearZ = ROAD_COORDS[i];
      }
      if (nearX !== null && nearZ !== null) {
        const distCenter = (nearX - v.x) * d.dx + (nearZ - v.z) * d.dz;
        if (distCenter > 2.5 && distCenter < 7.2) {
          const candidates = [];
          for (let idx = 0; idx < DIRS.length; idx++) {
            const nd = DIRS[idx];
            if (nd.dx === -d.dx && nd.dz === -d.dz) continue;
            const nextX = nearX + nd.dx * 56;
            const nextZ = nearZ + nd.dz * 56;
            if (nextX >= -86 && nextX <= 86 && nextZ >= -86 && nextZ <= 86) candidates.push(idx);
          }
          if (candidates.length > 0) {
            const nextDirIdx = candidates[Math.floor(Math.random() * candidates.length)];
            if (nextDirIdx !== v.aiDirIdx) {
              const nd = DIRS[nextDirIdx];
              const noff = getLeftLaneOffset(nd.dx, nd.dz, 3.1);
              const p2x = nearX + nd.dx * 7.6 + noff.ox;
              const p2z = nearZ + nd.dz * 7.6 + noff.oz;
              v.curve = {
                p0x: v.x, p0z: v.z,
                p1x: nearX + ox * 0.65 + noff.ox * 0.35,
                p1z: nearZ + oz * 0.65 + noff.oz * 0.35,
                p2x, p2z, t: 0,
                len: Math.hypot(p2x - v.x, p2z - v.z) * 1.15,
                nextDirIdx,
              };
            } else {
              v.aiTurnCooldown = 2.0;
            }
          }
        }
      }
    }

    let diff = d.yaw - v.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    v.yaw += diff * Math.min(1, dt * 6.5);
    v.steerAngle = Math.max(-0.35, Math.min(0.35, diff * 0.6));
    v.vx = fx * v.speed;
    v.vz = fz * v.speed;
  }
}
