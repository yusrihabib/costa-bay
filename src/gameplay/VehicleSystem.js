import * as THREE from 'three';
import { ROAD_COORDS, WORLD_LIMIT } from '../world/CityBuilder.js';

const CAR_SPECS = {
  car_sports: { name: 'Palma GT', maxSpeed: 31, accel: 21, brake: 28, turnRate: 2.35, scale: 1.48 },
  car_sedan:  { name: 'Costa Sedan', maxSpeed: 25, accel: 17, brake: 24, turnRate: 2.2, scale: 1.46 },
  car_taxi:   { name: 'Bay Cab', maxSpeed: 26, accel: 18, brake: 24, turnRate: 2.25, scale: 1.46 },
  car_suv:    { name: 'Solara SUV', maxSpeed: 24, accel: 16, brake: 23, turnRate: 2.05, scale: 1.52 },
  car_truck:  { name: 'Express Van', maxSpeed: 21, accel: 13, brake: 21, turnRate: 1.85, scale: 1.56 },
};

const DIRS = [
  { dx: 1, dz: 0, yaw: Math.PI / 2 },   // East (+X)
  { dx: -1, dz: 0, yaw: -Math.PI / 2 }, // West (-X)
  { dx: 0, dz: 1, yaw: 0 },             // South (+Z)
  { dx: 0, dz: -1, yaw: Math.PI },      // North (-Z)
];

/**
 * Arcade GTA vehicle physics + autonomous lane-following city traffic.
 * Every car (parked or cruising traffic) can be entered and driven by the player!
 */
export class VehicleSystem {
  constructor(scene, assets, colliders) {
    this.scene = scene;
    this.assets = assets;
    this.colliders = colliders;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.vehicles = [];
    this.playerVehicle = null;
  }

  spawnAll() {
    // Signature parked player cars at key Costa Bay spots
    this.spawnCar('car_sports', -52, 74.5, Math.PI / 2, false);   // Safehouse curb (Palma GT!)
    this.spawnCar('car_suv', 12, 74.5, -Math.PI / 2, false);      // Palma Hotel front
    this.spawnCar('car_taxi', -18, 22, 0, false);                 // Central Plaza taxi stand
    this.spawnCar('car_truck', 74, 62, Math.PI, false);           // Marina Delivery Depot
    this.spawnCar('car_sedan', -74, -18, 0, false);               // West Midtown

    // 10 live AI traffic cars cruising the 4x4 avenues
    const trafficPool = ['car_sedan', 'car_taxi', 'car_suv', 'car_sports', 'car_truck'];
    const starts = [
      [-84, -40, 2], [-84, 38, 3],
      [-28, -55, 2], [-28, 45, 3],
      [28, -45, 2],  [28, 35, 3],
      [84, -30, 2],  [84, 48, 3],
      [-45, 84, 0],  [40, -28, 1],
    ];
    starts.forEach(([x, z, dirIdx], i) => {
      const key = trafficPool[i % trafficPool.length];
      const d = DIRS[dirIdx];
      // Offset cleanly into right-hand driving lane (+3.1m to the right of travel direction)
      const rightX = -d.dz * 3.1;
      const rightZ = d.dx * 3.1;
      const car = this.spawnCar(key, x + rightX, z + rightZ, d.yaw, true);
      car.aiDirIdx = dirIdx;
      car.aiCruiseSpeed = 9.5 + (i % 3) * 1.8;
      car.aiTurnCooldown = 0;
    });
  }

  spawnCar(key, x, z, yaw, isAi) {
    const spec = CAR_SPECS[key] || CAR_SPECS.car_sedan;
    const raw = this.assets.cloneStatic(key);
    const group = new THREE.Group();

    // Kenney cars face +Z by default in model.gltf
    const fitted = this.assets.fitModel(raw, { scale: spec.scale });
    group.add(fitted);

    // Locate wheels and recenter each wheel pivot around its true hub center
    const wheels = { fl: null, fr: null, bl: null, br: null };
    const recenterWheel = (obj) => {
      if (!obj.isMesh || !obj.geometry) return obj;
      const geo = obj.geometry.clone();
      geo.computeBoundingBox();
      const center = new THREE.Vector3();
      geo.boundingBox.getCenter(center);
      geo.translate(-center.x, -center.y, -center.z);
      obj.geometry = geo;
      obj.position.add(center);
      return obj;
    };
    raw.traverse((obj) => {
      const n = (obj.name || '').toLowerCase();
      if (n.includes('wheel_frontleft')) wheels.fl = recenterWheel(obj);
      else if (n.includes('wheel_frontright')) wheels.fr = recenterWheel(obj);
      else if (n.includes('wheel_backleft')) wheels.bl = recenterWheel(obj);
      else if (n.includes('wheel_backright')) wheels.br = recenterWheel(obj);
    });

    // Headlights & red taillights (lightweight meshes + optional beam)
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

    // Soft projected headlight ground glow cone (cheap, zero extra shadow pass!)
    const beamGeo = new THREE.ConeGeometry(2.6, 11, 14, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 0.55, 7.2);
    beam.visible = false;

    group.add(hlL, hlR, tlL, tlR, beam);
    group.position.set(x, 0.02, z);
    group.rotation.y = yaw;
    this.root.add(group);

    const vehicle = {
      key,
      name: spec.name,
      spec,
      group,
      wheels,
      beam,
      taillights: [tlL, tlR],
      headlightsOn: false,
      x,
      z,
      yaw,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      isAi,
      aiDirIdx: 0,
      aiCruiseSpeed: 10,
      aiTurnCooldown: 0,
      radius: 1.9,
    };
    this.vehicles.push(vehicle);
    return vehicle;
  }

