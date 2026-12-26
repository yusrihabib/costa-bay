import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Curated manifest for COSTA BAY.
 * Primary assets: PandhuWibowo/asia-3d-assets (CC BY 4.0), real 1:1 meters, origin on ground, facing +Z.
 * Fallback assets: original CC0 Quaternius/Kenney models preserved in public/models/{buildings,cars,...}.
 */
export const MODEL_MANIFEST = {
  // === CORE ASIA 3D ASSETS (Initial Load <= 12 MB) ===
  ojol_rider:           { url: './models/asia/characters/ojol_rider/ojol_rider.glb', asia: true, skinned: true },

  // Vehicles (_lod2 core; _lod1 lazy-loaded for steering handlebar & close-up)
  underbone_motorcycle: { url: './models/asia/vehicles/underbone_motorcycle/underbone_motorcycle_lod2.glb', lod1: './models/asia/vehicles/underbone_motorcycle/underbone_motorcycle_lod1.glb', asia: true, vehicle: true },
  angkot:               { url: './models/asia/vehicles/angkot/angkot_lod2.glb', lod1: './models/asia/vehicles/angkot/angkot_lod1.glb', asia: true, vehicle: true },
  pickup_truck:         { url: './models/asia/vehicles/pickup_truck/pickup_truck_lod2.glb', lod1: './models/asia/vehicles/pickup_truck/pickup_truck_lod1.glb', asia: true, vehicle: true },
  becak:                { url: './models/asia/vehicles/becak/becak_lod2.glb', lod1: './models/asia/vehicles/becak/becak_lod1.glb', asia: true, vehicle: true },
  city_bus:             { url: './models/asia/vehicles/city_bus/city_bus_lod2.glb', lod1: './models/asia/vehicles/city_bus/city_bus_lod1.glb', asia: true, vehicle: true },
  maxi_scooter_sport:   { url: './models/asia/vehicles/maxi_scooter_sport/maxi_scooter_sport_lod2.glb', lod1: './models/asia/vehicles/maxi_scooter_sport/maxi_scooter_sport_lod1.glb', asia: true, vehicle: true },
  luxury_mpv:           { url: './models/asia/vehicles/luxury_mpv/luxury_mpv_lod2.glb', lod1: './models/asia/vehicles/luxury_mpv/luxury_mpv_lod1.glb', asia: true, vehicle: true },
  delman:               { url: './models/asia/vehicles/delman/delman_lod2.glb', asia: true },
  bakso_cart_aluminium: { url: './models/asia/vehicles/bakso_cart_aluminium/bakso_cart_aluminium_lod2.glb', asia: true },

  // Buildings (_lod2 default for mobile 60 FPS; _lod1 optional upgrade)
  kampung_house:        { url: './models/asia/buildings/kampung_house/kampung_house_lod2.glb', lod1: './models/asia/buildings/kampung_house/kampung_house_lod1.glb', asia: true },
  small_mosque:         { url: './models/asia/buildings/small_mosque/small_mosque_lod2.glb', lod1: './models/asia/buildings/small_mosque/small_mosque_lod1.glb', asia: true },
  split_gate:           { url: './models/asia/buildings/split_gate/split_gate_lod2.glb', asia: true },
  guard_post:           { url: './models/asia/buildings/guard_post/guard_post_lod2.glb', asia: true },
  coffee_kiosk:         { url: './models/asia/buildings/coffee_kiosk/coffee_kiosk_lod2.glb', asia: true },
  warung:               { url: './models/asia/buildings/warung/warung_lod2.glb', asia: true },
  shophouse:            { url: './models/asia/buildings/shophouse/shophouse_lod2.glb', asia: true },
  minimarket:           { url: './models/asia/buildings/minimarket/minimarket_lod2.glb', asia: true },
  fuel_station:         { url: './models/asia/buildings/fuel_station/fuel_station_lod2.glb', asia: true },
  tower_fins:           { url: './models/asia/buildings/tower_fins/tower_fins_lod2.glb', asia: true },
  tower_ribbon:         { url: './models/asia/buildings/tower_ribbon/tower_ribbon_lod2.glb', asia: true },
  closed_kiosk:         { url: './models/asia/buildings/closed_kiosk/closed_kiosk_lod2.glb', asia: true },
  market_stall:         { url: './models/asia/buildings/market_stall/market_stall_lod2.glb', asia: true },
  pecel_lele_tent:      { url: './models/asia/buildings/pecel_lele_tent/pecel_lele_tent_lod2.glb', asia: true },
  bakso_stall_carved:   { url: './models/asia/buildings/bakso_stall_carved/bakso_stall_carved_lod2.glb', asia: true },
  joglo:                { url: './models/asia/buildings/joglo/joglo_lod2.glb', asia: true },

  // Street & Nature & Market & Furniture
  traffic_light:        { url: './models/asia/street/traffic_light/traffic_light_lod2.glb', asia: true },
  utility_pole:         { url: './models/asia/street/utility_pole/utility_pole_lod2.glb', asia: true },
  pecel_lele_banner:    { url: './models/asia/street/pecel_lele_banner/pecel_lele_banner_lod2.glb', asia: true },
  pedestrian_bridge:    { url: './models/asia/street/pedestrian_bridge/pedestrian_bridge_lod2.glb', asia: true },
  coconut_palm:         { url: './models/asia/nature/coconut_palm/coconut_palm_lod2.glb', asia: true, foliage: true },
  rain_tree:            { url: './models/asia/nature/rain_tree/rain_tree_lod2.glb', asia: true, foliage: true },
  mango_tree:           { url: './models/asia/nature/mango_tree/mango_tree_lod2.glb', asia: true, foliage: true },
  banana_plant:         { url: './models/asia/nature/banana_plant/banana_plant_lod2.glb', asia: true, foliage: true },
  bamboo_clump:         { url: './models/asia/nature/bamboo_clump/bamboo_clump_lod2.glb', asia: true, foliage: true },
  volcano:              { url: './models/asia/nature/volcano/volcano_lod2.glb', asia: true },
  monas:                { url: './models/asia/landmarks/monas/monas_lod2.glb', asia: true },
  borobudur_stupa:      { url: './models/asia/landmarks/borobudur_stupa/borobudur_stupa_lod2.glb', asia: true },
  borobudur_stupa_open: { url: './models/asia/landmarks/borobudur_stupa_open/borobudur_stupa_open_lod2.glb', asia: true },
  gamelan_set:          { url: './models/asia/instruments/gamelan_set/gamelan_set_lod2.glb', asia: true },
  goods_sack:           { url: './models/asia/market/goods_sack/goods_sack_lod2.glb', asia: true },
  wooden_crate:         { url: './models/asia/market/wooden_crate/wooden_crate_lod2.glb', asia: true },
  market_umbrella:      { url: './models/asia/market/market_umbrella/market_umbrella_lod2.glb', asia: true },
  plastic_chair:        { url: './models/asia/furniture/plastic_chair/plastic_chair_lod2.glb', asia: true },
  plastic_stool:        { url: './models/asia/furniture/plastic_stool/plastic_stool_lod2.glb', asia: true },
  wooden_table:         { url: './models/asia/furniture/wooden_table/wooden_table_lod2.glb', asia: true },
  wooden_chair:         { url: './models/asia/furniture/wooden_chair/wooden_chair_lod2.glb', asia: true },

  // Lazy-loaded Characters (Indonesia)
  shopkeeper:           { url: './models/asia/characters/shopkeeper/shopkeeper.glb', asia: true, skinned: true },
  civil_servant_woman:  { url: './models/asia/characters/civil_servant_woman/civil_servant_woman.glb', asia: true, skinned: true },
  farmer:               { url: './models/asia/characters/farmer/farmer.glb', asia: true, skinned: true },
  villager_man:         { url: './models/asia/characters/villager_man/villager_man.glb', asia: true, skinned: true, hasKain: true },
  villager_woman:       { url: './models/asia/characters/villager_woman/villager_woman.glb', asia: true, skinned: true, hasKain: true },
  javanese_man:         { url: './models/asia/characters/javanese_man/javanese_man.glb', asia: true, skinned: true, hasKain: true },
  balinese_woman:       { url: './models/asia/characters/balinese_woman/balinese_woman.glb', asia: true, skinned: true, hasKain: true },

  // === PRESERVED LEGACY CC0 INTERIORS & FALLBACKS ===
  int_couch:       { url: './models/interior/couch.glb' },
  int_bed:         { url: './models/interior/bed.glb' },
  int_bookshelf:   { url: './models/interior/bookshelf.glb' },
  int_carpet:      { url: './models/interior/carpet.glb' },
  int_chair_1:     { url: './models/interior/chair_1.glb' },
  int_chair_2:     { url: './models/interior/chair_2.glb' },
  int_plant_1:     { url: './models/interior/plant_1.glb' },
  int_plant_2:     { url: './models/interior/plant_2.glb' },
  int_table_round: { url: './models/interior/table_round.glb' },
  int_table_large: { url: './models/interior/table_large.glb' },
  int_lamp:        { url: './models/interior/lamp.glb' },
  int_fridge:      { url: './models/interior/fridge.glb' },
  int_oven:        { url: './models/interior/oven.glb' },
  int_cabinet:     { url: './models/interior/cabinet.glb' },
  char_player:     { url: './models/characters/player.glb', skinned: true },
  char_woman:      { url: './models/characters/woman_casual.glb', skinned: true },
  char_suit:       { url: './models/characters/man_suit.glb', skinned: true },
  streetlight:     { url: './models/street/streetlight.glb' },
  bush_1:          { url: './models/nature/bush_1.glb' },
};

