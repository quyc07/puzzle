const DIRECTIONS = [
  { name: "N", dr: -1, dc: 0, opposite: "S" },
  { name: "E", dr: 0, dc: 1, opposite: "W" },
  { name: "S", dr: 1, dc: 0, opposite: "N" },
  { name: "W", dr: 0, dc: -1, opposite: "E" },
];

const keyOf = (row, col) => `${row},${col}`;

const STAR_POINTS = Array.from({ length: 10 }, (_, index) => {
  const radius = index % 2 === 0 ? 0.98 : 0.48;
  const angle = -Math.PI / 2 + index * Math.PI / 5;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
});

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
    const { x: xi, y: yi } = points[index];
    const { x: xj, y: yj } = points[previous];
    const crosses = (yi > y) !== (yj > y);
    if (crosses && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function isInsideHeart(x, y) {
  const scale = 0.82;
  const heartX = x / scale;
  const heartY = -y / scale;
  return (heartX * heartX + heartY * heartY - 1) ** 3
    - heartX * heartX * heartY * heartY * heartY <= 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function isInsideShape(shape, row, col, size) {
  if (shape === "square") {
    return true;
  }

  const center = (size - 1) / 2;
  const x = (col - center) / (size / 2);
  const y = (row - center) / (size / 2);

  if (shape === "circle") {
    return x * x + y * y <= 1;
  }

  if (shape === "triangle") {
    const progress = row / (size - 1);
    return Math.abs(col - center) <= progress * size / 2;
  }

  if (shape === "invertedTriangle") {
    const progress = 1 - row / (size - 1);
    return Math.abs(col - center) <= progress * size / 2;
  }

  if (shape === "star") {
    return pointInPolygon(x, y, STAR_POINTS);
  }

  if (shape === "heart") {
    return isInsideHeart(x, y);
  }

  if (shape === "diamond") {
    return Math.abs(x) + Math.abs(y) <= 0.9;
  }

  if (shape === "rectangle") {
    return Math.abs(x) <= 0.95 && Math.abs(y) <= 0.58;
  }

  throw new Error(`Unsupported shape: ${shape}`);
}

function connectedComponents(cells) {
  const seen = new Set();
  const components = [];

  for (const cell of cells.values()) {
    if (seen.has(cell.key)) {
      continue;
    }
    const component = [cell];
    seen.add(cell.key);
    for (let index = 0; index < component.length; index += 1) {
      const current = component[index];
      for (const direction of DIRECTIONS) {
        const neighbor = cells.get(keyOf(current.row + direction.dr, current.col + direction.dc));
        if (neighbor && !seen.has(neighbor.key)) {
          seen.add(neighbor.key);
          component.push(neighbor);
        }
      }
    }
    components.push(component);
  }

  return components;
}

// 五角星这类凹形轮廓的尖角可能只剩孤立单格，只保留最大连通块，
// 否则 carveMaze 只会挖通起点所在的那一块，迷宫会出现无法抵达的格子
function largestComponent(cells) {
  const components = connectedComponents(cells);
  if (components.length <= 1) {
    return cells;
  }
  const largest = components.reduce((best, component) => (
    component.length > best.length ? component : best
  ));
  return new Map(largest.map((cell) => [cell.key, cell]));
}

function createCells(shape, size) {
  const cells = new Map();
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (isInsideShape(shape, row, col, size)) {
        const key = keyOf(row, col);
        cells.set(key, {
          key,
          row,
          col,
          walls: { N: true, E: true, S: true, W: true },
        });
      }
    }
  }
  return largestComponent(cells);
}

function neighborsOf(cell, cells) {
  return DIRECTIONS.flatMap((direction) => {
    const neighbor = cells.get(keyOf(cell.row + direction.dr, cell.col + direction.dc));
    return neighbor ? [{ cell: neighbor, direction }] : [];
  });
}

