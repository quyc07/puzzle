# AGENTS.md

给后续接手本仓库的 agent 或维护者使用。先读本文件，再按需看 `README.md`。

## 项目是什么

一个零依赖、纯浏览器运行的离线小游戏合集，包含形状迷宫和世界地图拼图。首页可以选择进入两个游戏；迷宫支持八种轮廓与四种玩法，拼图以离线矢量世界地图为底图，沿国界自由切分并拖拽复原。所有生成、渲染和交互都在浏览器本地完成，没有后端、数据库或网络请求。

## 目录结构

- `index.html`：新版首页，选择进入迷宫或拼图。
- `maze.html`：形状迷宫页面，包含形状、难度、目标和四种游戏模式的控件。
- `puzzle.html`：世界地图拼图页面，包含地图边框、切分设置和碎片托盘。
- `styles.css`：全部样式，含三个页面的响应式布局、闯关状态、拼图拖拽与庆祝动画。
- `src/maze.js`：迷宫核心。形状判定（含只保留最大连通块）、种子随机、DFS 挖路、入口/出口选择、BFS 解路径、校验和 SVG 输出。
- `src/game.js`：与 DOM 无关的玩法逻辑。计时上限、剩余时间、迷雾可见范围、滑动手势方向。
- `src/app.js`：浏览器入口。读取控件、维护 `maze` / `playState`、渲染 SVG、处理键盘/按钮/滑动输入和庆祝效果。
- `src/world-data.js`：离线内嵌的 Natural Earth 1:110m 世界地图国家边界、投影坐标与同洲邻接关系。
- `src/puzzle.js`：与 DOM 无关的拼图核心。按洲分配碎片数量，沿国家图递归切分，保证国家原子性，提供校验和几何辅助。
- `src/puzzle-app.js`：拼图浏览器入口。渲染底板与碎片、处理拖拽/点选放置、吸附提示、计时和完成效果。
- `assets/`：首页使用的迷宫和世界地图矢量预览图。
- `test/`：`node:test` 测试，直接导入 `src/*.js`，不依赖浏览器或构建工具。
- `scripts/check-versions.mjs`：校验各页面与入口脚本里的 `?v=N` 缓存版本号。
- `Dockerfile`、`docker-compose.yml`：用 nginx 托管静态文件，容器监听 80 端口。
- `deploy.sh`：本地构建 `linux/amd64` 镜像并直传服务器的部署脚本。
- `package.json`：只定义 `start`、`test`、`check:versions` 三个脚本，没有依赖。

## 核心概念

- 形状：`triangle`、`invertedTriangle`、`square`、`circle`、`star`、`heart`、`diamond`、`rectangle`，由 `isInsideShape` 决定网格中哪些格子属于迷宫。
- 尺寸：`generateMaze` 接受 7–61 的整数。界面难度映射为简单 15、中等 23、困难 31。
- 目标模式：`goalMode: "center"` 从外部入口走到图形中心；`"through"` 从底部入口走到顶部出口。
- 随机种子：`mulberry32` 生成可复现随机序列。相同形状、尺寸、种子和目标模式必须生成完全相同的迷宫。界面上没有种子输入、重现按钮和 SVG 下载入口，种子只由 `randomSeed()` 内部随机生成。
- 生成算法：从起点做深度优先遍历，打通相邻格子的墙，得到连通且无环的完美迷宫。
- 求解与校验：`findPath` / `solve` 用 BFS 求唯一路线；`validateMaze` 返回连通性、是否完美迷宫、边界开口数和路线长度。
- SVG：`mazeToSvg` 负责墙体、入口、目标、玩家轨迹、正确路线、宝物、迷雾和水印。水印与 `<metadata>` 中写入版本、种子、形状、尺寸和目标模式，用于复现。
- 游戏模式：`classic` 经典闯关、`treasure` 先取中心宝物再逃出、`timeAttack` 倒计时且撞墙扣 2 秒、`fog` 只显示附近和已探索区域。
- 世界地图拼图：`buildPuzzle({ pieceCount, seed })` 在 8、12、16 块三档下按洲递归切分；每个国家是图上的不可再分节点，所有切分只组合完整国家，因此主要国家不会变成碎片。
- 拼图交互：碎片可以拖进地图边框，位置靠近目标轮廓时吸附归位；也支持点选碎片后点击地图放置。`pieceContainsPoint` 负责落点判定，`validatePuzzle` 检查覆盖完整、同洲连通和主要国家完整。
- 地图数据来自 Natural Earth 1:110m 公共领域数据集，经 Miller 投影和抽稀后内嵌到 `src/world-data.js`，运行时不需要网络请求或外部图片。

