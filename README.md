# 纸上漫游：形状迷宫与世界地图拼图

一个零依赖、纯浏览器运行的离线小游戏合集。首页可以选择进入形状迷宫或世界地图拼图，所有生成、渲染和交互都在浏览器本地完成，没有后端、数据库或网络请求。

## 页面

- `/`（`index.html`）：游戏首页，选择进入迷宫或拼图。
- `/maze.html`：形状迷宫。支持三角形、倒三角、正方形、圆形、五角星、爱心、菱形和长方形八种轮廓，内部用规则方格生成拥有唯一解的迷宫。
- `/puzzle.html`：世界地图拼图。以离线内嵌的矢量世界地图为底图，沿国界自由切分，主要国家保持完整；把碎片拖回地图边框即可拼出完整世界地图。

## 运行

```bash
npm start
```

然后访问 <http://localhost:8000>。

也可以使用任意静态文件服务器，例如：

```bash
python3 -m http.server 8000
```

## 测试

```bash
npm test
npm run check:versions
```

## 当前功能

### 形状迷宫

- 三角形、倒三角、正方形、圆形、五角星、爱心、菱形、长方形八种迷宫轮廓
- 简单、中等、困难三级密度，中心终点与贯穿出口两种目标模式
- 正确路线显示、图纸水印、SVG 元数据记录随机种子与复现信息
- 经典、取宝、计时、迷雾四种闯关模式
- 方向键、WASD、屏幕方向按钮与手机滑动操作
- 手机与平板优先展示迷宫，闯关时进入全屏触控布局，方向键与滑动手势都适配触屏
- 计时、步数、撞墙次数和行走轨迹记录

### 世界地图拼图

- 世界地图底图使用 Natural Earth 1:110m 公共领域国家边界数据，经 Miller 投影与抽稀后离线内嵌
- 8、12、16 块三档难度，每次可以重新自由切分
- 切分以国家为最小单位，所有国家都不会被切开，主要国家自然保持完整
- 支持鼠标/触屏拖拽到地图边框，也支持点选碎片后点击地图放置
- 位置接近正确轮廓时自动吸附归位，错误位置会抖动提示
- 提示、重置、计时与完成庆祝；完成后可隐藏弹层查看完整地图
- 响应式布局覆盖桌面、平板与手机：手机竖屏下地图卡片吸顶、碎片托盘紧贴地图下方并收紧为四列，16 块碎片也能和地图同屏点到；点选碎片后自动定位地图，拖到屏幕边缘会自动滚动，触屏拖拽时碎片抬到手指上方不被遮挡

## 目录结构

- `index.html`：新版首页
- `maze.html`：形状迷宫页面
- `puzzle.html`：世界地图拼图页面
- `styles.css`：共享样式与三个页面的响应式布局
- `src/maze.js`、`src/game.js`、`src/app.js`：迷宫核心、玩法逻辑和浏览器入口
- `src/world-data.js`：离线内嵌的世界地图国家边界与邻接数据
- `src/puzzle.js`：与 DOM 无关的拼图切分、校验与几何辅助逻辑
- `src/puzzle-app.js`：拼图页面的渲染、拖拽、放置、计时与庆祝交互
- `assets/`：首页使用的迷宫和世界地图矢量预览图
- `test/`：`node:test` 测试，不依赖浏览器或构建工具

## 部署

默认优先本机构建镜像并直传服务器，不经过镜像仓库：

```bash
DEPLOY_SERVER=<user>@<host> DEPLOY_REMOTE_DIR=<remote-dir> ./deploy.sh
```

脚本会从当前 `git HEAD` 构建 `linux/amd64` 镜像，用 `docker save | ssh | docker load` 传到服务器，把旧 `puzzle:latest` 备份成 `puzzle:backup-<时间戳>`，再执行 `docker compose up -d --force-recreate`，最后验证首页和静态资源返回 200。

常用参数和环境变量：

```bash
./deploy.sh --allow-dirty       # 带上未提交改动，默认只用 HEAD
./deploy.sh --no-verify         # 跳过部署后的 HTTP 验证
DEPLOY_SERVER=<user>@<host> DEPLOY_REMOTE_DIR=<remote-dir> ./deploy.sh
DEPLOY_TAG=20261213 ./deploy.sh
```

`DEPLOY_SERVER` 和 `DEPLOY_REMOTE_DIR` 需要由部署者通过环境变量提供，仓库内不保存真实主机和目录。镜像仓库通过 `DEPLOY_REGISTRY_IMAGE` 指定，只作为直传失败时的备选；也可用 `--registry` 强制走仓库，但服务器需先登录该私有仓库。

回滚：在服务器上把旧备份 tag 重新指向 `puzzle:latest`，再 `docker compose up -d --force-recreate`：

```bash
ssh <user>@<host> 'docker images | grep puzzle'
ssh <user>@<host> 'docker tag puzzle:backup-<时间戳> puzzle:latest && cd <remote-dir> && docker compose up -d --force-recreate'
```

所有生成都在浏览器本地完成，不上传数据，也不需要后端或数据库。