function closestToCenter(cells, size) {
  const center = (size - 1) / 2;
  return [...cells.values()].reduce((best, cell) => {
    const distance = (cell.row - center) ** 2 + (cell.col - center) ** 2;
    return !best || distance < best.distance ? { cell, distance } : best;
  }, null).cell;
}

function carveMaze(cells, start, random) {
  const visited = new Set([start.key]);
  const stack = [start];

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = neighborsOf(current, cells)
      .filter(({ cell }) => !visited.has(cell.key));

    if (options.length === 0) {
      stack.pop();
      continue;
    }

    const choice = options[Math.floor(random() * options.length)];
    current.walls[choice.direction.name] = false;
    choice.cell.walls[choice.direction.opposite] = false;
    visited.add(choice.cell.key);
    stack.push(choice.cell);
  }
}

function openNeighbors(cell, cells) {
  return DIRECTIONS.flatMap((direction) => {
    if (cell.walls[direction.name]) {
      return [];
    }
    const neighbor = cells.get(keyOf(cell.row + direction.dr, cell.col + direction.dc));
    return neighbor ? [neighbor] : [];
  });
}

function distancesFrom(start, cells) {
  const distances = new Map([[start.key, 0]]);
  const previous = new Map();
  const queue = [start];

  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    for (const neighbor of openNeighbors(current, cells)) {
      if (!distances.has(neighbor.key)) {
        distances.set(neighbor.key, distances.get(current.key) + 1);
        previous.set(neighbor.key, current.key);
        queue.push(neighbor);
      }
    }
  }

  return { distances, previous };
}

function outsideDirections(cell, cells) {
  return DIRECTIONS.filter((direction) => (
    !cells.has(keyOf(cell.row + direction.dr, cell.col + direction.dc))
  ));
}

function exteriorOpenings(cell, cells, size) {
  return outsideDirections(cell, cells).filter((direction) => {
    let row = cell.row + direction.dr;
    let col = cell.col + direction.dc;
    while (row >= 0 && row < size && col >= 0 && col < size) {
      if (cells.has(keyOf(row, col))) {
        return false;
      }
      row += direction.dr;
      col += direction.dc;
    }
    return true;
  });
}

function chooseCenterEntrance(target, cells, size) {
  const { distances } = distancesFrom(target, cells);
  const boundaryCells = [...cells.values()]
    .map((cell) => ({ cell, openings: exteriorOpenings(cell, cells, size) }))
    .filter(({ openings }) => openings.length > 0);
  const entrance = boundaryCells.reduce((best, candidate) => (
    !best || (distances.get(candidate.cell.key) ?? -1) > (distances.get(best.cell.key) ?? -1)
      ? candidate
      : best
  ), null).cell;
  const opening = exteriorOpenings(entrance, cells, size).reduce((best, direction) => {
    const outward = (entrance.row - target.row) * direction.dr
      + (entrance.col - target.col) * direction.dc;
    return !best || outward > best.outward ? { direction, outward } : best;
  }, null).direction;

  entrance.walls[opening.name] = false;
  return { entrance, entranceDirection: opening.name };
}

function chooseEndpoints(cells) {
  const allCells = [...cells.values()];
  const topRow = Math.min(...allCells.map((cell) => cell.row));
  const bottomRow = Math.max(...allCells.map((cell) => cell.row));
  const exits = allCells.filter((cell) => cell.row === topRow);
  const entrances = allCells.filter((cell) => cell.row === bottomRow);
  let bestPair;

  for (const entrance of entrances) {
    const { distances } = distancesFrom(entrance, cells);
    for (const exit of exits) {
      const distance = distances.get(exit.key);
      if (!bestPair || distance > bestPair.distance) {
        bestPair = { entrance, exit, distance };
      }
    }
  }

  bestPair.entrance.walls.S = false;
  bestPair.exit.walls.N = false;
  return {
    entrance: bestPair.entrance,
    entranceDirection: "S",
    exit: bestPair.exit,
    exitDirection: "N",
  };
}

