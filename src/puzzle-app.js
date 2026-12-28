import {
  PIECE_PALETTE,
  buildPuzzle,
  getAllCountries,
  pieceContainsPoint,
  pieceViewBox,
} from "./puzzle.js?v=1";

const COUNTRIES = getAllCountries();

const form = document.querySelector("#puzzle-form");
const countInputs = [...document.querySelectorAll('input[name="pieceCount"]')];
const boardSvg = document.querySelector("#world-board");
const mapFrame = document.querySelector("#map-frame");
const mapGhost = document.querySelector("#map-ghost");
const mapPlaced = document.querySelector("#map-placed");
const mapHint = document.querySelector("#map-hint");
const pieceTray = document.querySelector("#piece-tray");
const progressText = document.querySelector("#puzzle-progress-text");
const progressFill = document.querySelector("#puzzle-progress-fill");
const trayCount = document.querySelector("#tray-count");
const statusText = document.querySelector("#puzzle-status");
const hintText = document.querySelector("#puzzle-hint");
const stageHint = document.querySelector("#puzzle-stage-hint");
const timeDisplay = document.querySelector("#puzzle-time");
const hintsDisplay = document.querySelector("#puzzle-hints");
const hintButton = document.querySelector("#hint-piece");
const resetButton = document.querySelector("#reset-puzzle");
const completeOverlay = document.querySelector("#puzzle-complete");
const completeCopy = document.querySelector("#puzzle-complete-copy");
const playAgainButton = document.querySelector("#play-again");
const closeCompleteButton = document.querySelector("#close-complete");
const announcer = document.querySelector("#puzzle-announcer");
const confettiLayer = document.querySelector("#puzzle-confetti");

const MIN_SNAP_TOLERANCE = 34;
const MIN_SNAP_PX = 18;
const MAX_SNAP_TOLERANCE = 72;
const TOUCH_LIFT = 48;

let puzzle;
let placed = new Set();
let selectedId = null;
let startedAt = null;
let completedAt = null;
let timerId = null;
let hintTimerId = null;
let wrongTimerId = null;
let hints = 0;
let drag = null;
let autoScrollFrame = null;

function randomSeed() {
  return Math.floor(Math.random() * 0xffffffff);
}

function selectedPieceCount() {
  return Number(countInputs.find((input) => input.checked)?.value ?? 12);
}

function pieceById(id) {
  return puzzle?.pieces.find((piece) => piece.id === id);
}

