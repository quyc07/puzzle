import { COLLISION_PENALTY_MS, directionFromSwipe, remainingTime, timeLimitForMaze, visibleCellsForFog } from "./game.js?v=7";
import { attemptMove, findPath, generateMaze, mazeToSvg, validateMaze } from "./maze.js?v=21";

const shapeNames = {
  triangle: "三角形",
  invertedTriangle: "倒三角",
  square: "正方形",
  circle: "圆形",
  star: "五角星",
  heart: "爱心",
  diamond: "菱形",
  rectangle: "长方形",
};

const difficultySizes = {
  easy: 15,
  medium: 23,
  hard: 31,
};

const goalModeNames = {
  center: "中心终点",
  through: "贯穿出口",
};

const gameModeNames = {
  classic: "经典闯关",
  treasure: "取宝逃生",
  timeAttack: "计时挑战",
  fog: "迷雾探索",
};

const form = document.querySelector("#maze-form");
const preview = document.querySelector("#maze-preview");
const previewPanel = document.querySelector(".preview-panel");
const seedInput = document.querySelector("#seed");
const solutionInput = document.querySelector("#show-solution");
const downloadButton = document.querySelector("#download-svg");
const stats = document.querySelector("#maze-stats");
const playButton = document.querySelector("#start-play");
const stopButton = document.querySelector("#stop-play");
const playStatus = document.querySelector("#play-status");
const playHint = document.querySelector("#play-hint");
const timeDisplay = document.querySelector("#play-time");
const timeLabel = document.querySelector("#time-label");
const moveDisplay = document.querySelector("#play-moves");
const collisionDisplay = document.querySelector("#play-collisions");
const directionButtons = [...document.querySelectorAll("[data-direction]")];
const gameModeInputs = [...document.querySelectorAll('input[name="gameMode"]')];
const centerGoalInput = form.elements.goalMode[0];
const throughGoalInput = form.elements.goalMode[1];
const treasureLegend = document.querySelector("#treasure-legend");
const fogLegend = document.querySelector("#fog-legend");
const celebrationBanner = document.querySelector("#celebration-banner");
const celebrationTitle = document.querySelector("#celebration-title");
const fireworksLayer = document.querySelector("#fireworks-layer");
const settingsLock = document.querySelector("#settings-lock");
const mazeAnnouncer = document.querySelector("#maze-announcer");
const settingControls = [...form.querySelectorAll("input, button")];

const FIREWORK_EMOJIS = ["🎉", "🎊", "✨", "⭐", "🏆", "🧭", "🎈", "💫"];

let maze;
let timerId;
let playState;
let swipeStart;

function randomSeed() {
  return Math.floor(Math.random() * 0xffffffff);
}

function selectedValue(name) {
  return form.elements[name].value;
}

function selectedGameMode() {
  return gameModeInputs.find((input) => input.checked).value;
}

