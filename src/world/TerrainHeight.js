/**
 * Single source of truth for terrain heights across COSTA BAY.
 * Used by player feet, NPCs, props, and each wheel of every vehicle.
 */
export const ROAD_COORDS = [-84, -28, 28, 84];
export const ROAD_WIDTH = 13;
export const ROAD_HALF = ROAD_WIDTH * 0.5;
export const WORLD_LIMIT = 104;

// City block centers (3x3 grid between road corridors)
const BLOCK_HALF = 21.5; // (56 - 13) / 2
const BLOCK_CENTERS = [-56, 0, 56];

/**
 * Returns exact Y elevation at world (x, z).
 * - Road: 0.015 (+ cosine speed bump if inside speedBumps list)
 * - Central Plaza park grass: 0.27
 * - City block sidewalks: 0.18
 * - Palma Boardwalk: 0.19
 * - Sloped sand beach (z > 96.6): 0.06 -> -0.02 (z=103) -> -0.65 (z=116), entering ocean around z=110
 * - Outer grass: -0.04
 */
export function getGroundHeight(x, z, speedBumps = null) {
  // 1. Check sloped southern beach & ocean entry first (south of boardwalk)
  if (z > 96.6 && Math.abs(x) <= 185) {
    if (z <= 103.0) {
      const t = (z - 96.6) / (103.0 - 96.6);
      return 0.06 + (t * (-0.02 - 0.06));
    }
    const t = Math.min(1, (z - 103.0) / (13.0));
    return -0.02 + t * (-0.65 - (-0.02));
  }

  // 2. Palma Boardwalk (z = 91 .. 96.6)
  if (Math.abs(x) <= 104 && z >= 91.0 && z <= 96.6) {
    return 0.19;
  }

  // 3. Road corridors (check before sidewalks so intersections stay flat at 0.015)
  let onRoad = false;
  if (z >= -91 && z <= 91 && x >= -91 && x <= 91) {
    for (let i = 0; i < ROAD_COORDS.length; i++) {
      const rc = ROAD_COORDS[i];
      if (Math.abs(x - rc) <= ROAD_HALF || Math.abs(z - rc) <= ROAD_HALF) {
        onRoad = true;
        break;
      }
    }
  }
  if (onRoad) {
    let y = 0.015;
    if (speedBumps && speedBumps.length > 0) {
      for (let i = 0; i < speedBumps.length; i++) {
        const b = speedBumps[i];
        const dx = Math.abs(x - b.x);
        const dz = Math.abs(z - b.z);
        if (dx <= b.hw && dz <= b.hd) {
          // Smooth cosine hump along the narrow axis
          const u = b.alongX ? (dx / b.hw) : (dz / b.hd);
          const bumpH = 0.075 * Math.cos(u * Math.PI * 0.5);
          if (bumpH > 0) y += bumpH;
        }
      }
    }
    return y;
  }

  // 4. Central Plaza park grass (southern half of center block 0,0)
  if (Math.abs(x) <= 17.0 && z >= -1.0 && z <= 17.0) {
    return 0.27;
  }

  // 5. City block sidewalks (3x3 raised pads)
  for (let i = 0; i < BLOCK_CENTERS.length; i++) {
    const bx = BLOCK_CENTERS[i];
    if (Math.abs(x - bx) <= BLOCK_HALF) {
      for (let j = 0; j < BLOCK_CENTERS.length; j++) {
        const bz = BLOCK_CENTERS[j];
        if (Math.abs(z - bz) <= BLOCK_HALF) {
          return 0.18;
        }
      }
    }
  }

  // 6. Outer grass
  return -0.04;
}

/**
 * Returns true if (x, z) lies inside a road intersection box.
 */
export function isInIntersection(x, z, pad = 0) {
  for (let i = 0; i < ROAD_COORDS.length; i++) {
    if (Math.abs(x - ROAD_COORDS[i]) <= ROAD_HALF + pad) {
      for (let j = 0; j < ROAD_COORDS.length; j++) {
        if (Math.abs(z - ROAD_COORDS[j]) <= ROAD_HALF + pad) {
          return { ix: ROAD_COORDS[i], iz: ROAD_COORDS[j] };
        }
      }
    }
  }
  return null;
}

/**
 * Smoothly computes the left-hand driving lane coordinate offset in Three.js (+Y up, +Z forward).
 * For forward (dx, dz), left perpendicular vector is (dz, -dx).
 */
export function getLeftLaneOffset(dx, dz, laneOffset = 3.1) {
  return { ox: dz * laneOffset, oz: -dx * laneOffset };
}
