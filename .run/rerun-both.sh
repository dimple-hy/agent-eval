#!/usr/bin/env bash
set -uo pipefail
cd /Users/b30007144/workspace/octoagent-eval
TASKS=MAKE-L2-001,DESIGN-L3-001,AUTONOMY-L2-001,ROBUST-L3-001
REPEAT=3

echo "########## 1/3 新版全量回归 new-20261210 ##########"
tail -1 .run/regression/versions.tsv
TASKS=$TASKS REPEAT=$REPEAT ./version-regression.sh run new-20261210

echo "########## 2/3 切换到旧版 ##########"
./version-regression.sh switch old

echo "########## 3/3 旧版全量回归 old-20261210 ##########"
tail -1 .run/regression/versions.tsv
TASKS=$TASKS REPEAT=$REPEAT ./version-regression.sh run old-20261210

echo "########## 对比 old-20261210 vs new-20261210 ##########"
./version-regression.sh compare old-20261210 new-20261210
echo "########## 全流程结束 ##########"
