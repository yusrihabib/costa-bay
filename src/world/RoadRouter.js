import { ROAD_COORDS } from './TerrainHeight.js';

/**
 * Shortest-path GPS route finder along COSTA BAY's 4x4 road intersection grid.
 * Returns an ordered array of { x, z } points from start -> road graph -> destination.
 */
function nearestRoadNode(x, z) {
  let bx = ROAD_COORDS[0], bz = ROAD_COORDS[0];
  let bestX = Infinity, bestZ = Infinity;
  for (let i = 0; i < ROAD_COORDS.length; i++) {
    const dx = Math.abs(x - ROAD_COORDS[i]);
    if (dx < bestX) { bestX = dx; bx = ROAD_COORDS[i]; }
    const dz = Math.abs(z - ROAD_COORDS[i]);
    if (dz < bestZ) { bestZ = dz; bz = ROAD_COORDS[i]; }
  }
  return { ix: bx, iz: bz };
}

export function computeRoadRoute(sx, sz, tx, tz) {
  if (Math.hypot(tx - sx, tz - sz) < 20) {
    return [{ x: sx, z: sz }, { x: tx, z: tz }];
  }
  const s = nearestRoadNode(sx, sz);
  const g = nearestRoadNode(tx, tz);
  const route = [{ x: sx, z: sz }];

  // Step along road intersections (Manhattan on 4x4 grid = guaranteed shortest!)
  let cx = s.ix, cz = s.iz;
  route.push({ x: cx, z: cz });

  const idxOf = (v) => ROAD_COORDS.indexOf(v);
  let iX = idxOf(cx), iZ = idxOf(cz);
  const gX = idxOf(g.ix), gZ = idxOf(g.iz);

  // Move along whichever axis closes more distance first
  while (iX !== gX) {
    iX += iX < gX ? 1 : -1;
    route.push({ x: ROAD_COORDS[iX], z: ROAD_COORDS[iZ] });
  }
  while (iZ !== gZ) {
    iZ += iZ < gZ ? 1 : -1;
    route.push({ x: ROAD_COORDS[iX], z: ROAD_COORDS[iZ] });
  }

  route.push({ x: tx, z: tz });
  return route;
}
