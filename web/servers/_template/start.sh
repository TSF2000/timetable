#!/usr/bin/env sh
# Linux/macOS 启动脚本：先 init（可用 SKIP_INIT=1 跳过），再启动 API。
# 与同目录 start.ps1 / start.cmd 行为一致。
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
WEB_ROOT=$(CDPATH= cd -- "$DIR/../.." && pwd)
cd "$WEB_ROOT"

if ! command -v node >/dev/null 2>&1; then
  echo "[deploy] 未找到 node，请先安装 Node.js（>=20.19 或 >=22.12）" >&2
  exit 1
fi

if [ "${SKIP_INIT:-0}" != "1" ]; then
  node scripts/deploy/init.mjs --server-dir "$DIR"
fi

exec node scripts/deploy/run.mjs --server-dir "$DIR"
