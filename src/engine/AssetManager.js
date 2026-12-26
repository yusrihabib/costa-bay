import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export const MODEL_MANIFEST = {
  // Buildings
  safehouse: './models/buildings/safehouse.glb',
  cafe: './models/buildings/cafe.glb',
  market: './models/buildings/market.glb',
  apt_balcony: './models/buildings/apt_balcony.glb',
  hotel_3f: './models/buildings/hotel_3f.glb',
  tower_4f: './models/buildings/tower_4f.glb',
  highrise_6f: './models/buildings/highrise_6f.glb',
  house_round: './models/buildings/house_round.glb',

  // Cars (Kenney CC0, Draco-compressed)
  car_sedan: './models/cars/sedan.gltf',
  car_sports: './models/cars/sports.gltf',
  car_taxi: './models/cars/taxi.gltf',
  car_suv: './models/cars/suv.gltf',
  car_truck: './models/cars/truck.gltf',

  // Nature & Street
  palm_1: './models/nature/palm_1.glb',
  palm_2: './models/nature/palm_2.glb',
  palm_3: './models/nature/palm_3.glb',
  tree_1: './models/nature/tree_1.glb',
  bush_1: './models/nature/bush_1.glb',
  streetlight: './models/street/streetlight.glb',
  trafficlight: './models/street/trafficlight.glb',

  // Characters (Quaternius rigged)
  char_player: './models/characters/player.glb',
  char_beach: './models/characters/man_beach.glb',
  char_suit: './models/characters/man_suit.glb',
  char_woman: './models/characters/woman_casual.glb',
  char_formal: './models/characters/woman_formal.glb',

  // Interior furniture
  int_couch: './models/interior/couch.glb',
  int_bed: './models/interior/bed.glb',
  int_bookshelf: './models/interior/bookshelf.glb',
  int_carpet: './models/interior/carpet.glb',
  int_chair_1: './models/interior/chair_1.glb',
  int_chair_2: './models/interior/chair_2.glb',
  int_plant_1: './models/interior/plant_1.glb',
  int_plant_2: './models/interior/plant_2.glb',
  int_table_round: './models/interior/table_round.glb',
  int_table_large: './models/interior/table_large.glb',
  int_lamp: './models/interior/lamp.glb',
  int_fridge: './models/interior/fridge.glb',
  int_oven: './models/interior/oven.glb',
  int_cabinet: './models/interior/cabinet.glb',
};

const CORE_KEYS = [
  'safehouse', 'cafe', 'market', 'apt_balcony', 'hotel_3f', 'tower_4f', 'highrise_6f', 'house_round',
  'car_sedan', 'car_sports', 'car_taxi', 'car_suv', 'car_truck',
  'palm_1', 'palm_2', 'palm_3', 'tree_1', 'bush_1',
  'streetlight', 'trafficlight',
  'char_player', 'char_beach', 'char_suit', 'char_woman', 'char_formal',
];

const INTERIOR_KEYS = [
  'int_couch', 'int_bed', 'int_bookshelf', 'int_carpet',
  'int_chair_1', 'int_chair_2', 'int_plant_1', 'int_plant_2',
  'int_table_round', 'int_table_large', 'int_lamp',
  'int_fridge', 'int_oven', 'int_cabinet',
];

export class AssetManager {
  constructor() {
    this.cache = new Map();
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('./draco/');
    draco.preload();
    this.loader.setDRACOLoader(draco);
    this.interiorsLoaded = false;
  }

  sanitizeMaterials(root, isVehicle = false) {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((m) => {
        if (!m) return m;
        // Strip heavy transmission render passes on mobile (e.g. taxi windows)
        if (m.transmission && m.transmission > 0) {
          return new THREE.MeshStandardMaterial({
            color: m.color ? m.color.clone().multiplyScalar(0.55) : new THREE.Color(0x2d4a5e),
            roughness: 0.14,
            metalness: 0.35,
            transparent: true,
            opacity: 0.62,
          });
        }
        // Enhance tropical stylized clarity without changing asset hues
        if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
          m.envMapIntensity = isVehicle ? 1.15 : 0.7;
          if (isVehicle && m.roughness > 0.45 && !/tire|wheel|rubber/i.test(m.name)) {
            m.roughness = 0.28;
            m.metalness = Math.max(m.metalness || 0, 0.22);
          } else if (!isVehicle) {
            m.roughness = Math.min(0.92, Math.max(0.55, m.roughness ?? 0.78));
          }
        }
        return m;
      });
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    });
  }

  async loadKey(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    const url = MODEL_MANIFEST[key];
    if (!url) throw new Error(`Unknown model key: ${key}`);
    const gltf = await this.loader.loadAsync(url);
    const isVehicle = key.startsWith('car_');
    this.sanitizeMaterials(gltf.scene, isVehicle);
    this.cache.set(key, gltf);
    return gltf;
  }

  async loadCore(onProgress) {
    let done = 0;
    const total = CORE_KEYS.length;
    await Promise.all(
      CORE_KEYS.map(async (key) => {
        await this.loadKey(key);
        done++;
        if (onProgress) onProgress(done / total, key);
      })
    );
  }

  async loadInteriors() {
    if (this.interiorsLoaded) return;
    await Promise.all(INTERIOR_KEYS.map((key) => this.loadKey(key)));
    this.interiorsLoaded = true;
  }

  cloneStatic(key) {
    const gltf = this.cache.get(key);
    if (!gltf) return new THREE.Group();
    return gltf.scene.clone(true);
  }

  cloneSkinned(key) {
    const gltf = this.cache.get(key);
    if (!gltf) return new THREE.Group();
    return SkeletonUtils.clone(gltf.scene);
  }

  /**
   * Normalizes a cloned mesh so its bottom rests at y=0, centered on X/Z,
   * and scaled uniformly to targetHeight (or uniform scale if scaleMode='factor').
   */
  fitModel(model, { targetHeight = null, scale = 1, rotY = 0 } = {}) {
    const wrapper = new THREE.Group();
    model.rotation.y = rotY;
    wrapper.add(model);
    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const s = targetHeight && size.y > 0.001 ? targetHeight / size.y : scale;
    model.scale.multiplyScalar(s);
    model.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    wrapper.updateMatrixWorld(true);
    return wrapper;
  }
}