function solve(entrance, target, cells) {
  const { previous } = distancesFrom(entrance, cells);
  const path = [];
  let currentKey = target.key;

  while (currentKey) {
    path.push(cells.get(currentKey));
    if (currentKey === entrance.key) {
      return path.reverse();
    }
    currentKey = previous.get(currentKey);
  }

  throw new Error("Maze has no solution");
}

export function generateMaze({
  shape = "circle",
  size = 21,
  seed = Date.now(),
  goalMode = "through",
} = {}) {
  if (!Number.isInteger(size) || size < 7 || size > 61) {
    throw new Error("size must be an integer between 7 and 61");
  }
  if (!["center", "through"].includes(goalMode)) {
    throw new Error("goalMode must be center or through");
  }

  const normalizedSeed = Number(seed) >>> 0;
  const cells = createCells(shape, size);
  const center = closestToCenter(cells, size);
  const start = goalMode === "center" ? center : cells.values().next().value;
  carveMaze(cells, start, mulberry32(normalizedSeed));
  const endpoints = goalMode === "center"
    ? { ...chooseCenterEntrance(start, cells, size), target: start, targetDirection: null }
    : (() => {
      const { entrance, entranceDirection, exit, exitDirection } = chooseEndpoints(cells);
      return { entrance, entranceDirection, target: exit, targetDirection: exitDirection };
    })();
  const solution = solve(endpoints.entrance, endpoints.target, cells);

  return {
    shape,
    size,
    seed: normalizedSeed,
    goalMode,
    cells,
    center,
    ...endpoints,
    solution,
  };
}

export function validateMaze(maze) {
  const { distances } = distancesFrom(maze.entrance, maze.cells);
  const passageCount = [...maze.cells.values()].reduce((count, cell) => {
    const eastIsPassage = !cell.walls.E && maze.cells.has(keyOf(cell.row, cell.col + 1));
    const southIsPassage = !cell.walls.S && maze.cells.has(keyOf(cell.row + 1, cell.col));
    return count + (eastIsPassage ? 1 : 0) + (southIsPassage ? 1 : 0);
  }, 0);

  return {
    connected: distances.size === maze.cells.size,
    perfect: passageCount === maze.cells.size - 1,
    boundaryOpenings: [...maze.cells.values()].reduce((count, cell) => (
      count + outsideDirections(cell, maze.cells)
        .filter((direction) => !cell.walls[direction.name]).length
    ), 0),
    solutionLength: maze.solution.length,
  };
}

export function attemptMove(maze, current, directionName) {
  const direction = DIRECTIONS.find((candidate) => candidate.name === directionName);
  if (!direction) {
    throw new Error(`Unsupported direction: ${directionName}`);
  }
  if (current.walls[direction.name]) {
    return { cell: current, moved: false };
  }

  const next = maze.cells.get(keyOf(current.row + direction.dr, current.col + direction.dc));
  return next ? { cell: next, moved: true } : { cell: current, moved: false };
}

export function findPath(maze, start, target) {
  return solve(start, target, maze.cells);
}