function formatTime(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function elapsedTime() {
  if (!playState?.startedAt) {
    return 0;
  }
  const endTime = playState.completedAt ?? playState.failedAt ?? playState.abortedAt ?? Date.now();
  return endTime - playState.startedAt;
}

function updatePlayUI() {
  const isActive = Boolean(playState?.active);
  const isCompleted = Boolean(playState?.completedAt);
  const isFailed = Boolean(playState?.failedAt);
  const isAborted = Boolean(playState?.abortedAt);
  const isTreasureMode = playState?.gameMode === "treasure";
  const isTimeAttack = playState?.gameMode === "timeAttack";
  const isFogMode = playState?.gameMode === "fog";

  if (isAborted) {
    playStatus.textContent = "本次挑战已结束";
    playHint.textContent = `保留了 ${playState.moves} 步的成绩，可以重新开始或换个模式`;
  } else if (isTimeAttack) {
    playStatus.textContent = isFailed ? "超时了！" : isCompleted ? "限时通关！" : isActive ? "与时间赛跑" : "准备计时挑战";
    playHint.textContent = isFailed
      ? `差一点点，再试一次吧`
      : isCompleted ? `剩余 ${formatTime(remainingTime(playState))}，共移动 ${playState.moves} 步`
        : isActive ? `尽快抵达目标，撞墙会扣 ${COLLISION_PENALTY_MS / 1000} 秒` : "在倒计时结束前抵达目标";
  } else if (isTreasureMode) {
    playStatus.textContent = isCompleted
      ? "夺宝成功，胜利逃出！"
      : playState.treasureCollected ? "宝物已到手" : isActive ? "寻找中心宝物" : "准备取宝逃生";
    playHint.textContent = isCompleted
      ? `你用 ${playState.moves} 步完成了夺宝逃生`
      : playState.treasureCollected
        ? "出口已解锁，快带着宝物离开"
        : isActive ? "先到中心取得星星，出口才会解锁" : "先取中心宝物，再从外部出口逃出";
  } else if (isFogMode) {
    playStatus.textContent = isCompleted ? "拨开迷雾，顺利通关！" : isActive ? "探索迷雾中" : "准备迷雾探索";
    playHint.textContent = isCompleted
      ? `你用 ${playState.moves} 步走出了迷雾`
      : isActive ? "附近与走过的区域会保持可见" : "从入口出发，在迷雾中寻找目标";
  } else {
    playStatus.textContent = isCompleted ? "漂亮，通关了！" : isActive ? "闯关进行中" : "准备出发";
    playHint.textContent = isCompleted
      ? `你用 ${playState.moves} 步抵达目标`
      : isActive ? "使用方向键、WASD 或下方按钮移动" : "从入口走到陶土色目标";
  }
  timeLabel.textContent = isTimeAttack ? "剩余" : "时间";
  timeDisplay.textContent = formatTime(isTimeAttack ? remainingTime(playState) : elapsedTime());
  moveDisplay.textContent = String(playState?.moves ?? 0);
  collisionDisplay.textContent = String(playState?.collisions ?? 0);
  playButton.textContent = isCompleted || isFailed ? "再来一局" : isActive ? "重新开始" : "开始闯关";
  if (isAborted) {
    playButton.textContent = "重新开始";
  }
  stopButton.disabled = !isActive;
  directionButtons.forEach((button) => {
    button.disabled = !isActive;
  });
  gameModeInputs.forEach((input) => {
    input.disabled = isActive;
  });
  settingControls.forEach((control) => {
    control.disabled = isActive || (control === centerGoalInput && selectedGameMode() === "treasure");
  });
  form.classList.toggle("is-locked", isActive);
  settingsLock.hidden = !isActive;
  preview.classList.toggle("is-playing", isActive);
  previewPanel.classList.toggle("is-playing", isActive);
  document.body.classList.toggle("is-playing", isActive);
  if (isActive) {
    window.requestAnimationFrame(fitMazeToStage);
  }
}

function stopTimer() {
  if (timerId) {
    window.clearInterval(timerId);
    timerId = undefined;
  }
}

function resetPlay() {
  stopTimer();
  swipeStart = undefined;
  celebrationBanner.hidden = true;
  celebrationBanner.classList.remove("show");
  playState = {
    active: false,
    completedAt: null,
    failedAt: null,
    abortedAt: null,
    startedAt: null,
    moves: 0,
    collisions: 0,
    path: [],
    gameMode: selectedGameMode(),
    treasureCollected: false,
    penaltyMs: 0,
    timeLimitMs: timeLimitForMaze(maze),
  };
}

function render() {
  const showSolution = solutionInput.checked;
  const isTreasureMode = playState.gameMode === "treasure";
  const isFogMode = playState.gameMode === "fog";
  const treasureSolution = isTreasureMode
    ? [
      ...findPath(maze, maze.entrance, maze.center),
      ...findPath(maze, maze.center, maze.target).slice(1),
    ]
    : maze.solution;
  preview.innerHTML = mazeToSvg(maze, {
    showSolution,
    playerPath: playState.path,
    solutionPath: treasureSolution,
    treasureCell: isTreasureMode ? maze.center : null,
    treasureCollected: playState.treasureCollected,
    targetLocked: isTreasureMode && !playState.treasureCollected,
    fogVisibleKeys: isFogMode ? visibleCellsForFog(maze, playState.path) : null,
  });
  const validation = validateMaze(maze);
  stats.textContent = `${shapeNames[maze.shape]} · ${gameModeNames[playState.gameMode]} · ${goalModeNames[maze.goalMode]} · ${validation.solutionLength} 步`;
  downloadButton.disabled = false;
  treasureLegend.hidden = !isTreasureMode;
  fogLegend.hidden = !isFogMode;
  updatePlayUI();
}

// 闯关时按迷宫容器的可用宽高动态取最大尺寸，保证既不超出屏幕也不被裁切
function fitMazeToStage() {
  if (!playState?.active) {
    return;
  }
  const svg = preview.querySelector("svg");
  if (!svg?.viewBox?.baseVal?.height) {
    return;
  }
  const style = window.getComputedStyle(preview);
  const availableWidth =
    preview.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const availableHeight =
    preview.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  if (availableWidth <= 0 || availableHeight <= 0) {
    return;
  }
  const ratio = svg.viewBox.baseVal.width / svg.viewBox.baseVal.height;
  const width = Math.floor(Math.min(availableWidth, availableHeight * ratio));
  svg.style.width = `${width}px`;
  svg.style.height = `${Math.floor(width / ratio)}px`;
}

function generate() {
  const seed = seedInput.value ? Number(seedInput.value) : randomSeed();
  seedInput.value = seed;
  maze = generateMaze({
    shape: selectedValue("shape"),
    size: difficultySizes[selectedValue("difficulty")],
    goalMode: selectedValue("goalMode"),
    seed,
  });
  resetPlay();
  render();
  const validation = validateMaze(maze);
  mazeAnnouncer.textContent = `已生成${shapeNames[maze.shape]}迷宫，${selectedValue("difficulty") === "easy" ? "简单" : selectedValue("difficulty") === "medium" ? "中等" : "困难"}难度，${goalModeNames[maze.goalMode]}，正确路线 ${validation.solutionLength} 步。`;
}

function startPlay() {
  if (selectedGameMode() === "treasure" && maze.goalMode !== "through") {
    throughGoalInput.checked = true;
    generate();
  }
  resetPlay();
  playState.active = true;
  playState.startedAt = Date.now();
  playState.path = [maze.entrance];
  timerId = window.setInterval(tickPlay, 100);
  render();
  preview.focus({ preventScroll: true });
}

function tickPlay() {
  if (playState.gameMode === "timeAttack" && playState.active && remainingTime(playState) <= 0) {
    playState.active = false;
    playState.failedAt = Date.now();
    stopTimer();
    render();
    return;
  }
  updatePlayUI();
}

function stopPlay() {
  if (!playState.active) {
    return;
  }
  playState.active = false;
  playState.abortedAt = Date.now();
  stopTimer();
  render();
}

function movePlayer(direction) {
  if (!playState.active) {
    return;
  }

  const current = playState.path.at(-1);
  const result = attemptMove(maze, current, direction);
  if (!result.moved) {
    playState.collisions += 1;
    if (playState.gameMode === "timeAttack") {
      playState.penaltyMs += COLLISION_PENALTY_MS;
    }
    tickPlay();
    return;
  }

  playState.moves += 1;
  playState.path.push(result.cell);
  if (playState.gameMode === "treasure" && !playState.treasureCollected && result.cell === maze.center) {
    playState.treasureCollected = true;
  }
  const canFinish = playState.gameMode !== "treasure" || playState.treasureCollected;
  if (result.cell === maze.target && canFinish) {
    playState.active = false;
    playState.completedAt = Date.now();
    stopTimer();
    render();
    celebrate();
    return;
  }
  render();
}

function fireworksOrigin() {
  const svg = preview.querySelector("svg");
  if (!svg) {
    return { x: window.innerWidth / 2, y: window.innerHeight * 0.4 };
  }
  const rect = svg.getBoundingClientRect();
  const viewBoxWidth = svg.viewBox.baseVal.width;
  const scale = rect.width / viewBoxWidth;
  // 由 viewBox 宽度反推 mazeToSvg 的格子尺寸与内边距，避免硬编码
  const cellSize = viewBoxWidth / (maze.size + 3.2);
  const padding = cellSize * 1.6;
  return {
    x: rect.left + (padding + (maze.target.col + 0.5) * cellSize) * scale,
    y: rect.top + (padding + (maze.target.row + 0.5) * cellSize) * scale,
  };
}

function launchFireworks(x, y, count = 40) {
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement("span");
    particle.className = "firework-particle";
    particle.textContent = FIREWORK_EMOJIS[Math.floor(Math.random() * FIREWORK_EMOJIS.length)];
    particle.style.left = `${x}px`;
    particle.style.top = `${y}px`;
    particle.style.fontSize = `${16 + Math.random() * 18}px`;
    fireworksLayer.append(particle);

    const angle = Math.random() * Math.PI * 2;
    const speed = 80 + Math.random() * 160;
    const horizontal = Math.cos(angle) * speed;
    const vertical = Math.sin(angle) * speed;
    // 三段关键帧：先向外上方加速，再回落下落，形成抛物线
    const animation = particle.animate(
      [
        { transform: "translate(-50%, -50%) scale(0.4)", opacity: 1, offset: 0 },
        {
          transform: `translate(calc(-50% + ${horizontal * 0.65}px), calc(-50% + ${vertical * 0.65 - 110}px)) scale(1.15)`,
          opacity: 1,
          offset: 0.4,
        },
        { transform: `translate(calc(-50% + ${horizontal}px), calc(-50% + ${vertical}px)) scale(0.9)`, opacity: 0, offset: 1 },
      ],
      { duration: 1400 + Math.random() * 800, easing: "cubic-bezier(0.15, 0.55, 0.4, 1)", fill: "forwards" },
    );
    animation.finished.then(() => particle.remove()).catch(() => particle.remove());
  }
}

