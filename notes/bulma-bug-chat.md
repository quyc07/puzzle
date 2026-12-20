# 形状迷宫项目 · 会话记录

> 记录一次针对 `puzzle` 仓库的分析 → 小步迭代 → 撤回的完整过程。
> 结论：仓库最终未改动，停留在 HEAD `983cece Add new shape outlines and improve mobile maze controls`。

## 一、项目分析

### 定位

零依赖、纯前端的形状迷宫生成器 + 在线闯关游戏。8 种轮廓（三角形、倒三角、正方形、圆形、五角星、爱心、菱形、长方形）
× 3 档难度（15/23/31）× 2 种终点模式（中心 / 贯穿）× 4 种玩法（经典、取宝逃生、计时挑战、迷雾探索）。
原生 ES Module，无打包器、无后端、无 npm 依赖。

### 分层

| 文件 | 职责 | 依赖 DOM |
| --- | --- | --- |
| `src/maze.js` | 形状判定、PRNG、DFS 挖路、入口/出口选择、BFS 求解、校验、SVG 输出 | 否 |
| `src/game.js` | 计时上限、剩余时间、迷雾可见集合、滑动手势方向 | 否 |
| `src/app.js` | 读控件、持有 `maze`/`playState`、渲染、输入、庆祝效果 | 是 |
| `index.html` / `styles.css` | 结构 + 全部样式 | — |
| `test/` | `node --test`，直接 import `src/*.js` | 否 |

纯逻辑与 DOM 分离是本项目最大的优点：核心算法可在 Node 里直接测试。

### 核心算法要点

- **形状**：格子映射到 `[-1,1]` 归一化坐标后判定；五角星用 10 顶点多边形 + 射线法，爱心用隐式方程
  `(x²+y²-1)³ - x²y³ ≤ 0`，菱形用 `|x|+|y|`，三角形按行进度算半宽。
- **随机**：`mulberry32`，`Number(seed) >>> 0` 归一化；同种子同参数产出逐字节相同的 SVG。
- **生成**：迭代式递归回溯（DFS 挖墙），结果是连通且无环的完美迷宫，因此路径唯一。
- **入口/出口**：`through` 枚举首末行取最远一对；`center` 取距中心最远的边界格，
  并用射线检查确保开口朝向**真正的图形外部**，而不是星形/爱心的凹槽。这块最容易出 bug，实现和测试都到位。
- **SVG**：墙体用 `Set` 去重后拆成 `<line>`（避免重复描边叠色），输出含 `<metadata>`、`data-maze-*` 属性、
  旋转水印、底部水印（种子/形状/尺寸/目标模式/算法版本 V1）三层复现保障。
  图层顺序保证玩家永远压在迷雾之上（有测试断言）。

### 玩法逻辑要点

- 计时不用累加计数，而是每次从 `startedAt` / `completedAt` / `failedAt` / `abortedAt` 用时间戳反算，
  天然抵抗 `setInterval` 抖动和后台标签页节流。
- 迷雾按「半径 1 方形邻域 ∪ 全部已走路径」计算，所以探索过的地方永久可见。
- `treasure` 模式强制搭配 `through` 目标模式（取宝需要中心 + 外部出口两个点）。
- 输入三通道：方向键/WASD、屏幕方向按钮、移动端 pointer 滑动（按主轴判定，<24px 忽略，忽略鼠标）。
- 闯关中会锁定 `form` 内全部 `input, button` 以及模式单选框。

### 测试与部署

- 20 项测试：8 形状 × 3 尺寸 × 2 目标模式 × 4 种子的合法性矩阵校验（连通性、完美迷宫、边界开口数、中心坐标）、
  星形凹槽开口回归、SVG 水印与 metadata 断言、计时/迷雾/滑动方向。
- 部署：`Dockerfile` + `docker-compose.yml`（nginx 托管静态文件）+ `deploy.sh`
  （从 `git HEAD` 导出干净目录 → 本地构建 `linux/amd64` → `docker save | gzip | ssh | docker load`
  → 备份旧 tag → `docker compose up -d --force-recreate` → HTTP 200 验证）。
  主机/目录/仓库凭证全部走环境变量。

