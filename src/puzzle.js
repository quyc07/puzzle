import { WORLD_COUNTRIES, WORLD_VIEWBOX } from "./world-data.js?v=1";

export const PIECE_COUNTS = [8, 12, 16];

export const DIFFICULTY_LABELS = {
  easy: "轻松",
  standard: "标准",
  hard: "挑战",
};

export const DIFFICULTY_PIECE_COUNTS = {
  easy: 8,
  standard: 12,
  hard: 16,
};

export const MAJOR_COUNTRY_IDS = ["CHN", "USA", "RUS", "CAN", "BRA", "AUS", "IND", "JPN", "GBR", "FRA", "DEU"];

export const PIECE_PALETTE = [
  "#2f7f76",
  "#c66b4b",
  "#d9a441",
  "#6f8f4e",
  "#4e78a6",
  "#9a6aa6",
  "#bf7f52",
  "#4da3a8",
  "#8b9b53",
  "#c85c64",
  "#7e6db0",
  "#3e9374",
  "#d48a3d",
  "#5f83b8",
  "#b05c8a",
  "#7a9a6b",
];

const CONTINENT_ORDER = ["North America", "South America", "Europe", "Africa", "Asia", "Oceania"];

const PIECE_ALLOCATIONS = {
  8: {
    "North America": 2,
    "South America": 1,
    Europe: 2,
    Africa: 1,
    Asia: 1,
    Oceania: 1,
  },
  12: {
    "North America": 3,
    "South America": 1,
    Europe: 2,
    Africa: 2,
    Asia: 3,
    Oceania: 1,
  },
  16: {
    "North America": 3,
    "South America": 2,
    Europe: 3,
    Africa: 2,
    Asia: 4,
    Oceania: 2,
  },
};

const byId = new Map(WORLD_COUNTRIES.map((country) => [country.id, country]));
const neighborsById = new Map(
  WORLD_COUNTRIES.map((country) => [
    country.id,
    new Set(country.neighbors.filter((neighborId) => byId.has(neighborId))),
  ]),
);

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function areaOf(countryIds) {
  return countryIds.reduce((total, id) => total + byId.get(id).area, 0);
}

function centroidOf(countryIds) {
  let x = 0;
  let y = 0;
  let weight = 0;
  for (const id of countryIds) {
    const country = byId.get(id);
    x += country.centroid[0] * country.area;
    y += country.centroid[1] * country.area;
    weight += country.area;
  }
  return [x / weight, y / weight];
}

function bboxOf(countryIds) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const id of countryIds) {
    const [x0, y0, x1, y1] = byId.get(id).bbox;
    minX = Math.min(minX, x0);
    minY = Math.min(minY, y0);
    maxX = Math.max(maxX, x1);
    maxY = Math.max(maxY, y1);
  }
  return [minX, minY, maxX, maxY];
}

function isConnected(countryIds, scope = null) {
  if (countryIds.length <= 1) {
    return true;
  }
  const allowed = new Set(countryIds);
  const scopeSet = scope ?? allowed;
  const seen = new Set([countryIds[0]]);
  const stack = [countryIds[0]];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const neighborId of neighborsById.get(current) ?? []) {
      if (allowed.has(neighborId) && scopeSet.has(neighborId) && !seen.has(neighborId)) {
        seen.add(neighborId);
        stack.push(neighborId);
      }
    }
  }
  return seen.size === allowed.size;
}

function components(countryIds, scope = null) {
  const allowed = new Set(countryIds);
  const scopeSet = scope ?? allowed;
  const remaining = new Set(countryIds);
  const result = [];
  while (remaining.size > 0) {
    const start = remaining.values().next().value;
    const component = [start];
    remaining.delete(start);
    for (let index = 0; index < component.length; index += 1) {
      const current = component[index];
      for (const neighborId of neighborsById.get(current) ?? []) {
        if (allowed.has(neighborId) && scopeSet.has(neighborId) && remaining.has(neighborId)) {
          remaining.delete(neighborId);
          component.push(neighborId);
        }
      }
    }
    result.push(component);
  }
  return result;
}

function compactness(countryIds) {
  if (countryIds.length <= 1) {
    return 0.05;
  }
  const [centerX, centerY] = centroidOf(countryIds);
  let spread = 0;
  let weight = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const id of countryIds) {
    const country = byId.get(id);
    minX = Math.min(minX, country.bbox[0]);
    minY = Math.min(minY, country.bbox[1]);
    maxX = Math.max(maxX, country.bbox[2]);
    maxY = Math.max(maxY, country.bbox[3]);
    spread += country.area * Math.hypot(country.centroid[0] - centerX, country.centroid[1] - centerY);
    weight += country.area;
  }
  const bboxArea = Math.max(100, (maxX - minX) * (maxY - minY));
  const area = areaOf(countryIds);
  return (spread / weight) / Math.sqrt(area) + (area / bboxArea) * 0.35;
}

