#!/usr/bin/env bash
set -euo pipefail

SERVER="${DEPLOY_SERVER:-}"
REMOTE_DIR="${DEPLOY_REMOTE_DIR:-}"
IMAGE="${DEPLOY_IMAGE:-puzzle}"
REGISTRY_IMAGE="${DEPLOY_REGISTRY_IMAGE:-}"
BUILD_DIR="${DEPLOY_BUILD_DIR:-/tmp/puzzle-build}"
SSH_OPTS="${DEPLOY_SSH_OPTS:--o ConnectTimeout=10 -o BatchMode=yes}"
MODE="${DEPLOY_MODE:-direct}"
ALLOW_DIRTY=0
SKIP_VERIFY=0

usage() {
  cat <<'EOF'
用法: ./deploy.sh [选项]

默认从当前提交构建 linux/amd64 镜像，经 SSH 直传到服务器并重建 puzzle 容器。

选项:
  --allow-dirty    允许包含未提交改动（默认只用 git HEAD）
  --no-verify      跳过部署后的 HTTP 验证
  --registry       跳过直传，强制走镜像仓库
  -h, --help       显示本帮助

环境变量:
  DEPLOY_SERVER           SSH 目标，格式 <user>@<host>，必填
  DEPLOY_REMOTE_DIR       服务器部署目录，必填
  DEPLOY_IMAGE            默认 puzzle
  DEPLOY_TAG              默认 日期时间-提交短哈希
  DEPLOY_REGISTRY_IMAGE   备选镜像仓库（仅直传失败时使用）
  DEPLOY_URL              默认 http://<服务器地址>/
EOF
}

for arg in "$@"; do
  case "$arg" in
    --allow-dirty) ALLOW_DIRTY=1 ;;
    --no-verify) SKIP_VERIFY=1 ;;
    --registry) MODE=registry ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数: $arg" >&2; usage; exit 1 ;;
  esac
done

cd "$(cd "$(dirname "$0")" && pwd)"

if [[ -z "$SERVER" || -z "$REMOTE_DIR" ]]; then
  echo "请通过环境变量提供 DEPLOY_SERVER=<user>@<host> 和 DEPLOY_REMOTE_DIR=<remote-dir>。" >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker 守护进程不可用，请先启动 Docker（本机使用 Colima）。" >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" && "$ALLOW_DIRTY" -ne 1 ]]; then
  echo "工作区有未提交改动。先提交，或用 --allow-dirty 明确带上这些改动。" >&2
  git status --short >&2
  exit 1
fi

TAG="${DEPLOY_TAG:-$(date +%Y%m%d-%H%M)-$(git rev-parse --short HEAD)}"
HOST="${SERVER#*@}"
URL="${DEPLOY_URL:-http://${HOST}/}"

echo "==> 准备构建目录 $BUILD_DIR"
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR"
if [[ "$ALLOW_DIRTY" -eq 1 ]]; then
  tar -cf - --exclude=.git . | tar -xf - -C "$BUILD_DIR"
else
  git archive HEAD | tar -xf - -C "$BUILD_DIR"
fi

echo "==> 构建 amd64 镜像 $IMAGE:deploy-amd64（标签 ${TAG}）"
if docker buildx version >/dev/null 2>&1; then
  docker buildx build --platform linux/amd64 --load -t "$IMAGE:deploy-amd64" "$BUILD_DIR"
else
  docker build --platform linux/amd64 -t "$IMAGE:deploy-amd64" "$BUILD_DIR"
fi

remote_switch() {
  ssh $SSH_OPTS "$SERVER" "bash -s -- '$TAG' '$REMOTE_DIR' '$IMAGE'" <<'REMOTE'
set -euo pipefail
TAG=$1
REMOTE_DIR=$2
IMAGE=$3

if docker image inspect "$IMAGE:latest" >/dev/null 2>&1; then
  backup="$IMAGE:backup-$(date +%Y%m%d%H%M%S)"
  docker tag "$IMAGE:latest" "$backup"
  echo "旧镜像已备份: $backup"
fi
docker tag "$IMAGE:deploy-amd64" "$IMAGE:$TAG"
docker tag "$IMAGE:deploy-amd64" "$IMAGE:latest"
cd "$REMOTE_DIR"
docker compose up -d --force-recreate
REMOTE
}

deploy_direct() {
  echo "==> 直传镜像到 $SERVER"
  docker save "$IMAGE:deploy-amd64" | gzip -1 | ssh $SSH_OPTS "$SERVER" 'gunzip | docker load'
  remote_switch
}

deploy_registry() {
  if [[ -z "$REGISTRY_IMAGE" ]]; then
    echo "未配置 DEPLOY_REGISTRY_IMAGE，无法走镜像仓库；请检查直传或补充该环境变量。" >&2
    return 1
  fi
  echo "==> 走镜像仓库 $REGISTRY_IMAGE:$TAG"
  docker tag "$IMAGE:deploy-amd64" "$REGISTRY_IMAGE:$TAG"
  docker tag "$IMAGE:deploy-amd64" "$REGISTRY_IMAGE:latest"
  docker push "$REGISTRY_IMAGE:$TAG"
  docker push "$REGISTRY_IMAGE:latest"
  ssh $SSH_OPTS "$SERVER" "docker pull '$REGISTRY_IMAGE:$TAG' && docker tag '$REGISTRY_IMAGE:$TAG' '$IMAGE:deploy-amd64'" || {
    echo "服务器拉取镜像失败；如为私有仓库，请先在服务器执行 docker login ${REGISTRY_IMAGE%%/*}。" >&2
    return 1
  }
  remote_switch
}

if [[ "$MODE" == "registry" ]]; then
  deploy_registry
elif ! deploy_direct; then
  echo "直传失败，改用镜像仓库作为备选。" >&2
  deploy_registry
fi

if [[ "$SKIP_VERIFY" -eq 1 ]]; then
  echo "==> 已部署 ${TAG}，跳过验证"
  exit 0
fi

sha() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    sha256sum "$1" | awk '{print $1}'
  fi
}

echo "==> 验证 $URL"
live_html=/tmp/puzzle-live.html
code=$(curl -sS -o "$live_html" -w '%{http_code}' "$URL")
echo "首页 HTTP $code"
[[ "$code" == "200" ]] || exit 1

for asset in styles.css src/app.js src/maze.js src/game.js src/puzzle-app.js src/puzzle.js src/world-data.js assets/world-preview.svg assets/maze-preview.svg; do
  asset_code=$(curl -sS -o /dev/null -w '%{http_code}' "${URL}${asset}")
  echo "$asset HTTP $asset_code"
  [[ "$asset_code" == "200" ]] || exit 1
done

local_hash=$(sha "$BUILD_DIR/index.html")
live_hash=$(sha "$live_html")
echo "本地 HTML $local_hash"
echo "线上 HTML $live_hash"
[[ "$local_hash" == "$live_hash" ]] || { echo "线上 HTML 与构建内容不一致。" >&2; exit 1; }

ssh $SSH_OPTS "$SERVER" "docker ps --filter name='$IMAGE' --format '{{.Names}} {{.Image}} {{.Status}} {{.Ports}}'"
echo "==> 部署完成：${URL}（${TAG}）"
