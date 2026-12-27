#!/bin/bash
# the earlier version's tests (those the lane changed) against the lane's code, in my own copy
export PATH=/opt/node24/bin:$PATH VOT_VITEST_WORKERS=1
cd /tmp/claude-0/s/624242455109/scratchpad/review/wt-old
nice -n 10 node node_modules/vitest/vitest.mjs run $(cat ../logs/oldtests.txt | tr '\n' ' ') --reporter=dot --reporter=json --outputFile.json=../logs/oldtests.json > ../logs/oldtests.log 2>&1
echo "rc=$?" >> ../logs/oldtests.log
