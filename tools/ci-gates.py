#!/usr/bin/env python3
"""ci-gates.py: every step of CI's "gates" job, run here before a push. `npm run gates`

The steps are read out of .github/workflows/ci.yml, so a step added there is run here too: a hand-kept list left smoke-lite
out, and main was red over an import cycle that takes a fifth of a second to find (2026-12-24).

    python tools/ci-gates.py            all of them, one line for each that fails or takes long
    python tools/ci-gates.py --list     their names and commands
    python tools/ci-gates.py --only css  those whose name has "css" in it

Commit first: some steps compare the tree with what is committed. Not run here: checkout, set-up and install, and the last
step (node --check on every file: too long for a Windows command line, and the build has parsed them all).
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CI = os.path.join(ROOT, '.github', 'workflows', 'ci.yml')
LEFT_OUT = re.compile(r'Checkout|Set up|Install dependencies|Syntax-check')
FEWEST = 18   # the job has 24 such steps today: far fewer means its shape changed and this file reads it wrong


def steps():
    """[(name, command)] of the gates job, in order."""
    with open(CI, encoding='utf-8') as f:
        text = f.read().replace('\r\n', '\n')
    start = text.index('name: gates (')
    end = re.search(r'\n  [\w-]+:\n', text[start:])
    job = text[start:start + end.start()] if end else text[start:]
    out = []
    for m in re.finditer(r'\n      - name: ([^\n]*)(.*?)(?=\n      - |\Z)', job, re.S):
        run = re.search(r'\n( +)run: (.*)\Z', m.group(2), re.S)
        if not run or LEFT_OUT.match(m.group(1)):
            continue
        cmd = run.group(2)
        if cmd.startswith('|'):
            deep = len(run.group(1)) + 2
            lines = []
            for line in cmd.split('\n')[1:]:
                if line.strip() and len(line) - len(line.lstrip()) < deep:
                    break
                lines.append(line[deep:])
            # What the runner needs and this checkout has: the packages, and main's last commit.
            cmd = '\n'.join(x for x in lines if not x.startswith(('pip install', 'git fetch')))
            cmd = cmd.replace('FETCH_HEAD', 'origin/main')
        else:
            cmd = cmd.split('\n')[0]
        out.append((m.group(1).strip(), cmd.strip()))
    if len(out) < FEWEST:
        sys.exit(f'ci-gates: only {len(out)} steps found in ci.yml; its gates job has another shape now')
    return out


def bash():
    """Git's bash on Windows (System32 has another one, WSL's), bash elsewhere."""
    if os.name != 'nt':
        return 'bash'
    git = shutil.which('git') or ''
    near = os.path.join(os.path.dirname(os.path.dirname(git)), 'bin', 'bash.exe')
    return near if os.path.exists(near) else r'C:\Program Files\Git\bin\bash.exe'


def main():
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--list', action='store_true')
    ap.add_argument('--only', default='', metavar='WORDS')
    a = ap.parse_args()
    todo = [s for s in steps() if a.only.lower() in s[0].lower()]
    if a.list:
        for name, cmd in todo:
            print(f'{name}\n    ' + cmd.replace('\n', '\n    '))
        return 0
    env = dict(os.environ, BASE_SHA='origin/main', PYTHONIOENCODING='utf-8', PYTHONUTF8='1')
    failed = 0
    for name, cmd in todo:
        began = time.time()
        p = subprocess.run([bash(), '-eo', 'pipefail', '-c', cmd], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        took = time.time() - began
        if p.returncode:
            failed += 1
            tail = p.stdout.decode('utf-8', 'replace').strip().split('\n')[-15:]
            print(f'FAILED {name}\n    ' + '\n    '.join(x[:300] for x in tail), flush=True)
        elif took > 30:
            print(f'ok     {name} ({took:.0f} s)', flush=True)
    print(f'ci-gates: {failed} of {len(todo)} steps failed' if failed else f'ci-gates: all {len(todo)} steps pass')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
