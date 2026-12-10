#!/usr/bin/env bash
# ============================================================
# OctoAgent 版本回归工具(顺序式: 今天旧版 / 明天新版, 跑相同实验)
#
#   ./version-regression.sh switch <old|new>   切换 :3000 Runtime 到指定版本
#   ./version-regression.sh run <标签>         用同一套任务/Agent 跑回归实验并记录
#   ./version-regression.sh compare <标签A> <标签B>  对比两次回归结果
#   ./version-regression.sh status             查看当前 :3000 是哪个版本
#
#   环境变量:
#     TASKS        任务 ID 列表,逗号分隔 (默认 MAKE-L2-001,DESIGN-L3-001)
#     AGENT_ID     Agent 配置 ID (默认 OctoAgent·deepseek-v4-flash)
#     REPEAT       重复次数 (默认 3, LLM 随机性取均值)
#     PASS_SCORE   及格线 (默认 70)
#
#   结果保存: .run/regression/<标签>.json + versions.tsv(版本溯源)
# ============================================================
set -euo pipefail

EVAL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$EVAL_DIR/.run"
REG_DIR="$RUN_DIR/regression"
mkdir -p "$REG_DIR"

NEW_DIR="$HOME/workspace/UXAI/packages/opencode"
OLD_DIR="$HOME/workspace/UXAI-ver-e436414a8/packages/opencode"
BUN="${BUN:-$(command -v bun 2>/dev/null || echo "$HOME/.bun/bin/bun")}"
API="http://localhost:4310"

# 默认回归套件(和之前验证过的任务一致; 可覆盖)
TASKS="${TASKS:-MAKE-L2-001,DESIGN-L3-001}"
AGENT_ID="${AGENT_ID:-31176ccc-5fc0-4af1-9411-c67f842e0e4a}"
REPEAT="${REPEAT:-3}"
PASS_SCORE="${PASS_SCORE:-70}"
# 任务 YAML 里 evidence_coverage_required 都是 false; 默认跟随任务口径,
# 否则覆盖率不足 100% 时即使高分也会被判不通过。
COVERAGE_REQUIRED="${COVERAGE_REQUIRED:-false}"

is_listening() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
py() { python3 -c "$1" "${@:2}"; }

commit_of() { git -C "$1" rev-parse --short HEAD 2>/dev/null || echo "unknown"; }

stop_runtime() {
  # 1) 先按 pid 文件杀(若进程还在)
  if [ -f "$RUN_DIR/runtime.pid" ]; then
    local pid; pid="$(cat "$RUN_DIR/runtime.pid")"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      echo "  [runtime] 停止 PID $pid"
      kill "$pid" 2>/dev/null || true
    fi
    rm -f "$RUN_DIR/runtime.pid"
  fi
  # 2) 兜底: 按端口杀所有监听 3000 的进程(防止 pid 文件陈旧)
  local pids
  pids="$(lsof -nP -iTCP:3000 -sTCP:LISTEN -t 2>/dev/null || true)"
  if [ -n "$pids" ]; then
    for pid in $pids; do
      echo "  [runtime] 停止 :3000 监听 PID $pid"
      kill "$pid" 2>/dev/null || true
    done
  fi
  # 3) 等端口真正释放
  for _ in $(seq 1 30); do
    is_listening 3000 || { echo "  ✔ :3000 已释放"; return 0; }
    sleep 0.5
  done
  echo "  ⚠ :3000 在 15s 内未释放,仍尝试启动(可能失败)"
}

start_runtime() {
  local dir="$1" label="$2"
  if is_listening 3000; then
    echo "  ✗ :3000 仍被占用,拒绝启动"; return 1
  fi
  echo "  [runtime] 启动 $label ($(commit_of "$dir")) 于 :3000"
  ( cd "$dir" && nohup "$BUN" run src/index.ts serve --port 3000 --hostname 127.0.0.1 \
      >"$RUN_DIR/runtime.log" 2>&1 & echo $! >"$RUN_DIR/runtime.pid" )
  local pid; pid="$(cat "$RUN_DIR/runtime.pid")"
  local ok=0
  for _ in $(seq 1 90); do
    if kill -0 "$pid" 2>/dev/null && curl -sf -o /dev/null http://127.0.0.1:3000/config 2>/dev/null; then ok=1; break; fi
    # 进程已退出就不必再等
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if [ "$ok" = "1" ]; then
    # pid 文件可能记录的是包装进程, 覆写为真实监听 PID
    local real_pid; real_pid="$(lsof -nP -iTCP:3000 -sTCP:LISTEN -t 2>/dev/null | head -1 || true)"
    [ -n "$real_pid" ] && echo "$real_pid" >"$RUN_DIR/runtime.pid"
    echo "  ✔ Runtime 就绪 :3000 (PID ${real_pid:-$pid})"
    return 0
  fi
  echo "  ✗ Runtime 启动失败,日志尾部:"; tail -12 "$RUN_DIR/runtime.log" 2>/dev/null || true
  return 1
}

