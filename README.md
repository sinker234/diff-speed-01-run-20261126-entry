# diff-speed-01-run-20261126-entry

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/sinker234/diff-speed-01-run-20261126-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/sinker234/diff-speed-01-run-20261126-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A fast drop-in replacement for make.fun's makefun-diff 1.0.0: it returns byte-identical patches on every case — same line splitting, same deletion-preferred Myers tie-break, same hunk and context rules — and runs roughly 2.5× faster than the baseline on the practice set (whole-program time, net of the null entry, trimmed mean over 9 runs on this machine; in-process `run()` is ~3–4× faster). Instead of the reference's per-path object allocations, it hashes lines to integers once, runs Myers on Int32Array V-rows with the full history kept for traceback, recovers each edit point from the V-rows (never by walking equal lines backwards, which mis-reads runs of repeated lines), and formats the patch from the recovered runs. Verified identical on all 4 practice cases, 12 further drawn instances, 3,000 small fuzz cases and 28 hand-built edge cases against the reference.

## Run it

```sh
MAKEFUN_INPUT_DIR=input MAKEFUN_OUTPUT_DIR=output node main.ts
```

Node 22.18 or later, standard library only. The program reads every case from `input/cases.json`, answers each with `run` from `solve.js`, and writes `output/answers.json`, byte for byte the same on every run.

---

<sub>Entered on [make.fun](https://make.fun/?ref=1c94brae&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