## 本地运行与测试

无需 `npm install`，项目没有依赖。

```bash
npm start          # 等价于 python3 -m http.server 8000
npm test           # 等价于 node --test
npm run check:versions  # 校验 ?v=N 缓存版本号，漏递增会报错
```

启动后访问 `http://localhost:8000` 进入首页，`/maze.html` 是迷宫，`/puzzle.html` 是拼图。也可以直接用任意静态文件服务器托管仓库根目录。

## 改动注意

- 保持零依赖、无构建步骤、原生 ES Module 的形态，不要引入打包器或框架，除非任务明确要求。
- 修改形状边界、入口选择或挖路算法后，跑 `npm test`。测试覆盖八种形状、三种难度、两种目标模式和多个种子。
- 中心模式的入口必须真正通向图形外部，不能开进星形或爱心内部的凹槽；相关测试会检查这一点。
- 修改 SVG 输出时注意保持 `<metadata>`、`data-maze-*` 属性和水印文本，否则会丢失离线复现信息。
- `index.html`、`maze.html`、`puzzle.html` 用 `styles.css?v=N` 做缓存失效；入口脚本与 `src/puzzle.js` 的 import 也都带版本号。改动对应资源后同步递增，避免线上仍加载旧文件；改完跑 `npm run check:versions` 确认没有漏递增。
- 生成前会丢弃轮廓里的孤立格（只保留最大连通块），因为星形尖角会留下无法抵达的单格。不要恢复这些格子，否则迷宫会不连通。
- 界面文案是中文；新增控件时同时考虑桌面键盘、方向按钮和移动端滑动/触屏。
- 不要为了修一个形状而破坏其他形状；优先在 `isInsideShape` 和入口选择处做通用修正。
- 修改拼图切分规则后，跑 `npm test` 检查三档难度、多个种子下所有国家恰好出现一次、同洲连通且主要国家保持完整；不要为了提高随机性而允许切开单个国家。
- 更新 `src/world-data.js` 时同步更新 `src/puzzle.js` 的 import 版本号，并确认 `test/puzzle.test.js` 通过。

## 部署

默认流程是本地构建 `linux/amd64` 镜像，再通过 SSH 直传服务器，不经过镜像仓库：

```bash
DEPLOY_SERVER=<user>@<host> ./deploy.sh
```

脚本从当前 `git HEAD` 导出干净目录，构建 `puzzle:deploy-amd64`，用 `docker save | gzip | ssh | docker load` 传到服务器，备份旧 `puzzle:latest`，再执行 `docker compose up -d --force-recreate`，最后验证首页和静态资源返回 200。

常用环境变量（均需由使用者提供，仓库内不保存真实值）：

```bash
DEPLOY_SERVER=<user>@<host>          # 服务器 SSH 目标，必填
DEPLOY_REMOTE_DIR=<remote-dir>       # 服务器部署目录，必填
DEPLOY_REGISTRY_IMAGE=<registry>/<image>  # 直传失败时的备选镜像仓库
DEPLOY_TAG=<tag>                     # 默认日期时间-提交短哈希
DEPLOY_URL=<url>                     # 默认 http://<host>/
```

也可用 `--allow-dirty` 带上未提交改动，或用 `--no-verify` 跳过发布后验证。回滚方式是在服务器上把旧备份 tag 重新指向 `puzzle:latest`，再 `docker compose up -d --force-recreate`。

## 隐私与安全

**不得**在代码、文档、日志、测试输出、提交信息、issue、PR 或与 agent 的对话中输出以下内容：

- 云服务器 IP、域名解析记录、SSH 端口和登录账号。
- SSH 私钥、密钥路径、`authorized_keys` 内容、密码或登录命令中的真实主机。
- 镜像仓库凭证、访问令牌、cookie、环境变量里的真实密钥。
- 本机绝对路径、用户名和目录结构等可定位个人设备的信息。

部署命令和文档一律使用占位符，例如：

```bash
DEPLOY_SERVER=<user>@<host> ./deploy.sh
DEPLOY_REMOTE_DIR=<remote-dir> ./deploy.sh
```

提交前用 ripgrep 等工具自查当前工作区：

```bash
rg -n '([0-9]{1,3}\.){3}[0-9]{1,3}|/Users/|/home/[^/]+|ghcr\.io|token|password|secret|ssh '
```

如果发现已泄露的凭证，先删除当前文件中的内容，再让维护者轮换对应密钥；不要在未获授权时改写 Git 历史或强推。新增部署变量时，优先从环境变量读取，绝不写死真实值。
