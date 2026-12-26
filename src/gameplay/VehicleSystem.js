import * as THREE from 'three';
import {
  ROAD_COORDS,
  WORLD_LIMIT,
  getGroundHeight,
  getLeftLaneOffset,
} from '../world/TerrainHeight.js';

const CAR_SPECS = {
  car_sports: { name: 'Palma GT', maxSpeed: 31, accel: 21, brake: 28, turnRate: 2.3, scale: 1.48, radius: 1.85 },
  car_sedan:  { name: 'Costa Sedan', maxSpeed: 25, accel: 17, brake: 24, turnRate: 2.15, scale: 1.46, radius: 1.85 },
  car_taxi:   { name: 'Bay Cab', maxSpeed: 26, accel: 18, brake: 24, turnRate: 2.2, scale: 1.46, radius: 1.85 },
  car_suv:    { name: 'Solara SUV', maxSpeed: 24, accel: 16, brake: 23, turnRate: 2.0, scale: 1.52, radius: 1.95 },
  car_truck:  { name: 'Express Van', maxSpeed: 21, accel: 13, brake: 21, turnRate: 1.8, scale: 1.56, radius: 2.05 },
};

// +Z forward, +Y up: East(+X), West(-X), South(+Z), North(-Z)
const DIRS = [
  { dx: 1, dz: 0, yaw: Math.PI / 2 },
  { dx: -1, dz: 0, yaw: -Math.PI / 2 },
  { dx: 0, dz: 1, yaw: 0 },
  { dx: 0, dz: -1, yaw: Math.PI },
];

// Central signalized intersections
const SIGNAL_INTERSECTIONS = [
  [-28, -28], [28, -28], [-28, 28], [28, 28],
];

// Pre-allocated scratch objects (zero allocations inside update loop)
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/**
 * Arcade GTA vehicle physics with:
 * - Proper wheel rig: steerPivot (Y) > spinPivot (X) > mesh, radius from Box3
 * - Per-wheel terrain elevation sampling + visual spring suspension
 * - Impulse-normal collision (no per-frame 0.35 / 0.72 multiplication)
 * - Indonesian Left-Hand Traffic (Jalur Kiri), right-side exit, curved Bezier turns,
 *   traffic light phases, and 4s deadlock breaker.
 */
export class VehicleSystem {
  constructor(scene, assets, colliders, effects = null, speedBumps = null) {
    this.scene = scene;
    this.assets = assets;
    this.colliders = colliders;
    this.effects = effects;
    this.speedBumps = speedBumps;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.vehicles = [];
    this.playerVehicle = null;
    this.signalTimer = 0;
    this.signalPhase = 0; // 0: NS green, 1: NS yellow, 2: EW green, 3: EW yellow
    this.onImpact = null; // (vehicle, impactSpeed) => void
    this.fxTimer = 0;
  }

  getSignalState(axisNS) {
    // phase durations: 0=10s (NS green), 1=2s (NS yellow), 2=10s (EW green), 3=2s (EW yellow)
    if (axisNS) {
      if (this.signalPhase === 0) return 'green';
      if (this.signalPhase === 1) return 'yellow';
      return 'red';
    } else {
      if (this.signalPhase === 2) return 'green';
      if (this.signalPhase === 3) return 'yellow';
      return 'red';
    }
  }

  spawnAll() {
    // Parked hero vehicles
    this.spawnCar('car_sports', -52, 74.5, Math.PI / 2, false);
    this.spawnCar('car_suv', 12, 74.5, -Math.PI / 2, false);
    this.spawnCar('car_taxi', -18, 22, 0, false);
    this.spawnCar('car_truck', 74, 62, Math.PI, false);
    this.spawnCar('car_sedan', -74, -18, 0, false);

    // 10 AI vehicles placed on Indonesian LEFT-HAND lanes
    const trafficPool = ['car_sedan', 'car_taxi', 'car_suv', 'car_sports', 'car_truck'];
    const starts = [
      [-84, -42, 2], [-84, 38, 3],
      [-28, -55, 2], [-28, 45, 3],
      [28, -45, 2],  [28, 35, 3],
      [84, -32, 2],  [84, 48, 3],
      [-45, 84, 0],  [40, -28, 1],
    ];
    starts.forEach(([x, z, dirIdx], i) => {
      const key = trafficPool[i % trafficPool.length];
      const d = DIRS[dirIdx];
      const { ox, oz } = getLeftLaneOffset(d.dx, d.dz, 3.1);
      const car = this.spawnCar(key, x + ox, z + oz, d.yaw, true);
      car.aiDirIdx = dirIdx;
      car.aiCruiseSpeed = 9.2 + (i % 3) * 1.5;
      car.aiTurnCooldown = 0;
    });
  }

