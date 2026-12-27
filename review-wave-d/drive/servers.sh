#!/bin/sh
# the three builds side by side, loopback only
SP=/tmp/claude-0/s/119878012434/scratchpad
for p in "8101 /home/user/app/app/src/main/assets" "8102 $SP/main/app/src/main/assets" "8103 $SP/waveb/app/src/main/assets"; do
  set -- $p
  if ! curl -s -o /dev/null http://127.0.0.1:$1/index.html; then nohup python3 /home/user/app/tools/preview-server.py $1 $2 > $SP/logs/server-$1.log 2>&1 & fi
done
sleep 1
for p in 8101 8102 8103; do curl -s -o /dev/null -w "$p %{http_code}\n" http://127.0.0.1:$p/index.html; done
