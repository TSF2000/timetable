#!/usr/bin/env sh
# 薄壳：只定位自身目录，把服务器目录交给稳定层。
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec node "$DIR/../../scripts/deploy/update.mjs" --server-dir "$DIR" "$@"