export function mazeToSvg(maze, {
  showSolution = false,
  cellSize = 24,
  playerPath = [],
  solutionPath = maze.solution,
  treasureCell = null,
  treasureCollected = false,
  targetLocked = false,
  fogVisibleKeys = null,
} = {}) {
  const padding = cellSize * 1.6;
  const extent = maze.size * cellSize;
  const width = extent + padding * 2;
  const height = width + cellSize * 1.15;
  const lineWidth = Math.max(2, cellSize * 0.11);
  const segments = new Set();

  const addSegment = (x1, y1, x2, y2) => {
    const first = `${x1},${y1}`;
    const second = `${x2},${y2}`;
    segments.add(first < second ? `${first} ${second}` : `${second} ${first}`);
  };

  for (const cell of maze.cells.values()) {
    const x = padding + cell.col * cellSize;
    const y = padding + cell.row * cellSize;
    if (cell.walls.N) addSegment(x, y, x + cellSize, y);
    if (cell.walls.E) addSegment(x + cellSize, y, x + cellSize, y + cellSize);
    if (cell.walls.S) addSegment(x, y + cellSize, x + cellSize, y + cellSize);
    if (cell.walls.W) addSegment(x, y, x, y + cellSize);
  }

  const wallLines = [...segments].map((segment) => {
    const [first, second] = segment.split(" ");
    const [x1, y1] = first.split(",");
    const [x2, y2] = second.split(",");
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
  }).join("");

  const centerOf = (cell) => ({
    x: padding + (cell.col + 0.5) * cellSize,
    y: padding + (cell.row + 0.5) * cellSize,
  });
  const directionOf = (name) => DIRECTIONS.find((direction) => direction.name === name);
  const extendOutside = (cell, directionName) => {
    const point = centerOf(cell);
    const direction = directionOf(directionName);
    return {
      x: point.x + direction.dc * cellSize,
      y: point.y + direction.dr * cellSize,
    };
  };
  const target = centerOf(maze.target);
  const entrance = centerOf(maze.entrance);
  const entranceOutside = extendOutside(maze.entrance, maze.entranceDirection);
  const solutionPoints = [
    `${entranceOutside.x},${entranceOutside.y}`,
    ...solutionPath
    .map((cell) => {
      const point = centerOf(cell);
      return `${point.x},${point.y}`;
    }),
    ...(maze.targetDirection
      ? [extendOutside(maze.target, maze.targetDirection)]
        .map((point) => `${point.x},${point.y}`)
      : []),
  ].join(" ");
  const playerPoints = playerPath.map((cell) => {
    const point = centerOf(cell);
    return `${point.x},${point.y}`;
  }).join(" ");
  const player = playerPath.length > 0 ? centerOf(playerPath.at(-1)) : null;
  const treasure = treasureCell ? centerOf(treasureCell) : null;
  const targetIsVisible = !fogVisibleKeys || fogVisibleKeys.has(maze.target.key);
  const targetLabel = maze.goalMode === "center" ? "终点" : "出口";
  const targetColor = targetLocked ? "#9aa2a1" : "#ef8354";
  const shapeLabels = {
    triangle: "三角形",
    invertedTriangle: "倒三角",
    square: "正方形",
    circle: "圆形",
    star: "五角星",
    heart: "爱心",
    diamond: "菱形",
    rectangle: "长方形",
  };
  const goalModeLabels = { center: "中心终点", through: "贯穿出口" };
  const watermark = `随机种子 ${maze.seed} · ${shapeLabels[maze.shape]} · ${maze.size}×${maze.size} · ${goalModeLabels[maze.goalMode]} · V1`;
  const reproduction = JSON.stringify({
    version: 1,
    seed: maze.seed,
    shape: maze.shape,
    size: maze.size,
    goalMode: maze.goalMode,
  });
  const fogOverlap = lineWidth / 2;
  const fogCells = fogVisibleKeys
    ? [...maze.cells.values()]
      .filter((cell) => !fogVisibleKeys.has(cell.key))
      .map((cell) => (
        `<rect class="fog-cell" x="${padding + cell.col * cellSize - fogOverlap}" y="${padding + cell.row * cellSize - fogOverlap}" width="${cellSize + fogOverlap * 2}" height="${cellSize + fogOverlap * 2}" fill="url(#fog-glass)" />`
      ))
      .join("")
    : "";
  const fogDefinitions = fogVisibleKeys ? `<defs>
    <linearGradient id="fog-glass" gradientUnits="userSpaceOnUse" x1="${padding}" y1="${padding}" x2="${padding + extent}" y2="${padding + extent}">
      <stop offset="0" stop-color="#edf5f3" stop-opacity="1" />
      <stop offset="0.48" stop-color="#bdcfcc" stop-opacity="1" />
      <stop offset="1" stop-color="#8fa8a4" stop-opacity="1" />
    </linearGradient>
    <filter id="fog-frost" x="-4%" y="-4%" width="108%" height="108%">
      <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="3" seed="${maze.seed % 97}" result="noise" />
      <feColorMatrix in="noise" type="matrix" values="1 0 0 0 0.15 0 1 0 0 0.2 0 0 1 0 0.19 0 0 0 0.22 0" result="frost" />
      <feComposite in="frost" in2="SourceGraphic" operator="in" result="clippedFrost" />
      <feGaussianBlur in="clippedFrost" stdDeviation="0.35" result="softFrost" />
      <feBlend in="SourceGraphic" in2="softFrost" mode="screen" />
    </filter>
  </defs>` : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${maze.shape} maze" data-maze-version="1" data-maze-seed="${maze.seed}" data-maze-shape="${maze.shape}" data-maze-size="${maze.size}" data-maze-goal-mode="${maze.goalMode}">
  <metadata id="maze-reproduction">${reproduction}</metadata>
  ${fogDefinitions}
  <rect width="100%" height="100%" fill="#fffdf8" />
  <text x="${width / 2}" y="${padding + extent / 2}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-28 ${width / 2} ${padding + extent / 2})" font-family="sans-serif" font-size="${cellSize * 1.25}" font-weight="700" letter-spacing="0.08em" fill="#657172" opacity="0.22">SEED · ${maze.seed}</text>
  ${showSolution ? `<polyline id="maze-solution" points="${solutionPoints}" fill="none" stroke="#ef8354" stroke-width="${cellSize * 0.28}" stroke-linecap="round" stroke-linejoin="round" opacity="0.8" />` : ""}
  ${player ? `<polyline id="player-trail" points="${playerPoints}" fill="none" stroke="#2a7f78" stroke-width="${cellSize * 0.24}" stroke-linecap="round" stroke-linejoin="round" opacity="0.68" />` : ""}
  <g fill="none" stroke="#172326" stroke-width="${lineWidth}" stroke-linecap="square">${wallLines}</g>
  ${targetIsVisible ? `<circle id="maze-target" cx="${target.x}" cy="${target.y}" r="${cellSize * 0.3}" fill="${targetColor}" />` : ""}
  <circle cx="${entrance.x}" cy="${entrance.y}" r="${cellSize * 0.18}" fill="#2a7f78" />
  ${treasure && !treasureCollected ? `<circle id="maze-treasure" cx="${treasure.x}" cy="${treasure.y}" r="${cellSize * 0.38}" fill="#f4c95d" stroke="#9a6b12" stroke-width="${cellSize * 0.1}" /><text x="${treasure.x}" y="${treasure.y + cellSize * 0.18}" text-anchor="middle" font-family="sans-serif" font-size="${cellSize * 0.55}" font-weight="700" fill="#704b09">★</text>` : ""}
  ${targetIsVisible ? `<text x="${target.x}" y="${target.y - cellSize * 0.72}" text-anchor="middle" font-family="sans-serif" font-size="${cellSize * 0.48}" font-weight="700" fill="#b64d2e">${targetLabel}</text>` : ""}
  ${fogVisibleKeys ? `<g id="fog-overlay" filter="url(#fog-frost)">${fogCells}</g>` : ""}
  ${player ? `<circle id="maze-player" cx="${player.x}" cy="${player.y}" r="${cellSize * 0.32}" fill="#fffdf8" stroke="#11665f" stroke-width="${cellSize * 0.15}" />` : ""}
  <line x1="${padding}" y1="${width + cellSize * 0.12}" x2="${width - padding}" y2="${width + cellSize * 0.12}" stroke="#657172" stroke-width="1" opacity="0.28" />
  <text x="${width / 2}" y="${width + cellSize * 0.72}" text-anchor="middle" font-family="sans-serif" font-size="${cellSize * 0.42}" letter-spacing="0.04em" fill="#657172" opacity="0.78">${watermark}</text>
</svg>`;
}