function sortedIds(countryIds) {
  return [...countryIds].sort((first, second) => first.localeCompare(second));
}

function splitByLine(countryIds, rng) {
  const scope = new Set(countryIds);
  const [centerX, centerY] = centroidOf(countryIds);
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const id of countryIds) {
    const country = byId.get(id);
    const dx = country.centroid[0] - centerX;
    const dy = country.centroid[1] - centerY;
    xx += country.area * dx * dx;
    xy += country.area * dx * dy;
    yy += country.area * dy * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy) + (rng() - 0.5) * 1.05;
  const directionX = Math.cos(angle);
  const directionY = Math.sin(angle);
  const ordered = countryIds
    .map((id) => {
      const country = byId.get(id);
      return {
        id,
        projection: (country.centroid[0] - centerX) * directionX + (country.centroid[1] - centerY) * directionY,
      };
    })
    .sort((first, second) => first.projection - second.projection || first.id.localeCompare(second.id));

  const totalArea = areaOf(countryIds);
  let accumulated = 0;
  let cutIndex = 0;
  for (; cutIndex < ordered.length - 1; cutIndex += 1) {
    accumulated += byId.get(ordered[cutIndex].id).area;
    if (accumulated >= totalArea / 2) {
      break;
    }
  }

  let sideA = new Set(ordered.slice(0, cutIndex + 1).map((item) => item.id));
  let sideB = new Set(ordered.slice(cutIndex + 1).map((item) => item.id));
  if (sideA.size === 0 || sideB.size === 0) {
    return null;
  }

  for (let pass = 0; pass < 6; pass += 1) {
    let changed = false;
    for (const [side, other] of [[sideA, sideB], [sideB, sideA]]) {
      const parts = components([...side], scope);
      if (parts.length <= 1) {
        continue;
      }
      parts.sort((first, second) => areaOf(second) - areaOf(first) || sortedIds(second)[0].localeCompare(sortedIds(first)[0]));
      for (const part of parts.slice(1)) {
        for (const id of part) {
          side.delete(id);
          other.add(id);
        }
        changed = true;
      }
    }
    if (!changed) {
      break;
    }
  }

  if (
    sideA.size === 0
    || sideB.size === 0
    || !isConnected([...sideA], scope)
    || !isConnected([...sideB], scope)
  ) {
    return null;
  }
  return [sideA, sideB];
}

function splitByGrowth(countryIds, rng) {
  const scope = new Set(countryIds);
  const pool = [...countryIds]
    .sort((first, second) => byId.get(second).area - byId.get(first).area || first.localeCompare(second))
    .slice(0, Math.min(countryIds.length, Math.max(6, Math.ceil(countryIds.length * 0.4))));

  let seedA = pool[Math.floor(rng() * pool.length)];
  let seedB = pool[Math.floor(rng() * pool.length)];
  let farthest = -1;
  for (const first of pool) {
    for (const second of pool) {
      if (first === second) {
        continue;
      }
      const firstCountry = byId.get(first);
      const secondCountry = byId.get(second);
      const distance = Math.hypot(
        firstCountry.centroid[0] - secondCountry.centroid[0],
        firstCountry.centroid[1] - secondCountry.centroid[1],
      );
      if (distance > farthest) {
        farthest = distance;
        seedA = first;
        seedB = second;
      }
    }
  }
  if (seedA === seedB) {
    const others = sortedIds(countryIds).filter((id) => id !== seedA);
    seedB = others[Math.floor(rng() * others.length)];
  }

  const sideA = new Set([seedA]);
  const sideB = new Set([seedB]);
  let areaA = byId.get(seedA).area;
  let areaB = byId.get(seedB).area;
  const distanceTo = (id, seedId) => Math.hypot(
    byId.get(id).centroid[0] - byId.get(seedId).centroid[0],
    byId.get(id).centroid[1] - byId.get(seedId).centroid[1],
  );

  while (sideA.size + sideB.size < scope.size) {
    const frontierA = [...scope].filter((id) => (
      !sideA.has(id)
      && !sideB.has(id)
      && [...(neighborsById.get(id) ?? [])].some((neighborId) => sideA.has(neighborId))
    ));
    const frontierB = [...scope].filter((id) => (
      !sideA.has(id)
      && !sideB.has(id)
      && [...(neighborsById.get(id) ?? [])].some((neighborId) => sideB.has(neighborId))
    ));
    if (frontierA.length === 0 && frontierB.length === 0) {
      return null;
    }
    const chooseA = frontierA.length > 0 && (frontierB.length === 0 || areaA <= areaB);
    const frontier = chooseA ? frontierA : frontierB;
    const seed = chooseA ? seedA : seedB;
    frontier.sort((first, second) => (
      distanceTo(first, seed) - distanceTo(second, seed)
      || byId.get(second).area - byId.get(first).area
      || first.localeCompare(second)
    ));
    const picked = frontier[0];
    if (chooseA) {
      sideA.add(picked);
      areaA += byId.get(picked).area;
    } else {
      sideB.add(picked);
      areaB += byId.get(picked).area;
    }
  }

  if (!isConnected([...sideA], scope) || !isConnected([...sideB], scope)) {
    return null;
  }
  return [sideA, sideB];
}