function celebrate() {
  celebrationTitle.textContent = playStatus.textContent;
  celebrationBanner.hidden = false;
  celebrationBanner.classList.remove("show");
  void celebrationBanner.offsetWidth; // 重新触发弹入动画
  celebrationBanner.classList.add("show");

  const origin = fireworksOrigin();
  // 6 波烟花持续约 5 秒，末波随粒子最长飞行时间一同收尾
  const waves = [
    { dx: 0, dy: 0, count: 42, delay: 0 },
    { dx: 40, dy: -30, count: 30, delay: 650 },
    { dx: -50, dy: 20, count: 30, delay: 1300 },
    { dx: 20, dy: -60, count: 26, delay: 1950 },
    { dx: -30, dy: -10, count: 26, delay: 2600 },
    { dx: 0, dy: -40, count: 30, delay: 3250 },
  ];
  waves.forEach((wave) => {
    window.setTimeout(
      () => launchFireworks(origin.x + wave.dx, origin.y + wave.dy, wave.count),
      wave.delay,
    );
  });
}

celebrationBanner.addEventListener("animationend", (event) => {
  if (event.animationName === "celebrate-pop") {
    celebrationBanner.hidden = true;
  }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  seedInput.value = randomSeed();
  generate();
});

form.addEventListener("change", (event) => {
  if (event.target === solutionInput) {
    render();
  } else if (["shape", "difficulty", "goalMode"].includes(event.target.name)) {
    generate();
  }
});

