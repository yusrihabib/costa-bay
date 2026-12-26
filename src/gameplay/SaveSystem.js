const SAVE_KEY = 'costa_bay_id_save_v2';
const SAVE_VERSION = 2;

export function createDefaultSave() {
  return {
    version: SAVE_VERSION,
    cash: 250000,
    hp: 100,
    stamina: 100,
    x: -54,
    z: 70,
    yaw: 0.4,
    timeOfDay: 15.2,
    storyStep: 0,
    completedMissions: [],
    ownedVehicles: [],
    totalEarned: 0,
    volumeSfx: 0.8,
    volumeAmbient: 0.5,
  };
}

export function loadSave() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== SAVE_VERSION) return null;
    if (typeof data.cash !== 'number' || Number.isNaN(data.cash)) return null;
    return { ...createDefaultSave(), ...data };
  } catch {
    return null;
  }
}

export function writeSave(state) {
  try {
    const payload = {
      version: SAVE_VERSION,
      cash: Math.round(state.cash),
      hp: Math.round(state.hp),
      stamina: Math.round(state.stamina),
      x: Number(state.x.toFixed(2)),
      z: Number(state.z.toFixed(2)),
      yaw: Number(state.yaw.toFixed(3)),
      timeOfDay: Number((state.timeOfDay ?? 15.2).toFixed(2)),
      storyStep: state.storyStep || 0,
      completedMissions: Array.isArray(state.completedMissions) ? state.completedMissions : [],
      ownedVehicles: Array.isArray(state.ownedVehicles) ? state.ownedVehicles : [],
      totalEarned: Math.round(state.totalEarned || 0),
      volumeSfx: state.volumeSfx ?? 0.8,
      volumeAmbient: state.volumeAmbient ?? 0.5,
    };
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearSave() {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore storage restriction
  }
}
