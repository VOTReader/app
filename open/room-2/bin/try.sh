#!/bin/bash
# try.sh CMD...  : brings the second working copy to the lane's HEAD, builds dist there once per commit, runs CMD in it
S=/tmp/claude-0/s/624242455109/scratchpad; export PATH=/opt/node24/bin:$PATH
H=$(git -C /home/user/app rev-parse lane/room-2)
cd $S/wt-try || exit 1
if [ "$(cat .git-built 2>/dev/null)" != "$H" ]; then
  git checkout -q --force --detach $H && git clean -qfd -e node_modules -e .git-built -- app tools >/dev/null 2>&1
  npm run -s build > $S/tmp/try-build.log 2>&1 || { tail -20 $S/tmp/try-build.log; exit 1; }
  echo $H > .git-built
fi
"$@"
