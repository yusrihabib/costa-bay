import * as THREE from 'three';
import { getGroundHeight } from '../world/TerrainHeight.js';

const SKID_MAX = 160;
const SMOKE_MAX = 96;

/**
 * Zero-allocation pooled visual FX manager:
 * - Skidmarks (InstancedMesh ring buffer)
 * - Smoke puffs (tire drift, damaged engine, Pecel Lele grill)
 */
export class VehicleEffects {
  constructor(scene) {
    this.scene = scene;
    this.dummy = new THREE.Object3D();
    this.tmpColor = new THREE.Color();

    // --- Skidmarks pool ---
    const skidGeo = new THREE.PlaneGeometry(0.28, 0.72);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x16181c,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, SKID_MAX);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidMesh.frustumCulled = false;
    this.skidCursor = 0;

    // Hide all initially below ground
    this.dummy.scale.set(0, 0, 0);
    this.dummy.position.set(0, -50, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < SKID_MAX; i++) {
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    // --- Smoke puffs pool ---
    const smokeGeo = new THREE.DodecahedronGeometry(0.32, 0);
    const smokeMat = new THREE.MeshLambertMaterial({
      color: 0xe6e6e6,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_MAX);
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.smokeMesh.frustumCulled = false;
    this.smokeCursor = 0;
    this.smokePool = [];
    for (let i = 0; i < SMOKE_MAX; i++) {
      this.smokePool.push({
        active: false,
        x: 0, y: -50, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0, maxAge: 1,
        baseScale: 1,
      });
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.setHex(0xe8e4dc);
      this.smokeMesh.setColorAt(i, this.tmpColor);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.smokeMesh);
    this.visible = true;
  }

  setVisible(v) {
    this.visible = v;
    this.skidMesh.visible = v;
    this.smokeMesh.visible = v;
  }

  spawnSkid(x, z, yaw, speedBumps = null) {
    const idx = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % SKID_MAX;
    const gy = getGroundHeight(x, z, speedBumps);
    this.dummy.position.set(x, gy + 0.018, z);
    this.dummy.rotation.set(0, yaw, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    this.skidMesh.setMatrixAt(idx, this.dummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  spawnSmoke(x, y, z, vx, vy, vz, maxAge = 0.85, baseScale = 1.0, hexColor = 0xe8e4dc) {
    const idx = this.smokeCursor;
    this.smokeCursor = (this.smokeCursor + 1) % SMOKE_MAX;
    const p = this.smokePool[idx];
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.age = 0; p.maxAge = maxAge;
    p.baseScale = baseScale;
    this.tmpColor.setHex(hexColor);
    this.smokeMesh.setColorAt(idx, this.tmpColor);
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    if (!this.visible) return;
    let dirty = false;
    for (let i = 0; i < SMOKE_MAX; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.max(0, 1 - dt * 1.5);
      p.vz *= Math.max(0, 1 - dt * 1.5);
      const t = p.age / p.maxAge;
      const sc = p.baseScale * (0.45 + t * 1.35) * (t > 0.7 ? (1 - (t - 0.7) / 0.3) : 1);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.age * 1.2, p.age * 0.8, 0);
      this.dummy.scale.set(sc, sc, sc);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) this.smokeMesh.instanceMatrix.needsUpdate = true;
  }
}
