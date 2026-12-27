#!/bin/bash
# joins the parts into REPORT.md
cd /tmp/claude-0/s/624242455109/scratchpad/review
{ cat report-head.md; cat report-findings.md; echo; cat part1b.out.md; echo; cat part2.md; echo; cat part3.md; echo; cat part4.md; } > REPORT.md
wc REPORT.md