## 二、分析中发现的问题

按重要性排序：

1. **`downloadButton.disabled = false` 是死代码，且与设置锁定语义冲突**。
   `render()` 里先显式启用下载按钮，紧接着 `updatePlayUI()` 又遍历 `settingControls`
   （`form.querySelectorAll("input, button")` 包含下载按钮）按 `isActive` 重新赋值。
   结果是闯关中下载按钮被禁用，`render()` 里那行启用从来没起作用。
2. **`app.js` 与 `maze.js` 重复了标签映射**：`shapeNames` / `goalModeNames` 各写两份，
   加新形状要改四处。
3. **`app.js` 的 `(maze.size + 3.2)` 是跨模块魔数**：`fireworksOrigin` 靠
   `viewBoxWidth / (size + 3.2)` 反推 `cellSize`，前提是 `maze.js` 里 `padding = cellSize * 1.6`。
   改 padding 会让烟花起点静默偏移。
4. **`validateMaze` 在每次 `render()` 都跑一遍**，只为取一个常量 `solutionLength`。
5. **`through` 模式起点是 `cells.values().next().value`**，隐式依赖 `Map` 插入顺序；
   改动 `createCells` 遍历顺序会让所有种子换图而测试不报错。
6. **`treasure` 模式下界面步数是 `maze.solution.length`（入口→出口）**，
   而实际要走「入口→中心→出口」，比显示值长。实测 seed 7（圆形 23）：显示 155 步，实际 295 步。
7. **偶数尺寸的 `center` 未被覆盖**：`generateMaze` 允许 7–61 任意整数，但难度只映射到 15/23/31，
   偶数尺寸时 `maze.center` 不等于 `(size-1)/2`，现有测试断言会失败。
8. **`app.js` 完全没有测试**（零依赖不引 jsdom 的取舍），模式切换、状态机、按钮禁用只能人工验证。
9. **`reduce` / `boundaryCells` 假设非空**：形状判定若产出退化网格会抛 `TypeError` 而非清晰报错。
10. **无障碍小瑕疵**：`prefers-reduced-motion` 只压了 CSS 动画，烟花用 Web Animations API + JS duration，
    减弱动效偏好下仍会放 6 波。

## 三、第一轮迭代（已实施，随后撤回）

针对第 1、6、3 条动手，顺带合并第 2 条的重复映射：

- `src/maze.js`
  - 导出 `SHAPE_LABELS` / `GOAL_MODE_LABELS`，`mazeToSvg` 内部改用它们。
  - SVG 根节点新增 `data-maze-cell-size` / `data-maze-padding`，把布局参数暴露给调用方。
  - `padding` 写入属性时取整到 3 位小数，避免 `38.400000000000006` 这类浮点噪声。
- `src/app.js`
  - 改为从 `maze.js` 导入标签映射（别名保持原变量名，diff 最小）。
  - `settingControls` 过滤掉下载按钮，明确「闯关中仍可导出」。
  - 步数统计改用 `treasureSolution.length`，同时去掉每次 `render()` 的 `validateMaze` 调用。
  - `fireworksOrigin` 改读 `svg.dataset.mazeCellSize` / `mazePadding`，并加兜底（取容器中心）。
- `test/maze.test.js`：新增用例，断言两个 data 属性与 viewBox 宽度的换算关系一致，
  并锁定 padding 属性不再带浮点噪声（浮点比对留 0.001 容差）。
- 缓存版本号：`app.js?v=34 → 35`，`maze.js?v=21 → 22`。

验证：`npm test` 从 20 项增至 21 项，全部通过；`node --check` 两个源文件语法通过。

## 四、撤回

按要求执行 `git restore index.html src/app.js src/maze.js test/maze.test.js`：
工作区回到 `HEAD`，`npm test` 恢复 20 项通过，三个问题（1、3、6）依旧存在。

## 五、后续可选项

- 只做第 6 条（`treasure` 步数文案），改动最小、纯 JS 可测。
- 只做第 1 条（下载按钮语义），需要先确认产品意图：闯关中允许导出，还是禁止。
- 第 3 条（魔数耦合）可与第 2 条（标签去重）一起做，属于纯重构，无行为变化。