  /**
   * Builds steerPivot (Y) > spinPivot (X) > mesh without overwriting wheel group transforms.
   */
  wrapWheelNode(meshObj, canSteer) {
    if (!meshObj || !meshObj.parent) return null;
    const parent = meshObj.parent;

    parent.updateMatrixWorld(true);
    meshObj.geometry.computeBoundingBox();
    meshObj.geometry.boundingBox.getCenter(_center);
    meshObj.geometry.boundingBox.getSize(_size);
    const rawRadius = Math.max(0.18, (_size.y * 0.5) * Math.abs(meshObj.scale.y || 1));

    const steerPivot = new THREE.Group();
    steerPivot.name = `steer_${meshObj.name}`;
    steerPivot.position.copy(meshObj.position).add(_center);

    const spinPivot = new THREE.Group();
    spinPivot.name = `spin_${meshObj.name}`;
    steerPivot.add(spinPivot);

    // Offset child mesh so its local center sits cleanly at spinPivot origin
    const localPos = meshObj.position.clone().sub(steerPivot.position);
    parent.remove(meshObj);
    meshObj.position.copy(localPos);
    spinPivot.add(meshObj);
    parent.add(steerPivot);

    // Convert wheel offset to vehicle root space for ground sampling later
    steerPivot.updateMatrixWorld(true);
    return { steerPivot, spinPivot, canSteer, radius: rawRadius, localX: 0, localZ: 0 };
  }