record_version() {
  local label="$1" dir="$2"
  local commit ts
  commit="$(commit_of "$dir")"; ts="$(date +%Y-%m-%dT%H:%M:%S)"
  echo -e "$ts\t$label\t$commit\t$dir" >>"$REG_DIR/versions.tsv"
}

cmd_status() {
  if ! is_listening 3000; then echo "Runtime :3000 未运行"; return 0; fi
  echo "Runtime :3000 运行中"
  echo "--- 版本溯源 versions.tsv ---"
  [ -f "$REG_DIR/versions.tsv" ] && cat "$REG_DIR/versions.tsv" || echo "(尚无记录)"
}

cmd_switch() {
  local target="${1:-}"
  case "$target" in
    old) local dir="$OLD_DIR" ;;
    new) local dir="$NEW_DIR" ;;
    "") echo "用法: $0 switch <old|new>"; return 1 ;;
    *)  if [ -d "$1/packages/opencode" ]; then dir="$1/packages/opencode"; else echo "未知版本: $1 (可选 old|new 或绝对路径)"; return 1; fi ;;
  esac
  if [ ! -d "$dir" ]; then echo "错误: Runtime 目录不存在 $dir"; return 1; fi
  local label="$(basename "$(dirname "$dir")")"
  echo "== 切换 Runtime -> $target ($dir) =="
  stop_runtime
  start_runtime "$dir" "$label"
  record_version "$target" "$dir"
  echo "  已记录版本 -> $REG_DIR/versions.tsv"
}

cmd_run() {
  local label="${1:-}"
  if [ -z "$label" ]; then echo "用法: $0 run <版本标签>"; return 1; fi
  if ! is_listening 3000; then echo "Runtime :3000 未运行,先 ./version-regression.sh switch <old|new>"; return 1; fi
  if ! curl -sf -o /dev/null "$API/api/health"; then echo "平台后端 :4310 未运行,先 ./start-eval.sh"; return 1; fi

  local commit ts exp_name
  commit="$(commit_of "$NEW_DIR")"; ts="$(date +%Y%m%d-%H%M%S)"
  exp_name="回归·${label}·${ts}"
  echo "== 创建实验: $exp_name =="
  echo "   任务: $TASKS | 重复: $REPEAT | 及格: $PASS_SCORE"

  local body
  body="$(py "import json,sys; print(json.dumps({
    'name': sys.argv[1],
    'type': 'single',
    'taskVersionIds': sys.argv[2].split(','),
    'repeatCount': int(sys.argv[3]),
    'scoringProfileId': 'default-v1',
    'passScore': float(sys.argv[4]),
    'evidenceCoverageRequired': sys.argv[6].lower() == 'true',
    'variants': [{'label': 'default', 'agentConfigId': sys.argv[5], 'variables': {}}],
  }))" "$exp_name" "$TASKS" "$REPEAT" "$PASS_SCORE" "$AGENT_ID" "$COVERAGE_REQUIRED")"

  local created exp_id
  created="$(curl -sf -X POST "$API/api/experiments" -H 'content-type: application/json' -d "$body")" \
    || { echo "创建实验失败:"; echo "$body"; return 1; }
  exp_id="$(echo "$created" | py "import json,sys; print(json.load(sys.stdin)['experiment']['id'])")"
  echo "   ✔ 实验 ID: $exp_id"

  echo "== 启动实验 =="
  curl -sf -X POST "$API/api/experiments/$exp_id/start" >/dev/null \
    || { echo "启动失败"; return 1; }

  echo "== 轮询中(预计数分钟,可另开终端: curl $API/api/experiments/$exp_id) =="
  local st=""
  for _ in $(seq 1 720); do
    st="$(curl -sf "$API/api/experiments/$exp_id" | py "import json,sys; print(json.load(sys.stdin)['experiment']['status'])")"
    case "$st" in
      completed|stopped) break ;;
      running|pending) ;;
      *) echo "  状态异常: $st"; break ;;
    esac
    sleep 5
  done
  if [ "$st" != "completed" ]; then
    echo "  轮询超时或未完成(状态=$st),仍保存当前结果"; 
  fi

  echo "== 保存结果 =="
  local detail out
  detail="$(curl -sf "$API/api/experiments/$exp_id")"
  out="$REG_DIR/$label.json"
  py "import json,sys
