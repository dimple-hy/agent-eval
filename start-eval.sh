#!/usr/bin/env bash
# ============================================================
# OctoAgent 测评平台一键启动/停止
#
#   启动: ./start-eval.sh
#   停止: ./start-eval.sh stop
#   查看: ./start-eval.sh status
#
#   启动内容(端口被占用则自动跳过):
#     1. OctoAgent Runtime(被测侧)  :3000
#     2. 平台后端(Express)          :4310 (dev = --watch,改代码自动重载)
#     3. 平台前端(Vite)             :5173 (/api 代理到 4310)
#
#   可调环境变量:
#     RUNTIME_DIR   Runtime 所在目录(默认 ~/workspace/UXAI/packages/opencode)
#     BUN           可执行文件(默认 PATH 里的 bun,否则 ~/.bun/bin/bun)
# ============================================================
set -euo pipefail

EVAL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME_DIR="${RUNTIME_DIR:-$HOME/workspace/UXAI/packages/opencode}"
BUN="${BUN:-$(command -v bun 2>/dev/null || echo "$HOME/.bun/bin/bun")}"
RUN_DIR="$EVAL_DIR/.run"
mkdir -p "$RUN_DIR"

is_listening() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

start_one() {
  local name="$1" port="$2" workdir="$3"
  shift 3
  if is_listening "$port"; then
    echo "  [$name] :$port 已在运行,跳过"
    return 0
  fi
  echo "  [$name] 启动 :$port (日志 $RUN_DIR/$name.log)"
  ( cd "$workdir" && nohup "$@" >"$RUN_DIR/$name.log" 2>&1 & echo $! >"$RUN_DIR/$name.pid" )
}

stop_one() {
  local name="$1" port="$2"
  if [ -f "$RUN_DIR/$name.pid" ]; then
    local pid
    pid="$(cat "$RUN_DIR/$name.pid")"
    if kill -0 "$pid" 2>/dev/null; then
      echo "  [$name] 停止 PID $pid"
      kill "$pid" 2>/dev/null || true
    fi
    rm -f "$RUN_DIR/$name.pid"
  elif is_listening "$port"; then
    echo "  [$name] :$port 有进程但非本脚本启动,未动(可用 lsof -iTCP:$port 查看)"
  else
    echo "  [$name] 未在运行"
  fi
}

case "${1:-}" in
  stop)
    echo "== 停止平台 =="
    stop_one web 5173
    stop_one server 4310
    stop_one runtime 3000
    exit 0
    ;;
  status)
    echo "== 平台状态 =="
    for entry in "runtime:3000" "server:4310" "web:5173"; do
      name="${entry%%:*}"; port="${entry##*:}"
      if is_listening "$port"; then echo "  [$name] :$port 运行中"; else echo "  [$name] :$port 未运行"; fi
    done
    exit 0
    ;;
esac

if [ ! -d "$RUNTIME_DIR" ]; then
  echo "错误: Runtime 目录不存在: $RUNTIME_DIR"
  echo "可用 RUNTIME_DIR=/path/to/packages/opencode ./start-eval.sh 覆盖"
  exit 1
fi

echo "== 启动 OctoAgent 测评平台 (dev 模式) =="
start_one runtime 3000 "$RUNTIME_DIR" "$BUN" run src/index.ts serve --port 3000 --hostname 127.0.0.1
start_one server  4310 "$EVAL_DIR/apps/server" "$BUN" run dev
start_one web     5173 "$EVAL_DIR/apps/web" "$BUN" run dev

echo "== 等待服务就绪 =="
ok=0
for _ in $(seq 1 60); do
  h_web=$(curl -sf -o /dev/null -w "%{http_code}" http://localhost:5173/ 2>/dev/null || echo 000)
  h_api=$(curl -sf -o /dev/null -w "%{http_code}" http://localhost:4310/api/health 2>/dev/null || echo 000)
  h_rt=$(curl -sf -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/config 2>/dev/null || echo 000)
  if [ "$h_web" = "200" ] && [ "$h_api" = "200" ] && [ "$h_rt" = "200" ]; then ok=1; break; fi
  sleep 1
done

echo
if [ "$ok" = "1" ]; then
  echo "✔ 全部就绪:"
  echo "   前端    http://localhost:5173   (实验管理 → 新建实验 → 启动)"
  echo "   后端    http://localhost:4310"
  echo "   Runtime :3000"
  echo "   PID/日志 $RUN_DIR/*.pid | $RUN_DIR/*.log"
else
  echo "⚠ 未全部就绪,检查日志:"
  for f in "$RUN_DIR"/*.log; do [ -f "$f" ] && echo "   $f (尾部: $(tail -1 "$f"))"; done
  exit 1
fi