// Strictly <= 12 MB core startup bundle (~9.0 MB)
const CORE_KEYS = [
  'ojol_rider',
  'underbone_motorcycle', 'angkot', 'pickup_truck', 'becak', 'city_bus',
  'kampung_house', 'small_mosque', 'split_gate', 'guard_post',
  'coffee_kiosk', 'warung', 'shophouse', 'minimarket', 'fuel_station',
  'tower_fins', 'tower_ribbon', 'closed_kiosk',
  'traffic_light', 'utility_pole', 'pecel_lele_banner',
  'coconut_palm', 'rain_tree', 'mango_tree', 'banana_plant', 'bamboo_clump',
  'volcano', 'monas',
  'goods_sack', 'wooden_crate', 'market_umbrella',
  'plastic_chair', 'plastic_stool', 'wooden_table', 'wooden_chair',
  'bush_1', 'streetlight',
];

export const DISTRICT_BUNDLES = {
  alun_alun: ['market_stall', 'pecel_lele_tent', 'bakso_stall_carved', 'bakso_cart_aluminium', 'delman', 'gamelan_set'],
  nusantara: ['joglo', 'borobudur_stupa', 'borobudur_stupa_open', 'gamelan_set', 'javanese_man', 'balinese_woman'],
  extras_vehicles: ['maxi_scooter_sport', 'luxury_mpv', 'pedestrian_bridge'],
  npcs_lite: ['shopkeeper', 'civil_servant_woman', 'farmer'],
  npcs_kain: ['villager_man', 'villager_woman'],
  interiors: [
    'int_couch', 'int_bed', 'int_bookshelf', 'int_carpet',
    'int_chair_1', 'int_chair_2', 'int_plant_1', 'int_plant_2',
    'int_table_round', 'int_table_large', 'int_lamp',
    'int_fridge', 'int_oven', 'int_cabinet',
    'shopkeeper', 'farmer', 'villager_man',
  ],
};