d=json.loads(sys.argv[1]); e=d['experiment']; s=d['summary']
open(sys.argv[2],'w').write(json.dumps({
  'label': sys.argv[3], 'experimentId': e['id'], 'status': e['status'],
  'name': e['name'], 'tasks': sys.argv[4].split(','), 'repeat': int(sys.argv[5]),
  'agentConfigId': sys.argv[6], 'passScore': sys.argv[7],
  'coverageRequired': sys.argv[8].lower() == 'true',
  'summary': s,
  'trials': [{'id': t['id'], 'status': t['status'], 'score': (t.get('score') or {}).get('score'),
              'pass': (t.get('score') or {}).get('pass'), 'taskVersionId': t.get('taskVersionId')} for t in d['trials']],
}, ensure_ascii=False, indent=2))" "$detail" "$out" "$label" "$TASKS" "$REPEAT" "$AGENT_ID" "$PASS_SCORE" "$COVERAGE_REQUIRED"
  echo "   ✔ 结果 -> $out"
  py "import json,sys
d=json.load(open(sys.argv[1])); s=d['summary'] or {}
print('  完成:', s.get('completed'), '/', s.get('total'), '| 通过:', s.get('passCount'),
      '| 均分:', round(s.get('scoreAvg') or 0, 2), '| 状态:', d['status'])"
}

cmd_compare() {
  local a="${1:-}" b="${2:-}"
  if [ -z "$a" ] || [ -z "$b" ]; then echo "用法: $0 compare <标签A> <标签B>"; return 1; fi
  local fa="$REG_DIR/$a.json" fb="$REG_DIR/$b.json"
  [ -f "$fa" ] || { echo "缺少 $fa"; return 1; }
  [ -f "$fb" ] || { echo "缺少 $fb"; return 1; }
  echo "== 回归对比: $a vs $b =="
  py "import json,sys
da=json.load(open(sys.argv[1])); db=json.load(open(sys.argv[2]))
sa=da['summary'] or {}; sb=db['summary'] or {}
la=da.get('label', sys.argv[1]); lb=db.get('label', sys.argv[2])
def row(k,fmt='{}'):
    va=sa.get(k); vb=sb.get(k)
    diff=('' if va is None or vb is None else '  Δ{}{:.2f}'.format('+' if vb-va>=0 else '', vb-va) if isinstance(va,(int,float)) else '')
    print('{:<22} {:<10} {:<10} {}'.format(k, fmt.format(va if va is not None else '-'), fmt.format(vb if vb is not None else '-'), diff))
print('{:<22} {:<10} {:<10}'.format('指标', la, lb))
row('total'); row('completed'); row('passCount'); row('passRate','{:.0%}')
row('scoreAvg','{:.2f}'); row('coverageAvg','{:.2f}')
print('--- 分任务均分 ---')
for t in sorted({x['taskVersionId'] for x in da['trials']} | {x['taskVersionId'] for x in db['trials']}):
    ga=[x['score'] for x in da['trials'] if x['taskVersionId']==t and x['score'] is not None]
    gb=[x['score'] for x in db['trials'] if x['taskVersionId']==t and x['score'] is not None]
    ma=sum(ga)/len(ga) if ga else None; mb=sum(gb)/len(gb) if gb else None
    diff=('' if ma is None or mb is None else '  Δ{}{:.2f}'.format('+' if mb-ma>=0 else '', mb-ma))
    print('{:<22} {:<10} {:<10} {}'.format(t, f'{ma:.2f}' if ma is not None else '-', f'{mb:.2f}' if mb is not None else '-', diff))
" "$fa" "$fb"
}

case "${1:-}" in
  switch)  cmd_switch "${2:-}" ;;
  run)     cmd_run "${2:-}" ;;
  compare) cmd_compare "${2:-}" "${3:-}" ;;
  status)  cmd_status ;;
  *) echo "用法: $0 {switch <old|new> | run <标签> | compare <标签A> <标签B> | status}"; exit 1 ;;
esac
