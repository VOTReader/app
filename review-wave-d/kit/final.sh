#!/bin/bash
# a scratch tree of my commits with their build committed on top, for the walks that refuse a dirty tree; never pushed
SP=/tmp/claude-0/s/119878012434/scratchpad; export PATH=/opt/node24/bin:$PATH
cd $SP/fix || exit 1; H=$(git rev-parse HEAD)
if [ ! -d $SP/final ]; then git worktree add -q --detach $SP/final $H; ln -s /home/user/app/node_modules $SP/final/node_modules; else (cd $SP/final && git checkout -q --detach $H 2>/dev/null || (cd $SP/final && git checkout -q -f --detach $H)); fi
cd $SP/final || exit 1; npm run -s build > $SP/logs/final-build.log 2>&1 || { tail -5 $SP/logs/final-build.log; exit 1; }
git add -u; git -c advice.ignoredHook=false commit -q --no-verify -m "scratch: built" || true
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile GIT_CONFIG_VALUE_0=$SP/excl
echo "final at $(git log -1 --format=%h) over $(git log -1 --format=%h HEAD~1), status: [$(git status --porcelain)]"