function splitScore(split) {
  const areaA = areaOf([...split[0]]);
  const areaB = areaOf([...split[1]]);
  const balance = Math.abs(areaA - areaB) / (areaA + areaB);
  return balance + 0.35 * (compactness([...split[0]]) + compactness([...split[1]]));
}

function splitPiece(countryIds, rng) {
  const candidates = [];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const split = splitByLine(countryIds, rng);
    if (split) {
      candidates.push(split);
    }
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const split = splitByGrowth(countryIds, rng);
    if (split) {
      candidates.push(split);
    }
  }
  if (candidates.length === 0) {
    throw new Error("Unable to split connected puzzle region");
  }
  const scored = candidates
    .map((split) => ({ split, score: splitScore(split) }))
    .sort((first, second) => first.score - second.score);
  const bestScore = scored[0].score;
  const acceptable = scored.filter((candidate) => candidate.score <= bestScore * 1.14 + 0.04);
  return acceptable[Math.floor(rng() * acceptable.length)].split;
}

function allocationFor(pieceCount) {
  if (PIECE_ALLOCATIONS[pieceCount]) {
    return PIECE_ALLOCATIONS[pieceCount];
  }
  const counts = Object.fromEntries(CONTINENT_ORDER.map((continent) => [continent, 1]));
  const areas = Object.fromEntries(CONTINENT_ORDER.map((continent) => [
    continent,
    areaOf(WORLD_COUNTRIES.filter((country) => country.continent === continent).map((country) => country.id)),
  ]));
  const countryCounts = Object.fromEntries(CONTINENT_ORDER.map((continent) => [
    continent,
    WORLD_COUNTRIES.filter((country) => country.continent === continent).length,
  ]));
  let remaining = Math.max(0, pieceCount - CONTINENT_ORDER.length);
  while (remaining > 0) {
    const candidates = CONTINENT_ORDER.filter((continent) => counts[continent] < countryCounts[continent]);
    if (candidates.length === 0) {
      break;
    }
    candidates.sort((first, second) => (
      areas[second] / counts[second] - areas[first] / counts[first]
      || CONTINENT_ORDER.indexOf(first) - CONTINENT_ORDER.indexOf(second)
    ));
    counts[candidates[0]] += 1;
    remaining -= 1;
  }
  return counts;
}