  spawnCar(key, x, z, yaw, isAi) {
    const spec = CAR_SPECS[key] || CAR_SPECS.car_sedan;
    const raw = this.assets.cloneStatic(key);
    const group = new THREE.Group();
    const chassisPivot = new THREE.Group();
    group.add(chassisPivot);

    const fitted = this.assets.fitModel(raw, { scale: spec.scale });
    chassisPivot.add(fitted);

    // Wrap each wheel into steerPivot > spinPivot > mesh
    const wheelNodes = [];
    const foundMeshes = [];
    raw.traverse((obj) => {
      if (!obj.isMesh) return;
      const n = (obj.name || '').toLowerCase();
      if (n.includes('wheel_')) {
        foundMeshes.push({ obj, canSteer: n.includes('front') });
      }
    });
    for (const item of foundMeshes) {
      const rig = this.wrapWheelNode(item.obj, item.canSteer);
      if (rig) wheelNodes.push(rig);
    }

    // Store wheel local offsets relative to vehicle root for per-wheel getGroundHeight sampling
    group.updateMatrixWorld(true);
    const invGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const wp = new THREE.Vector3();
    for (const w of wheelNodes) {
      w.steerPivot.getWorldPosition(wp);
      wp.applyMatrix4(invGroup);
      w.localX = wp.x;
      w.localZ = wp.z;
      w.radius = Math.max(0.24, w.radius * spec.scale);
    }

    // Headlights & brake lights
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4cc });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const lampGeo = new THREE.BoxGeometry(0.32, 0.16, 0.08);
    const hlL = new THREE.Mesh(lampGeo, headMat);
    const hlR = new THREE.Mesh(lampGeo, headMat);
    hlL.position.set(-0.62, 0.62, 1.82);
    hlR.position.set(0.62, 0.62, 1.82);
    const tlL = new THREE.Mesh(lampGeo, tailMat);
    const tlR = new THREE.Mesh(lampGeo, tailMat);
    tlL.position.set(-0.62, 0.66, -1.82);
    tlR.position.set(0.62, 0.66, -1.82);
    tlL.visible = false;
    tlR.visible = false;

    const beamGeo = new THREE.ConeGeometry(2.6, 11, 14, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 0.55, 7.2);
    beam.visible = false;
    chassisPivot.add(hlL, hlR, tlL, tlR, beam);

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
      beam,
      taillights: [tlL, tlR],
      headlightsOn: false,
      x,
      y: gy,
      z,
      yaw,
      speed: 0,
      vx: 0,
      vz: 0,
      prevSpeed: 0,
      steerAngle: 0,
      pitchVel: 0,
      chassisPitch: 0,
      chassisRoll: 0,
      suspOffset: 0,
      suspVel: 0,
      health: 100,
      isAi,
      aiDirIdx: 0,
      aiCruiseSpeed: 10,
      aiTurnCooldown: 0,
      aiStuckTimer: 0,
      curve: null, // Active quadratic Bezier turn
      radius: spec.radius,
    };
    this.vehicles.push(vehicle);
    return vehicle;
  }

  findNearestVehicle(x, z, maxDist = 4.6) {
    let best = null, bestD = maxDist;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  enterVehicle(v) {
    this.playerVehicle = v;
    v.isAi = false;
    v.curve = null;
    v.speed *= 0.6;
    v.vx = Math.sin(v.yaw) * v.speed;
    v.vz = Math.cos(v.yaw) * v.speed;
  }

  /**
   * Right-hand drive (Indonesia): exit safely from the RIGHT side of the vehicle.
   */
  exitVehicle() {
    const v = this.playerVehicle;
    if (!v) return null;
    this.playerVehicle = null;
    v.beam.visible = false;
    v.headlightsOn = false;
    const rightX = -Math.cos(v.yaw) * 2.35;
    const rightZ = Math.sin(v.yaw) * 2.35;
    const ex = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, v.x + rightX));
    const ez = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, v.z + rightZ));
    return { x: ex, z: ez, yaw: v.yaw };
  }

  toggleHeadlights() {
    if (!this.playerVehicle) return false;
    this.playerVehicle.headlightsOn = !this.playerVehicle.headlightsOn;
    this.playerVehicle.beam.visible = this.playerVehicle.headlightsOn;
    return this.playerVehicle.headlightsOn;
  }

  setHeadlightsForce(on) {
    if (!this.playerVehicle) return;
    this.playerVehicle.headlightsOn = on;
    this.playerVehicle.beam.visible = on;
  }

  resolveBuildingCollision(v, nextX, nextZ, vx, vz) {
    const pad = v.radius * 0.88;
    let x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, nextX));
    let z = Math.max(-WORLD_LIMIT, Math.min(91.5, nextZ));
    let outVx = vx, outVz = vz;
    let maxImpact = 0;

    // Boundary normal reflection
    if (x !== nextX) {
      const nx = x > nextX ? 1 : -1;
      const vn = outVx * nx;
      if (vn < 0) {
        maxImpact = Math.max(maxImpact, -vn);
        outVx -= vn * nx;
      }
    }
    if (z !== nextZ) {
      const nz = z > nextZ ? 1 : -1;
      const vn = outVz * nz;
      if (vn < 0) {
        maxImpact = Math.max(maxImpact, -vn);
        outVz -= vn * nz;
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

        // Remove ONLY the velocity component going into the wall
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

    // 1. Player-controlled vehicle
    const pv = this.playerVehicle;
    if (pv) {
      const { throttle, brake, steer, handbrake } = controls;
      const sp = pv.spec;
      pv.prevSpeed = pv.speed;

      // Damage slightly reduces max speed
      const healthMul = pv.health < 25 ? 0.65 : pv.health < 55 ? 0.85 : 1.0;
      const maxSpd = sp.maxSpeed * healthMul;

      if (throttle > 0.05) {
        pv.speed += throttle * sp.accel * dt;
      } else if (brake > 0.05) {
        if (pv.speed > 1.2) pv.speed -= brake * sp.brake * dt;
        else pv.speed -= brake * (sp.accel * 0.62) * dt;
      } else {
        pv.speed *= Math.max(0, 1 - dt * 2.1);
        if (Math.abs(pv.speed) < 0.06) pv.speed = 0;
      }

      if (handbrake) {
        pv.speed *= Math.max(0, 1 - dt * 3.8);
      }
      pv.speed = Math.max(-9.5, Math.min(maxSpd, pv.speed));

      // Smooth rate-limited steering
      const targetSteer = -steer * 0.44;
      pv.steerAngle += (targetSteer - pv.steerAngle) * Math.min(1, dt * 8.5);
      const speedFactor = Math.min(1, Math.abs(pv.speed) / 4.8);
      const revSign = pv.speed >= -0.05 ? 1 : -1;
      const driftBoost = handbrake ? 1.42 : 1.0;
      pv.yaw += (pv.steerAngle / 0.44) * sp.turnRate * driftBoost * speedFactor * revSign * dt;

      const fx = Math.sin(pv.yaw), fz = Math.cos(pv.yaw);
      let vx = fx * pv.speed;
      let vz = fz * pv.speed;

      const res = this.resolveBuildingCollision(pv, pv.x + vx * dt, pv.z + vz * dt, vx, vz);
      pv.x = res.x;
      pv.z = res.z;
      vx = res.vx;
      vz = res.vz;

      if (res.impact > 0.2) {
        // Re-project remaining sliding velocity onto vehicle forward axis (allows smooth wall sliding!)
        pv.speed = vx * fx + vz * fz;
        if (res.impact > 8.5) {
          pv.health = Math.max(0, pv.health - (res.impact - 7) * 1.4);
          if (this.onImpact) this.onImpact(pv, res.impact);
        }
      }

      // Vehicle-to-vehicle impulse separation (no 0.72 per frame bug!)
      for (let i = 0; i < this.vehicles.length; i++) {
        const other = this.vehicles[i];
        if (other === pv) continue;
        const dx = pv.x - other.x, dz = pv.z - other.z;
        const minDist = (pv.radius + other.radius) * 0.86;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist, nz = dz / dist;
          const overlap = minDist - dist;
          pv.x += nx * overlap * 0.55;
          pv.z += nz * overlap * 0.55;
          other.x -= nx * overlap * 0.45;
          other.z -= nz * overlap * 0.45;
          const relVn = (vx - other.vx) * nx + (vz - other.vz) * nz;
          if (relVn < 0) {
            const imp = -relVn;
            vx -= relVn * nx * 0.6;
            vz -= relVn * nz * 0.6;
            pv.speed = vx * fx + vz * fz;
            other.vx += relVn * nx * 0.4;
            other.vz += relVn * nz * 0.4;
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

      // Skidmarks & drift smoke FX
      const isDrifting = (handbrake && Math.abs(pv.speed) > 4.5) || (brake > 0.5 && pv.speed > 10) || (Math.abs(pv.steerAngle) > 0.34 && pv.speed > 16);
      if (this.effects && isDrifting && this.fxTimer >= 0.045) {
        const rx = -Math.cos(pv.yaw), rz = Math.sin(pv.yaw);
        const bx = pv.x - fx * 1.25, bz = pv.z - fz * 1.25;
        this.effects.spawnSkid(bx + rx * 0.72, bz + rz * 0.72, pv.yaw, this.speedBumps);
        this.effects.spawnSkid(bx - rx * 0.72, bz - rz * 0.72, pv.yaw, this.speedBumps);
        this.effects.spawnSmoke(bx + rx * 0.72, pv.y + 0.18, bz + rz * 0.72, (Math.random() - 0.5) * 0.8, 0.9, (Math.random() - 0.5) * 0.8, 0.65, 0.8, 0xf0ece2);
        this.effects.spawnSmoke(bx - rx * 0.72, pv.y + 0.18, bz - rz * 0.72, (Math.random() - 0.5) * 0.8, 0.9, (Math.random() - 0.5) * 0.8, 0.65, 0.8, 0xf0ece2);
        this.fxTimer = 0;
      }

      if (sound) sound.updateEngine(true, pv.speed / sp.maxSpeed);
    } else if (sound) {
      sound.updateEngine(false, 0);
    }

    // 2. Update all vehicles (AI + coasting parked + wheel ground contact + suspension)
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.isAi) {
        this.updateAiCar(v, dt, playerPos);
      } else if (v !== pv) {
        // Coasting unoccupied vehicle with building collision!
        if (Math.abs(v.speed) > 0.05) {
          v.speed *= Math.max(0, 1 - dt * 3.4);
          const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
          const res = this.resolveBuildingCollision(v, v.x + fx * v.speed * dt, v.z + fz * v.speed * dt, fx * v.speed, fz * v.speed);
          v.x = res.x;
          v.z = res.z;
          v.vx = res.vx;
          v.vz = res.vz;
          v.speed = v.vx * fx + v.vz * fz;
        } else {
          v.speed = 0;
          v.vx = 0;
          v.vz = 0;
        }
        v.taillights[0].visible = false;
        v.taillights[1].visible = false;
      }

      // Damaged engine smoke
      if (this.effects && v.health < 45 && Math.random() < dt * 4.5) {
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
        this.effects.spawnSmoke(v.x + fx * 1.35, v.y + 1.05, v.z + fz * 1.35, (Math.random() - 0.5) * 0.5, 1.5, (Math.random() - 0.5) * 0.5, 1.0, 0.7, v.health < 20 ? 0x454545 : 0xb8b8b8);
      }

      // --- Per-wheel terrain sampling & visual suspension ---
      const cosY = Math.cos(v.yaw), sinY = Math.sin(v.yaw);
      let sumY = 0, frontY = 0, backY = 0, leftY = 0, rightY = 0;
      let fCnt = 0, bCnt = 0, lCnt = 0, rCnt = 0;
      if (v.wheelNodes.length > 0) {
        for (let k = 0; k < v.wheelNodes.length; k++) {
          const w = v.wheelNodes[k];
          const wx = v.x + w.localX * cosY + w.localZ * sinY;
          const wz = v.z - w.localX * sinY + w.localZ * cosY;
          const wy = getGroundHeight(wx, wz, this.speedBumps);
          sumY += wy;
          if (w.localZ >= 0) { frontY += wy; fCnt++; } else { backY += wy; bCnt++; }
          if (w.localX >= 0) { leftY += wy; lCnt++; } else { rightY += wy; rCnt++; }
        }
      }
      const targetGroundY = v.wheelNodes.length > 0 ? (sumY / v.wheelNodes.length) : getGroundHeight(v.x, v.z, this.speedBumps);
      // Spring damper for vertical suspension
      const force = (targetGroundY - v.y) * 95 - v.suspVel * 12;
      v.suspVel += force * dt;
      v.y += v.suspVel * dt;
      if (Math.abs(v.y - targetGroundY) > 0.35) v.y = targetGroundY;

      const accel = (v.speed - v.prevSpeed) / Math.max(0.001, dt);
      v.prevSpeed = v.speed;
      const slopePitch = (fCnt && bCnt) ? Math.atan2((backY / bCnt) - (frontY / fCnt), 2.4) : 0;
      const slopeRoll = (lCnt && rCnt) ? Math.atan2((rightY / rCnt) - (leftY / lCnt), 1.6) : 0;
      const targetPitch = slopePitch + Math.max(-0.06, Math.min(0.06, -accel * 0.0032));
      const targetRoll = slopeRoll + v.steerAngle * Math.min(1, Math.abs(v.speed) / 18) * 0.14;
      v.chassisPitch += (targetPitch - v.chassisPitch) * Math.min(1, dt * 10);
      v.chassisRoll += (targetRoll - v.chassisRoll) * Math.min(1, dt * 10);

      v.group.position.set(v.x, v.y, v.z);
      v.group.rotation.y = v.yaw;
      v.chassisPivot.rotation.x = v.chassisPitch;
      v.chassisPivot.rotation.z = v.chassisRoll;

      // Spin & steer wheels: deltaAngle = (speed * dt) / radius
      for (let k = 0; k < v.wheelNodes.length; k++) {
        const w = v.wheelNodes[k];
        w.spinPivot.rotation.x += (v.speed * dt) / Math.max(0.18, w.radius);
        if (w.canSteer) w.steerPivot.rotation.y = v.steerAngle;
      }
    }
  }

  updateAiCar(v, dt, playerPos) {
    v.aiTurnCooldown = Math.max(0, v.aiTurnCooldown - dt);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);

    // 1. Check obstacles ahead (player or another car)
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
        if (fwd > 0 && fwd < 8.2 && lat < 2.4) {
          blocked = true;
          break;
        }
      }
    }

    // 2. Obey central traffic lights when approaching stop line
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
          if (lat < 6.0 && distAhead > 7.0 && distAhead < 11.5) {
            blocked = true;
            break;
          }
        }
      }
    }

    // 3. Deadlock breaker (after 4.0s stuck)
    if (blocked && Math.abs(v.speed) < 0.35) {
      v.aiStuckTimer += dt;
      if (v.aiStuckTimer > 4.0) {
        blocked = false;
        v.aiStuckTimer = 0;
      }
    } else {
      v.aiStuckTimer = 0;
    }

    const targetSpd = blocked ? 0 : (v.curve ? Math.min(7.5, v.aiCruiseSpeed) : v.aiCruiseSpeed);
    v.speed += (targetSpd - v.speed) * Math.min(1, dt * (blocked ? 5.5 : 2.3));
    v.taillights[0].visible = blocked;
    v.taillights[1].visible = blocked;

    // 4. Follow quadratic Bezier turn curve inside intersections
    if (v.curve) {
      const c = v.curve;
      c.t += (v.speed * dt) / Math.max(2.0, c.len);
      if (c.t >= 1) {
        v.x = c.p2x;
        v.z = c.p2z;
        v.aiDirIdx = c.nextDirIdx;
        v.yaw = DIRS[c.nextDirIdx].yaw;
        v.curve = null;
        v.aiTurnCooldown = 1.8;
      } else {
        const u = 1 - c.t;
        const nx = u * u * c.p0x + 2 * u * c.t * c.p1x + c.t * c.t * c.p2x;
        const nz = u * u * c.p0z + 2 * u * c.t * c.p1z + c.t * c.t * c.p2z;
        const tx = 2 * u * (c.p1x - c.p0x) + 2 * c.t * (c.p2x - c.p1x);
        const tz = 2 * u * (c.p1z - c.p0z) + 2 * c.t * (c.p2z - c.p1z);
        v.x = nx;
        v.z = nz;
        if (Math.hypot(tx, tz) > 0.01) {
          const desiredYaw = Math.atan2(tx, tz);
          let diff = desiredYaw - v.yaw;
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

    // 5. Straight driving along Indonesian LEFT-HAND lane
    const d = DIRS[v.aiDirIdx];
    v.x += fx * v.speed * dt;
    v.z += fz * v.speed * dt;

    const { ox, oz } = getLeftLaneOffset(d.dx, d.dz, 3.1);
    if (d.dx !== 0) {
      let nearestZ = ROAD_COORDS[0];
      let bestD = Math.abs(nearestZ - v.z);
      for (let i = 1; i < ROAD_COORDS.length; i++) {
        const dd = Math.abs(ROAD_COORDS[i] - v.z);
        if (dd < bestD) { bestD = dd; nearestZ = ROAD_COORDS[i]; }
      }
      v.z += ((nearestZ + oz) - v.z) * Math.min(1, dt * 4.5);
    } else {
      let nearestX = ROAD_COORDS[0];
      let bestD = Math.abs(nearestX - v.x);
      for (let i = 1; i < ROAD_COORDS.length; i++) {
        const dd = Math.abs(ROAD_COORDS[i] - v.x);
        if (dd < bestD) { bestD = dd; nearestX = ROAD_COORDS[i]; }
      }
      v.x += ((nearestX + ox) - v.x) * Math.min(1, dt * 4.5);
    }

    // 6. Trigger curved Bezier turn when reaching an intersection entrance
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
            if (nextX >= -86 && nextX <= 86 && nextZ >= -86 && nextZ <= 86) {
              candidates.push(idx);
            }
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
                p2x, p2z,
                t: 0,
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
