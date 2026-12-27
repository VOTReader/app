# Open work of the review of wave-b (scripts only, never for main)

**Missing:** the last joined pass on the finished tip `eb4cc44` of `lane/review-wave-b` (browser sets, whole suite, walks), and a run of what the third look at `17fe555..eb4cc44` only suspects (it was stopped before it ran anything). No mend is half done.

The product code here is `eb4cc44`, unchanged. The scripts are in `review-wave-b-kit/`.

## Setting up again

- Four checkouts, each built with `npm run -s build` (the `dist/` in the commits is wave-b's, so build after every commit and every checkout; `node_modules` may be one symlink):
  `/home/user/app` = `605d957` (V=new, port 8101), `/home/user/app-main` = `dd061e0` (V=old, 8102), `/home/user/app-fix` = the tip (V=fix, 8105), `/home/user/app-walk` = the tip (V=walk, 8106).
- A server for each: `python3 tools/preview-server.py <port> <checkout>/app/src/main/assets`. 8103 (new, old) and 8104 (fix), one address that can change its build: `node kit/server.cjs <port> <new|old|fix|walk>`.
- The scripts expect the folders `kit`, `refute`, `refute2`, `refute3`, `fz`, `files`, `shots`, `logs` side by side; the path of that place stands in `kit.cjs` (SHOTS), the `*.sh` files and `fz/fz.sh`.
- The two libraries, from `kit/`: `node b3prep.cjs big` (makes `files/old-dora.votbak`, 42 entries with 42 photos), then `node b3prep.cjs small`, `small old`, `small fix`, `small walk` (the phone it is restored on, 5 entries). `files/pic0.png` to `pic2.png` are any three small pictures.

## Running

- `V=fix node <script> <arguments>`; the first line of each script says what it does. `E=webkit`, `T=light`, `W=360`, `S=1.8` choose engine, theme, width and text size. One or two browsers at a time.
- The last pass: `pass5.sh`, `n2.sh fix <log>`, `m15.sh fix <log>`, `ref1.sh fix <log>`; `GAP=180` and `GAP=260` with `node lk2.cjs replace 2 8`; `late.cjs undo 25`; `ub.cjs beside`, `ub.cjs done`; `h3.cjs own correct`, `own delete`, `new delete`; in `refute2`: `t8`, `t1b`, `t2 replace undo`, `t3`, `t4 add new reload`, `t4b new`, `t9`; in `refute`: `r6 replace 900`, `r9p replace`.
- `walk3.sh`, `walk4.sh`: the project's own walks. `fz/fz.sh <rounds> <seed>`: random restores, adds, cuts, writes and Undos on the real modules.
- After a run read the lines, not the exit code. A line of the script itself that failed ("FAILED ... navigation", "Edit not found") is the script: run it again. In WebKit leave 700 ms between a row's menu and its Edit.