document.querySelector("#reuse-seed").addEventListener("click", generate);
playButton.addEventListener("click", startPlay);
stopButton.addEventListener("click", stopPlay);

gameModeInputs.forEach((input) => {
  input.addEventListener("change", () => {
    const treasureMode = selectedGameMode() === "treasure";
    centerGoalInput.disabled = treasureMode;
    if (treasureMode && selectedValue("goalMode") !== "through") {
      throughGoalInput.checked = true;
      generate();
      return;
    }
    resetPlay();
    render();
  });
});

directionButtons.forEach((button) => {
  button.addEventListener("click", () => movePlayer(button.dataset.direction));
});

preview.addEventListener("pointerdown", (event) => {
  if (!playState.active || event.pointerType === "mouse" || !event.isPrimary) {
    return;
  }
  swipeStart = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  preview.setPointerCapture?.(event.pointerId);
});

preview.addEventListener("pointerup", (event) => {
  if (!swipeStart || swipeStart.pointerId !== event.pointerId) {
    return;
  }
  const direction = directionFromSwipe(swipeStart, { x: event.clientX, y: event.clientY });
  swipeStart = undefined;
  preview.releasePointerCapture?.(event.pointerId);
  if (direction) {
    event.preventDefault();
    movePlayer(direction);
  }
});

preview.addEventListener("pointercancel", (event) => {
  preview.releasePointerCapture?.(event.pointerId);
  swipeStart = undefined;
});

window.addEventListener("keydown", (event) => {
  if (playState.active && event.key === "Escape") {
    event.preventDefault();
    stopPlay();
    return;
  }

  const directions = {
    ArrowUp: "N",
    ArrowRight: "E",
    ArrowDown: "S",
    ArrowLeft: "W",
    w: "N",
    d: "E",
    s: "S",
    a: "W",
  };
  const direction = directions[event.key] ?? directions[event.key.toLowerCase()];
  const isTyping = event.target instanceof HTMLElement
    && (event.target.matches("input, textarea, select") || event.target.isContentEditable);
  if (direction && playState.active && !isTyping && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    movePlayer(direction);
  }
});

downloadButton.addEventListener("click", () => {
  const svg = mazeToSvg(maze, { showSolution: solutionInput.checked });
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `maze-${maze.shape}-${maze.seed}-watermarked.svg`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
});

new ResizeObserver(() => fitMazeToStage()).observe(preview);
window.addEventListener("resize", () => fitMazeToStage());
window.visualViewport?.addEventListener("resize", () => fitMazeToStage());

generate();