  findNearestVehicle(x, z, maxDist = 4.6) {
    let best = null, bestD = maxDist;
    for (const v of this.vehicles) {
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
    v.speed *= 0.4;
  }

  exitVehicle() {
    const v = this.playerVehicle;
    if (!v) return null;
    this.playerVehicle = null;
    v.beam.visible = false;
    v.headlightsOn = false;
    // Place player safely to the left side of the car
    const leftX = Math.cos(v.yaw) * 2.35;
    const leftZ = -Math.sin(v.yaw) * 2.35;
    return {
      x: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, v.x + leftX)),
      z: Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, v.z + leftZ)),
      yaw: v.yaw,
    };
  }

  toggleHeadlights() {
    if (!this.playerVehicle) return false;
    this.playerVehicle.headlightsOn = !this.playerVehicle.headlightsOn;
    this.playerVehicle.beam.visible = this.playerVehicle.headlightsOn;
    return this.playerVehicle.headlightsOn;
  }

  resolveBuildingCollision(v, nextX, nextZ) {
    const pad = 1.65;
    let x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, nextX));
    let z = Math.max(-WORLD_LIMIT, Math.min(91.5, nextZ)); // keep cars off the ocean boardwalk
    let hit = false;

    for (const c of this.colliders) {
      if (x + pad > c.minX && x - pad < c.maxX && z + pad > c.minZ && z - pad < c.maxZ) {
        const dxMin = Math.abs((x + pad) - c.minX);
        const dxMax = Math.abs(c.maxX - (x - pad));
        const dzMin = Math.abs((z + pad) - c.minZ);
        const dzMax = Math.abs(c.maxZ - (z - pad));
        const m = Math.min(dxMin, dxMax, dzMin, dzMax);
        if (m === dxMin) x = c.minX - pad;
        else if (m === dxMax) x = c.maxX + pad;
        else if (m === dzMin) z = c.minZ - pad;
        else z = c.maxZ + pad;
        hit = true;
      }
    }
    return { x, z, hit };
  }

  update(dt, controls, playerPos, sound) {
    // 1. Update player-controlled vehicle
    const pv = this.playerVehicle;
    if (pv) {
      const { throttle, brake, steer, handbrake } = controls;
      const sp = pv.spec;

      if (throttle > 0.05) {
        pv.speed += throttle * sp.accel * dt;
      } else if (brake > 0.05) {
        if (pv.speed > 1.2) {
          pv.speed -= brake * sp.brake * dt;
        } else {
          pv.speed -= brake * (sp.accel * 0.65) * dt;
        }
      } else {
        // Natural rolling drag
        pv.speed *= Math.max(0, 1 - dt * 2.4);
        if (Math.abs(pv.speed) < 0.08) pv.speed = 0;
      }

      if (handbrake) {
        pv.speed *= Math.max(0, 1 - dt * 4.2);
      }

      pv.speed = Math.max(-9.5, Math.min(sp.maxSpeed, pv.speed));

      // Responsive arcade steering scaled by speed
      const speedFactor = Math.min(1, Math.abs(pv.speed) / 5.0);
      const revSign = pv.speed >= -0.05 ? 1 : -1;
      const driftBoost = handbrake ? 1.38 : 1.0;
      pv.yaw -= steer * sp.turnRate * driftBoost * speedFactor * revSign * dt;
      pv.steerAngle += (-steer * 0.42 - pv.steerAngle) * Math.min(1, dt * 12);

      const nx = pv.x + Math.sin(pv.yaw) * pv.speed * dt;
      const nz = pv.z + Math.cos(pv.yaw) * pv.speed * dt;
      const res = this.resolveBuildingCollision(pv, nx, nz);
      pv.x = res.x;
      pv.z = res.z;
      if (res.hit) pv.speed *= 0.35;

      // Subtle vehicle-to-vehicle bump separation
      for (const other of this.vehicles) {
        if (other === pv) continue;
        const dx = pv.x - other.x, dz = pv.z - other.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01 && dist < 3.4) {
          const push = (3.4 - dist) * 0.5;
          pv.x += (dx / dist) * push;
          pv.z += (dz / dist) * push;
          other.x -= (dx / dist) * push * 0.4;
          other.z -= (dz / dist) * push * 0.4;
          pv.speed *= 0.72;
          other.speed *= 0.3;
        }
      }

      pv.taillights.forEach((l) => { l.visible = brake > 0.1 || handbrake; });
      if (sound) sound.updateEngine(true, pv.speed / sp.maxSpeed);
    } else if (sound) {
      sound.updateEngine(false, 0);
    }

    // 2. Update AI traffic & wheel visuals for all vehicles
    for (const v of this.vehicles) {
      if (v.isAi) {
        this.updateAiCar(v, dt, playerPos);
      } else if (v !== pv) {
        // Coasting parked car to a gentle stop
        v.speed *= Math.max(0, 1 - dt * 3.5);
        if (Math.abs(v.speed) > 0.05) {
          v.x += Math.sin(v.yaw) * v.speed * dt;
          v.z += Math.cos(v.yaw) * v.speed * dt;
        }
        v.taillights.forEach((l) => { l.visible = false; });
      }

      // Sync 3D transform & rolling body suspension tilt
      v.group.position.set(v.x, 0.02, v.z);
      v.group.rotation.y = v.yaw;
      v.group.rotation.z = -v.steerAngle * Math.min(1, Math.abs(v.speed) / 22) * 0.09;

      // Spin & steer wheels
      v.wheelSpin += v.speed * dt * 1.9;
      if (v.wheels.fl) { v.wheels.fl.rotation.x = v.wheelSpin; v.wheels.fl.rotation.y = v.steerAngle; }
      if (v.wheels.fr) { v.wheels.fr.rotation.x = v.wheelSpin; v.wheels.fr.rotation.y = v.steerAngle; }
      if (v.wheels.bl) { v.wheels.bl.rotation.x = v.wheelSpin; }
      if (v.wheels.br) { v.wheels.br.rotation.x = v.wheelSpin; }
    }
  }

  updateAiCar(v, dt, playerPos) {
    v.aiTurnCooldown = Math.max(0, v.aiTurnCooldown - dt);
    const d = DIRS[v.aiDirIdx];

    // Check obstacle ahead (player or another vehicle)
    let blocked = false;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    if (playerPos) {
      const px = playerPos.x - v.x, pz = playerPos.z - v.z;
      const forward = px * fx + pz * fz;
      const lateral = Math.abs(px * fz - pz * fx);
      if (forward > 0 && forward < 7.5 && lateral < 2.6) blocked = true;
    }
    if (!blocked) {
      for (const other of this.vehicles) {
        if (other === v) continue;
        const ox = other.x - v.x, oz = other.z - v.z;
        const forward = ox * fx + oz * fz;
        const lateral = Math.abs(ox * fz - oz * fx);
        if (forward > 0 && forward < 8.5 && lateral < 2.5) {
          blocked = true;
          break;
        }
      }
    }

    const targetSpd = blocked ? 0 : v.aiCruiseSpeed;
    v.speed += (targetSpd - v.speed) * Math.min(1, dt * (blocked ? 5.5 : 2.2));
    v.taillights.forEach((l) => { l.visible = blocked; });

    // Move along lane
    v.x += fx * v.speed * dt;
    v.z += fz * v.speed * dt;

    // Gentle lane centering perpendicular to direction
    const laneOffset = 3.1;
    if (d.dx !== 0) {
      const nearestRoadZ = ROAD_COORDS.reduce((best, r) => Math.abs(r - v.z) < Math.abs(best - v.z) ? r : best, ROAD_COORDS[0]);
      const targetZ = nearestRoadZ + d.dx * laneOffset;
      v.z += (targetZ - v.z) * Math.min(1, dt * 4);
    } else {
      const nearestRoadX = ROAD_COORDS.reduce((best, r) => Math.abs(r - v.x) < Math.abs(best - v.x) ? r : best, ROAD_COORDS[0]);
      const targetX = nearestRoadX - d.dz * laneOffset;
      v.x += (targetX - v.x) * Math.min(1, dt * 4);
    }

    // Intersection turning / boundary turnaround
    if (v.aiTurnCooldown <= 0) {
      const nearX = ROAD_COORDS.find((r) => Math.abs(v.x - r) < 4.0);
      const nearZ = ROAD_COORDS.find((r) => Math.abs(v.z - r) < 4.0);
      if (nearX !== undefined && nearZ !== undefined) {
        const candidates = DIRS.map((dir, idx) => ({ dir, idx })).filter(({ dir }) => {
          // Don't immediately U-turn unless at city edge
          const isReverse = dir.dx === -d.dx && dir.dz === -d.dz;
          const nextX = nearX + dir.dx * 56;
          const nextZ = nearZ + dir.dz * 56;
          const inBounds = nextX >= -86 && nextX <= 86 && nextZ >= -86 && nextZ <= 86;
          return inBounds && !isReverse;
        });
        if (candidates.length) {
          const pick = candidates[Math.floor(Math.random() * candidates.length)];
          v.aiDirIdx = pick.idx;
          v.aiTurnCooldown = 2.6;
        }
      }
    }

    // Smooth yaw align to lane direction
    let diff = DIRS[v.aiDirIdx].yaw - v.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    v.yaw += diff * Math.min(1, dt * 6.5);
    v.steerAngle = Math.max(-0.35, Math.min(0.35, diff * 0.5));
  }
}