function formatTime(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function elapsedTime() {
  if (!startedAt) {
    return 0;
  }
  return (completedAt ?? Date.now()) - startedAt;
}

function stopTimer() {
  if (timerId) {
    window.clearInterval(timerId);
    timerId = undefined;
  }
}

function ensureTimerStarted() {
  if (startedAt || placed.size >= (puzzle?.pieceCount ?? Infinity)) {
    return;
  }
  startedAt = Date.now();
  timerId = window.setInterval(updateStats, 250);
}

function countryPathsMarkup(countries, attributes = "") {
  return countries
    .map((country) => `<path d="${country.paths.join("")}" fill-rule="evenodd" ${attributes} />`)
    .join("");
}

function pieceSvgMarkup(piece, { strokeWidth = 1.15 } = {}) {
  const view = pieceViewBox(piece);
  return `<svg viewBox="${view.x} ${view.y} ${view.width} ${view.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <g fill="${piece.color}" stroke="#fffaf0" stroke-width="${strokeWidth}" stroke-linejoin="round">
      ${piece.countries.map((country) => `<path d="${country.paths.join("")}" fill-rule="evenodd" vector-effect="non-scaling-stroke" />`).join("")}
    </g>
  </svg>`;
}

function renderGhostMap() {
  if (mapGhost.childElementCount > 0) {
    return;
  }
  mapGhost.innerHTML = COUNTRIES
    .map((country) => `<path d="${country.paths.join("")}" fill-rule="evenodd" />`)
    .join("");
}

function renderPlacedPieces(justPlacedId = null) {
  mapPlaced.innerHTML = puzzle.pieces
    .filter((piece) => placed.has(piece.id))
    .map((piece) => `<g class="map-piece${piece.id === justPlacedId ? " is-just-placed" : ""}" data-piece-id="${piece.id}">
      ${piece.countries.map((country) => `<path d="${country.paths.join("")}" fill="${piece.color}" fill-rule="evenodd" />`).join("")}
    </g>`)
    .join("");
}

function renderTargetHint(piece) {
  mapHint.innerHTML = piece
    ? piece.countries.map((country) => `<path d="${country.paths.join("")}" fill-rule="evenodd" />`).join("")
    : "";
}

function updateTrayStates() {
  for (const button of pieceTray.querySelectorAll(".puzzle-piece")) {
    const id = button.dataset.pieceId;
    const isPlaced = placed.has(id);
    const isSelected = selectedId === id;
    button.classList.toggle("is-placed", isPlaced);
    button.classList.toggle("is-selected", isSelected);
    button.disabled = isPlaced;
    button.setAttribute("aria-pressed", String(isSelected));
    button.setAttribute("aria-label", `地图拼图碎片 ${pieceById(id).order + 1}，包含 ${pieceById(id).countryCount} 个国家，${isPlaced ? "已归位" : "尚未归位"}`);
  }
  mapFrame.classList.toggle("is-selecting", Boolean(selectedId));
}

function updateStats() {
  if (!puzzle) {
    return;
  }
  const total = puzzle.pieceCount;
  const done = placed.size;
  const remaining = total - done;
  progressText.textContent = `${done} / ${total}`;
  trayCount.textContent = remaining === 0 ? "全部归位" : `${remaining} 块待拼`;
  progressFill.style.width = `${(done / total) * 100}%`;
  timeDisplay.textContent = formatTime(elapsedTime());
  hintsDisplay.textContent = String(hints);
  hintButton.disabled = remaining === 0;
  resetButton.disabled = done === 0 && !startedAt;
  updateTrayStates();
}

function setStatus(status, hint = hintText.textContent) {
  statusText.textContent = status;
  hintText.textContent = hint;
}

function clearTargetHint() {
  if (hintTimerId) {
    window.clearTimeout(hintTimerId);
    hintTimerId = undefined;
  }
  renderTargetHint(null);
  mapFrame.classList.remove("is-hinting");
}

function revealMapIfNeeded() {
  const rect = mapFrame.getBoundingClientRect();
  const margin = 12;
  if (rect.top >= margin && rect.bottom <= window.innerHeight - margin) {
    return;
  }
  const top = Math.max(0, window.scrollY + rect.top - 12);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
}

function selectPiece(id, { force = false, revealMap = false } = {}) {
  if (!id || placed.has(id)) {
    return;
  }
  selectedId = force ? id : selectedId === id ? null : id;
  ensureTimerStarted();
  updateStats();
  if (selectedId) {
    const piece = pieceById(selectedId);
    setStatus(
      `已选中 ${piece.order + 1} 号碎片`,
      "点击地图中的对应位置放置，或直接把它拖进去",
    );
    announcer.textContent = `已选中 ${piece.order + 1} 号碎片，请在地图中找到它的位置。`;
    if (revealMap) {
      revealMapIfNeeded();
    }
  } else {
    setStatus("准备开始", "拖动碎片到地图，或点选碎片后点击地图放置");
    announcer.textContent = "已取消选择碎片。";
  }
}

function pointToMap(clientX, clientY) {
  const rect = boardSvg.getBoundingClientRect();
  if (
    clientX < 0
    || clientX > window.innerWidth
    || clientY < 0
    || clientY > window.innerHeight
    || clientX < rect.left
    || clientX > rect.right
    || clientY < rect.top
    || clientY > rect.bottom
  ) {
    return null;
  }
  return {
    x: ((clientX - rect.left) / rect.width) * puzzle.viewBox.width,
    y: ((clientY - rect.top) / rect.height) * puzzle.viewBox.height,
  };
}

function snapTolerance() {
  const width = boardSvg.getBoundingClientRect().width;
  if (!width) {
    return MIN_SNAP_TOLERANCE;
  }
  return Math.min(
    MAX_SNAP_TOLERANCE,
    Math.max(MIN_SNAP_TOLERANCE, (MIN_SNAP_PX * puzzle.viewBox.width) / width),
  );
}

function wrongPlacementFeedback() {
  mapFrame.classList.remove("is-wrong");
  void mapFrame.offsetWidth;
  mapFrame.classList.add("is-wrong");
  if (wrongTimerId) {
    window.clearTimeout(wrongTimerId);
  }
  wrongTimerId = window.setTimeout(() => {
    mapFrame.classList.remove("is-wrong");
    wrongTimerId = undefined;
  }, 430);
  setStatus("位置还不太对", "看看轮廓和邻国的位置，再试一次");
  announcer.textContent = "位置还不太对，请再试一次。";
}

function attemptPlaceAt(pieceId, point) {
  const piece = pieceById(pieceId);
  if (!piece || placed.has(pieceId) || !point) {
    return false;
  }
  if (!pieceContainsPoint(piece, point.x, point.y, snapTolerance())) {
    return false;
  }
  ensureTimerStarted();
  placed.add(pieceId);
  if (selectedId === pieceId) {
    selectedId = null;
  }
  clearTargetHint();
  renderPlacedPieces(pieceId);
  updateStats();

  const remaining = puzzle.pieceCount - placed.size;
  if (remaining === 0) {
    completePuzzle();
  } else {
    setStatus(`碎片 ${piece.order + 1} 归位`, `还剩 ${remaining} 块，继续沿着国界找位置`);
    announcer.textContent = `${piece.order + 1} 号碎片已归位，还剩 ${remaining} 块。`;
  }
  return true;
}

function launchConfetti() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  confettiLayer.innerHTML = "";
  const colors = [...PIECE_PALETTE, "#fffaf0"];
  for (let index = 0; index < 54; index += 1) {
    const bit = document.createElement("span");
    bit.className = "puzzle-confetti-bit";
    bit.style.background = colors[index % colors.length];
    bit.style.left = `${50 + (Math.random() - 0.5) * 16}%`;
    bit.style.top = `${42 + (Math.random() - 0.5) * 12}%`;
    bit.style.width = `${6 + Math.random() * 7}px`;
    bit.style.height = `${10 + Math.random() * 10}px`;
    confettiLayer.append(bit);
    const angle = Math.random() * Math.PI * 2;
    const distance = 90 + Math.random() * 260;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - 40;
    const duration = 1100 + Math.random() * 900;
    bit.animate(
      [
        { transform: "translate(-50%, -50%) rotate(0deg) scale(.6)", opacity: 1 },
        {
          transform: `translate(calc(-50% + ${dx * 0.72}px), calc(-50% + ${dy * 0.72 - 70}px)) rotate(${180 + Math.random() * 240}deg) scale(1)`,
          opacity: 1,
          offset: 0.55,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 170}px)) rotate(${420 + Math.random() * 300}deg) scale(.9)`,
          opacity: 0,
        },
      ],
      { duration, easing: "cubic-bezier(.16,.66,.36,1)", fill: "forwards" },
    ).finished.then(() => bit.remove()).catch(() => bit.remove());
  }
}

function completePuzzle() {
  completedAt = Date.now();
  stopTimer();
  updateStats();
  completeCopy.textContent = `你用 ${formatTime(elapsedTime())} 完成了 ${puzzle.pieceCount} 块拼图，期间用了 ${hints} 次提示。主要国家全部保持完整。`;
  completeOverlay.hidden = false;
  completeOverlay.classList.remove("show");
  void completeOverlay.offsetWidth;
  completeOverlay.classList.add("show");
  launchConfetti();
  setStatus("拼图完成！", "世界地图已经完整复原");
  announcer.textContent = `世界地图拼图完成，用时 ${formatTime(elapsedTime())}，共 ${puzzle.pieceCount} 块。`;
  playAgainButton.focus({ preventScroll: true });
}

function renderTray() {
  pieceTray.innerHTML = puzzle.pieces
    .map((piece) => `<button type="button" class="puzzle-piece" data-piece-id="${piece.id}" data-center="${piece.center[0]},${piece.center[1]}" aria-pressed="false">
      <span class="piece-number">${String(piece.order + 1).padStart(2, "0")}</span>
      <span class="piece-shape">${pieceSvgMarkup(piece)}</span>
      <span class="piece-meta">${piece.countryCount} 国</span>
    </button>`)
    .join("");

  for (const button of pieceTray.querySelectorAll(".puzzle-piece")) {
    const piece = pieceById(button.dataset.pieceId);
    button.addEventListener("pointerdown", (event) => startPiecePointer(event, piece, button));
    button.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectPiece(piece.id);
      }
    });
  }
}

function resetView({ count = selectedPieceCount(), seed = randomSeed() } = {}) {
  stopTimer();
  clearTargetHint();
  if (wrongTimerId) {
    window.clearTimeout(wrongTimerId);
    wrongTimerId = undefined;
  }
  finishDrag();
  puzzle = buildPuzzle({ pieceCount: count, seed });
  placed = new Set();
  selectedId = null;
  startedAt = null;
  completedAt = null;
  hints = 0;
  completeOverlay.hidden = true;
  completeOverlay.classList.remove("show");
  mapFrame.classList.remove("is-wrong", "is-drop-target", "is-selecting", "is-hinting");
  stageHint.textContent = "拖动碎片到地图框内";
  renderGhostMap();
  renderPlacedPieces();
  renderTray();
  updateStats();
  setStatus("准备开始", "拖动碎片到地图，或点选碎片后点击地图放置");
  announcer.textContent = `已生成 ${puzzle.pieceCount} 块世界地图拼图，每个国家都保持完整。`;
}

function showHint() {
  if (!puzzle || placed.size >= puzzle.pieceCount) {
    return;
  }
  ensureTimerStarted();
  const piece = (selectedId ? pieceById(selectedId) : null)
    ?? puzzle.pieces.find((candidate) => !placed.has(candidate.id));
  if (!piece) {
    return;
  }
  hints += 1;
  clearTargetHint();
  renderTargetHint(piece);
  mapFrame.classList.add("is-hinting");
  updateStats();
  setStatus(`已标出 ${piece.order + 1} 号碎片的位置`, "虚线轮廓会停留几秒，抓住它拖进去");
  hintTimerId = window.setTimeout(() => {
    clearTargetHint();
  }, 2800);
  announcer.textContent = `已在地图上标出 ${piece.order + 1} 号碎片的位置。`;
}

function updateGhostPosition() {
  if (!drag?.ghost) {
    return;
  }
  drag.ghost.style.left = `${drag.x}px`;
  drag.ghost.style.top = `${drag.y - drag.lift}px`;
  const overBoard = Boolean(pointToMap(drag.x, drag.y - drag.lift));
  mapFrame.classList.toggle("is-drop-target", overBoard);
}

function createDragGhost(piece) {
  const ghost = document.createElement("div");
  ghost.className = "puzzle-drag-ghost";
  ghost.innerHTML = pieceSvgMarkup(piece, { strokeWidth: 1.2 });
  const [minX, minY, maxX, maxY] = piece.bbox;
  const width = Math.max(12, maxX - minX);
  const height = Math.max(12, maxY - minY);
  const boardRect = boardSvg.getBoundingClientRect();
  const pxPerUnit = boardRect.width > 0 ? boardRect.width / puzzle.viewBox.width : 1;
  let displayWidth = Math.max(12, width * pxPerUnit);
  let displayHeight = Math.max(12, height * pxPerUnit);
  const shrink = Math.min(1, 196 / displayWidth, 148 / displayHeight);
  displayWidth *= shrink;
  displayHeight *= shrink;
  const grow = Math.max(1, 48 / displayWidth, 40 / displayHeight);
  ghost.style.width = `${displayWidth * grow}px`;
  ghost.style.height = `${displayHeight * grow}px`;
  document.body.append(ghost);
  return ghost;
}

function finishDrag() {
  if (!drag) {
    return;
  }
  stopAutoScroll();
  drag.button.removeEventListener("pointermove", handleDragMove);
  drag.button.removeEventListener("pointerup", handleDragEnd);
  drag.button.removeEventListener("pointercancel", handleDragCancel);
  drag.button.removeEventListener("lostpointercapture", handleDragCancel);
  drag.button.classList.remove("is-dragging-source");
  drag.ghost?.remove();
  document.body.classList.remove("is-dragging-piece");
  mapFrame.classList.remove("is-drop-target");
  drag = null;
}

function stopAutoScroll() {
  if (autoScrollFrame) {
    window.cancelAnimationFrame(autoScrollFrame);
    autoScrollFrame = null;
  }
}

function startAutoScroll() {
  if (autoScrollFrame) {
    return;
  }
  const edge = 72;
  const step = () => {
    if (!drag?.active) {
      autoScrollFrame = null;
      return;
    }
    if (!pointToMap(drag.x, drag.y - drag.lift)) {
      let delta = 0;
      if (drag.y < edge) {
        delta = -Math.ceil((edge - drag.y) / 2) - 4;
      } else if (drag.y > window.innerHeight - edge) {
        delta = Math.ceil((drag.y - (window.innerHeight - edge)) / 2) + 4;
      }
      if (delta !== 0) {
        const before = window.scrollY;
        window.scrollBy({
          top: Math.min(40, Math.max(-40, delta)),
          behavior: "instant",
        });
        if (window.scrollY !== before) {
          updateGhostPosition();
        }
      }
    }
    autoScrollFrame = window.requestAnimationFrame(step);
  };
  autoScrollFrame = window.requestAnimationFrame(step);
}

function handleDragMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) {
    return;
  }
  drag.x = event.clientX;
  drag.y = event.clientY;
  if (!drag.active) {
    const distance = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
    if (distance < 6) {
      return;
    }
    drag.active = true;
    ensureTimerStarted();
    selectedId = drag.pieceId;
    updateStats();
    drag.lift = drag.pointerType === "touch" ? TOUCH_LIFT : 0;
    drag.ghost = createDragGhost(pieceById(drag.pieceId));
    drag.button.classList.add("is-dragging-source");
    document.body.classList.add("is-dragging-piece");
    startAutoScroll();
    setStatus(`正在移动 ${pieceById(drag.pieceId).order + 1} 号碎片`, "把它放到地图框内对应的位置");
  }
  event.preventDefault();
  updateGhostPosition();
}

function handleDragEnd(event) {
  if (!drag || event.pointerId !== drag.pointerId) {
    return;
  }
  const { pieceId, active, x, y, lift } = drag;
  const button = drag.button;
  finishDrag();
  if (!active) {
    selectPiece(pieceId, { revealMap: true });
    return;
  }
  button.releasePointerCapture?.(event.pointerId);
  const point = pointToMap(x, y - (active ? lift : 0));
  if (!point) {
    setStatus("还没放进地图边框", "把碎片拖进地图框内再松手");
    announcer.textContent = "碎片还没有放进地图边框。";
    return;
  }
  if (!attemptPlaceAt(pieceId, point)) {
    wrongPlacementFeedback();
  }
}

function handleDragCancel(event) {
  if (!drag || event.pointerId !== drag.pointerId) {
    return;
  }
  finishDrag();
}

function startPiecePointer(event, piece, button) {
  if (placed.has(piece.id) || !event.isPrimary || event.button !== 0) {
    return;
  }
  button.focus({ preventScroll: true });
  button.setPointerCapture?.(event.pointerId);
  drag = {
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    pieceId: piece.id,
    button,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    lift: 0,
    active: false,
    ghost: null,
  };
  button.addEventListener("pointermove", handleDragMove);
  button.addEventListener("pointerup", handleDragEnd);
  button.addEventListener("pointercancel", handleDragCancel);
  button.addEventListener("lostpointercapture", handleDragCancel);
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  resetView({ count: selectedPieceCount(), seed: randomSeed() });
});

countInputs.forEach((input) => {
  input.addEventListener("change", () => {
    if (input.checked) {
      resetView({ count: selectedPieceCount(), seed: randomSeed() });
    }
  });
});

mapFrame.addEventListener("click", (event) => {
  if (!selectedId || event.target.closest("#puzzle-complete")) {
    return;
  }
  const pieceId = selectedId;
  const point = pointToMap(event.clientX, event.clientY);
  if (!point) {
    return;
  }
  if (!attemptPlaceAt(pieceId, point)) {
    wrongPlacementFeedback();
  }
});

hintButton.addEventListener("click", showHint);
resetButton.addEventListener("click", () => resetView({ count: selectedPieceCount(), seed: puzzle.seed }));
playAgainButton.addEventListener("click", () => resetView({ count: selectedPieceCount(), seed: randomSeed() }));
closeCompleteButton.addEventListener("click", () => {
  completeOverlay.hidden = true;
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && selectedId) {
    selectPiece(selectedId);
  }
});

resetView({ count: selectedPieceCount(), seed: randomSeed() });