export class AssetManager {
  constructor() {
    this.cache = new Map();
    this.loadedDistricts = new Set();
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('./draco/');
    draco.preload();
    this.loader.setDRACOLoader(draco);
  }

  has(key) {
    return this.cache.has(key);
  }

  isAsia(key) {
    return Boolean(MODEL_MANIFEST[key]?.asia);
  }

  getAnimations(key) {
    return this.cache.get(key)?.animations || [];
  }

  sanitizeMaterials(root, meta = {}) {
    const isVehicle = Boolean(meta.vehicle);
    const isFoliage = Boolean(meta.foliage);

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = !isFoliage;
      obj.receiveShadow = true;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((m) => {
        if (!m) return m;
        const mName = (m.name || '').toLowerCase();

        // Strip heavy transmission render pass on mobile
        if (m.transmission && m.transmission > 0) {
          return new THREE.MeshStandardMaterial({
            color: m.color ? m.color.clone().multiplyScalar(0.55) : new THREE.Color(0x2d4a5e),
            roughness: 0.14,
            metalness: 0.35,
            transparent: true,
            opacity: 0.52,
            depthWrite: false,
          });
        }

        // Alpha-cutout foliage & hair strands: crisp alphaTest, no flickering transparency
        if (
          m.alphaMode === 'MASK' ||
          /(leaf|foliage|palm|bamboo|banana|strands)/.test(mName)
        ) {
          m.alphaTest = 0.45;
          m.transparent = false;
          m.depthWrite = true;
          m.side = THREE.DoubleSide;
          if (m.isMeshStandardMaterial) {
            m.roughness = 0.85;
            m.metalness = 0.0;
            m.envMapIntensity = 0.55;
          }
          return m;
        }

        // Vehicle/building glass stays lightweight
        if (/(glass|windshield)/.test(mName) && !mName.includes('lamp')) {
          m.transparent = true;
          m.opacity = 0.44;
          m.depthWrite = false;
          if (m.isMeshStandardMaterial) {
            m.roughness = 0.14;
            m.metalness = 0.35;
            m.envMapIntensity = 1.1;
          }
          return m;
        }

        // Harmonize PBR roughness & envMapIntensity across all assets
        if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
          if (isVehicle) {
            const isTire = /(tire|wheel|rubber|ban)/.test(mName);
            m.roughness = isTire ? 0.88 : Math.min(0.45, Math.max(0.22, m.roughness ?? 0.32));
            m.metalness = isTire ? 0.05 : Math.max(m.metalness || 0, 0.18);
            m.envMapIntensity = isTire ? 0.45 : 1.05;
          } else {
            m.roughness = Math.min(0.94, Math.max(0.55, m.roughness ?? 0.78));
            m.envMapIntensity = 0.65;
          }
        }
        return m;
      });
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    });
  }

  async loadKey(key, { useLod1 = false } = {}) {
    const cacheKey = useLod1 ? `${key}_lod1` : key;
    if (this.cache.has(cacheKey)) return this.cache.get(cacheKey);
    const meta = MODEL_MANIFEST[key];
    if (!meta) return null;
    const url = (useLod1 && meta.lod1) ? meta.lod1 : meta.url;
    try {
      const gltf = await this.loader.loadAsync(url);
      this.sanitizeMaterials(gltf.scene, meta);
      this.cache.set(cacheKey, gltf);
      return gltf;
    } catch (err) {
      console.warn(`Failed to load model ${cacheKey} (${url}):`, err.message);
      return null;
    }
  }

  async loadCore(onProgress) {
    let done = 0;
    const total = CORE_KEYS.length;
    // Load in batches of 6 so mobile browsers never spike connections
    for (let i = 0; i < total; i += 6) {
      const slice = CORE_KEYS.slice(i, i + 6);
      await Promise.all(
        slice.map(async (key) => {
          await this.loadKey(key);
          done++;
          if (onProgress) onProgress(done / total, key);
        })
      );
    }
  }

  async loadDistrict(bundleName) {
    if (this.loadedDistricts.has(bundleName)) return;
    const keys = DISTRICT_BUNDLES[bundleName];
    if (!keys) return;
    this.loadedDistricts.add(bundleName);
    for (let i = 0; i < keys.length; i += 3) {
      const slice = keys.slice(i, i + 3);
      await Promise.all(slice.map((k) => this.loadKey(k)));
    }
  }

  async loadInteriors() {
    await this.loadDistrict('interiors');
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
   * Normalizes a cloned mesh.
   * IMPORTANT: For asia-3d-assets, keep native 1:1 meter scale (NEVER pass targetHeight).
   */
  fitModel(model, { targetHeight = null, scale = 1, rotY = 0, isAsia = false } = {}) {
    const wrapper = new THREE.Group();
    model.rotation.y = rotY;
    wrapper.add(model);
    if (isAsia && targetHeight === null && scale === 1) {
      wrapper.updateMatrixWorld(true);
      return wrapper;
    }
    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const s = targetHeight && size.y > 0.001 ? targetHeight / size.y : scale;
    model.scale.multiplyScalar(s);
    if (!isAsia) {
      model.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    }
    wrapper.updateMatrixWorld(true);
    return wrapper;
  }
}