function shuffle(items, rng) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function buildPuzzle({ pieceCount = 12, seed = 1 } = {}) {
  if (!Number.isInteger(pieceCount) || pieceCount < CONTINENT_ORDER.length) {
    throw new Error(`pieceCount must be an integer >= ${CONTINENT_ORDER.length}`);
  }
  if (!Number.isInteger(seed)) {
    throw new Error("seed must be an integer");
  }

  const rng = createSeededRandom(seed);
  const allocation = allocationFor(pieceCount);
  const regionGroups = [];

  for (const continent of CONTINENT_ORDER) {
    const continentIds = WORLD_COUNTRIES
      .filter((country) => country.continent === continent)
      .map((country) => country.id);
    const target = Math.min(allocation[continent] ?? 1, continentIds.length);
    if (target <= 0) {
      continue;
    }
    let localPieces = [continentIds];
    while (localPieces.length < target) {
      const splittable = localPieces
        .map((countryIds, index) => ({
          countryIds,
          index,
          area: areaOf(countryIds),
        }))
        .filter((piece) => piece.countryIds.length > 1)
        .sort((first, second) => second.area - first.area || first.index - second.index);
      if (splittable.length === 0) {
        break;
      }
      const targetPiece = splittable[0];
      const [sideA, sideB] = splitPiece(targetPiece.countryIds, rng);
      localPieces.splice(targetPiece.index, 1, sortedIds(sideA), sortedIds(sideB));
    }
    regionGroups.push(...localPieces);
  }

  const trayRng = createSeededRandom((seed ^ 0x9e3779b9) >>> 0);
  const trayOrder = shuffle(regionGroups.map((_, index) => index), trayRng);
  const pieceIndexByRegion = new Map(trayOrder.map((regionIndex, order) => [regionIndex, order]));

  const pieces = regionGroups
    .map((countryIds, regionIndex) => {
      const countries = countryIds.map((id) => byId.get(id));
      const bbox = bboxOf(countryIds);
      const centroid = centroidOf(countryIds);
      const order = pieceIndexByRegion.get(regionIndex);
      return {
        id: `piece-${String(order + 1).padStart(2, "0")}`,
        order,
        color: PIECE_PALETTE[order % PIECE_PALETTE.length],
        continent: countries[0].continent,
        countryIds,
        countries,
        countryCount: countries.length,
        area: Number(areaOf(countryIds).toFixed(1)),
        centroid: centroid.map((value) => Number(value.toFixed(1))),
        bbox: bbox.map((value) => Number(value.toFixed(1))),
        center: [
          Number(((bbox[0] + bbox[2]) / 2).toFixed(1)),
          Number(((bbox[1] + bbox[3]) / 2).toFixed(1)),
        ],
      };
    })
    .sort((first, second) => first.order - second.order);

  return {
    seed,
    pieceCount: pieces.length,
    viewBox: WORLD_VIEWBOX,
    pieces,
  };
}

export function validatePuzzle(puzzle) {
  const errors = [];
  const seenCountries = new Set();
  const pieces = puzzle.pieces ?? [];

  if (pieces.length !== puzzle.pieceCount) {
    errors.push("pieces length does not match pieceCount");
  }

  for (const piece of pieces) {
    const continents = new Set(piece.countries.map((country) => country.continent));
    if (continents.size !== 1) {
      errors.push(`${piece.id} spans multiple continents`);
    }
    for (const countryId of piece.countryIds) {
      if (seenCountries.has(countryId)) {
        errors.push(`${countryId} appears in more than one piece`);
      }
      seenCountries.add(countryId);
      const belongsToContinent = piece.countries.some((country) => country.id === countryId);
      if (!belongsToContinent) {
        errors.push(`${countryId} is missing from ${piece.id}`);
      }
    }
    const scope = new Set(piece.countryIds);
    if (!isConnected(piece.countryIds, scope)) {
      errors.push(`${piece.id} is not geographically connected`);
    }
  }

  const missingCountries = WORLD_COUNTRIES
    .map((country) => country.id)
    .filter((countryId) => !seenCountries.has(countryId));
  if (missingCountries.length > 0) {
    errors.push(`missing countries: ${missingCountries.join(", ")}`);
  }

  const fragmentWarnings = MAJOR_COUNTRY_IDS.filter((countryId) => {
    const occurrences = pieces.filter((piece) => piece.countryIds.includes(countryId)).length;
    return occurrences !== 1;
  });
  if (fragmentWarnings.length > 0) {
    errors.push(`major countries must stay whole: ${fragmentWarnings.join(", ")}`);
  }

  return {
    valid: errors.length === 0,
    errors,
    pieceCount: pieces.length,
    countryCount: seenCountries.size,
  };
}

export function pieceViewBox(piece, paddingRatio = 0.06) {
  const [minX, minY, maxX, maxY] = piece.bbox;
  const width = maxX - minX;
  const height = maxY - minY;
  const padding = Math.max(4, Math.max(width, height) * paddingRatio);
  return {
    x: Number((minX - padding).toFixed(1)),
    y: Number((minY - padding).toFixed(1)),
    width: Number((width + padding * 2).toFixed(1)),
    height: Number((height + padding * 2).toFixed(1)),
  };
}

export function pieceContainsPoint(piece, x, y, tolerance = 34) {
  const [minX, minY, maxX, maxY] = piece.bbox;
  if (x < minX - tolerance || x > maxX + tolerance || y < minY - tolerance || y > maxY + tolerance) {
    return false;
  }
  return Math.hypot(x - piece.center[0], y - piece.center[1]) <= Math.hypot(maxX - minX, maxY - minY) / 2 + tolerance;
}

export function getWorldCountry(id) {
  return byId.get(id);
}

export function getAllCountries() {
  return WORLD_COUNTRIES;
}
