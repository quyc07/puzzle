# 形状迷宫生成器 MVP

一个零依赖、纯浏览器运行的迷宫生成器。整体轮廓支持三角形、倒三角、正方形、圆形、五角星、爱心、菱形和长方形，内部使用规则方格生成拥有唯一解的迷宫。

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
```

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

## 当前功能

- 三角形、倒三角、正方形、圆形、五角星、爱心、菱形、长方形八种迷宫轮廓
- 简单、中等、困难三级密度
- 随机种子与结果重现
- 可选中心终点模式：从外部入口走到图形中心
- 可选贯穿模式：从底部入口走到顶部出口
- 正确路线显示
- SVG 下载
- SVG 水印包含随机种子、形状、尺寸、终点模式和算法版本，便于复现
- 在线闯关：支持方向键、WASD 和触屏方向按钮
- 手机闯关：支持在迷宫画面上向上下左右滑动一步
- 闯关计时、步数、撞墙次数和行走轨迹
- 经典闯关模式：从入口直接到达中心终点或外部出口
- 取宝逃生模式：先取得中心宝物，解锁出口后再逃出迷宫
- 计时挑战模式：在动态倒计时结束前到达目标，撞墙扣除 2 秒
- 迷雾探索模式：只显示玩家附近区域，走过的区域会永久显露
- 闯关过程中可以重新开始或主动终止，并保留终止时的成绩和路线

所有生成都在浏览器本地完成，不上传数据，也不需要后端或数据库。
