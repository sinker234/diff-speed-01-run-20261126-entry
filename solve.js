// diff-speed: a faster drop-in for makefun-diff 1.0.0.
//
// Own implementation, written from the rule stated in RULES.txt and in the
// makefun-diff header (lines cut after every "\n"; common prefix then common
// suffix; Myers greedy search keeping, on each diagonal, the path furthest
// into the old text, deletion preferred on a tie, no edge pruning, snakes
// followed to the end; patch header `makefun-diff/1 old=N new=M hunks=H
// deleted=D inserted=I`, `@ os ol ns nl` hunks, `=`/`-`/`+` lines, 3 kept
// lines of context, runs <= 6 kept lines apart sharing a hunk, `%` after a
// line with no trailing newline, identical texts = the header alone).
// The reference vendor code was read as the spec; the search below is not
// its algorithm: lines are hashed to integers once, the search runs on
// Int32Array V-rows with the full history kept for traceback, and the
// traceback recovers each edit point from the V-rows (never by walking
// equal lines backwards, which mis-reads runs of repeated lines).
//
// Speed notes: hashing makes every line comparison one integer compare;
// the forward search stores one Int32Array per depth d (V[d][k] = old
// lines consumed on diagonal k after d edits and its snake); traceback
// re-derives each edit from V[d-1] with the same deletion-preferred rule
// the forward search used, so the script is byte-identical to the
// reference's. Fast paths cover an empty middle (identical texts) and a
// one-sided middle (all insertions / all deletions), which Myers alone
// would take quadratic time on. Lines are kept as split("\n") parts and
// hashed as parts (no per-line "\n" string is ever built); the one line
// that may lack its newline, the last line of a bare text, is hashed in a
// second map so it never collides with a newline-terminated namesake.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;
const CONTEXT = 3;

/** The edit script of trimmed slices A into B as forward runs [kind, count]. */
function myersRuns(A, B) {
  const N = A.length;
  const M = B.length;
  if (N === 0) return M === 0 ? [] : [[INSERT, M]];
  if (M === 0) return [[DELETE, N]];

  // Forward search: Vs[d] is an Int32Array of length 2d+1, Vs[d][k+d] = old
  // lines consumed on diagonal k after d edits and the snake that follows.
  // -1 means no path reaches that diagonal.
  const Vs = [];
  let V = new Int32Array(1);
  let x = 0;
  let y = 0;
  while (x < N && y < M && A[x] === B[y]) { x++; y++; }
  V[0] = x;
  Vs.push(V);
  if (x === N && y === M) return [];

  let D = -1;
  search: for (let d = 1; d <= N + M; d++) {
    const Vd = new Int32Array(2 * d + 1);
    const Vp = Vs[d - 1];
    // k = -d: insertion only, from diagonal k+1, x unchanged.
    let xe = -1;
    {
      const ca = Vp[0];
      if (ca >= 0 && ca + d <= M) xe = ca;
      if (xe >= 0) {
        let ye = xe + d;
        while (xe < N && ye < M && A[xe] === B[ye]) { xe++; ye++; }
        Vd[0] = xe;
        if (xe === N && ye === M) { D = d; break search; }
      } else Vd[0] = -1;
    }
    // Middle diagonals: both candidates live in Vp at running indices.
    let icr = 0; // Vp index of diagonal k-1
    let ica = 2; // Vp index of diagonal k+1
    for (let k = -d + 2; k <= d - 2; k += 2) {
      const cr = Vp[icr];
      const ca = Vp[ica];
      icr += 2;
      ica += 2;
      const delValid = cr >= 0 && cr < N;
      const insValid = ca >= 0 && ca - k <= M;
      if (!delValid && !insValid) { Vd[k + d] = -1; continue; }
      // Deletion when its point reaches at least as far as the insertion's.
      const delX = delValid ? cr + 1 : -1;
      const insX = insValid ? ca : -1;
      xe = delX >= insX ? delX : insX;
      let ye = xe - k;
      while (xe < N && ye < M && A[xe] === B[ye]) { xe++; ye++; }
      Vd[k + d] = xe;
      if (xe === N && ye === M) { D = d; break search; }
    }
    // k = d: deletion only, from diagonal k-1, one old line further.
    xe = -1;
    {
      const cr = Vp[2 * d - 2];
      if (cr >= 0 && cr < N) xe = cr + 1;
      if (xe >= 0) {
        let ye = xe - d;
        while (xe < N && ye < M && A[xe] === B[ye]) { xe++; ye++; }
        Vd[2 * d] = xe;
        if (xe === N && ye === M) { D = d; break search; }
      } else Vd[2 * d] = -1;
    }
    Vs.push(Vd);
  }
  if (D < 0) throw new Error('diff-speed: the search ended without reaching both ends');

  // Traceback: recover each edit from Vs[d-1] with the forward rule, so the
  // snake after edit d is exactly x - xE kept lines and the edit is one
  // line of the winning kind. Runs are collected in reverse, then flipped.
  const revKind = [];
  const revCount = [];
  const pushRev = (kind, count) => {
    if (count <= 0) return;
    const L = revKind.length;
    if (L > 0 && revKind[L - 1] === kind) revCount[L - 1] += count;
    else { revKind.push(kind); revCount.push(count); }
  };
  x = N;
  y = M;
  for (let d = D; d >= 1; d--) {
    const k = x - y;
    const Vp = Vs[d - 1];
    let delX = -1;
    let insX = -1;
    if (k > -d) {
      const cr = Vp[k + d - 2];
      if (cr >= 0 && cr < N) delX = cr + 1;
    }
    if (k < d) {
      const ca = Vp[k + d];
      if (ca >= 0 && ca - k <= M) insX = ca;
    }
    let xE;
    let kind;
    if (delX >= insX) { xE = delX; kind = DELETE; } else { xE = insX; kind = INSERT; }
    if (xE < 0) throw new Error('diff-speed: traceback found no predecessor');
    pushRev(KEEP, x - xE);
    pushRev(kind, 1);
    if (kind === DELETE) { x = xE - 1; y = xE - k; }
    else { x = xE; y = xE - k - 1; }
  }
  pushRev(KEEP, x); // the d=0 snake, from (0,0) to Vs[0][0]
  const runs = [];
  for (let i = revKind.length - 1; i >= 0; i--) runs.push([revKind[i], revCount[i]]);
  return runs;
}

/** A line as the patch writes it: its op, the part, a newline, and "%" on a line of its own when it had none. */
function written(op, part, hasNL) {
  return hasNL ? op + part + '\n' : op + part + '\n%\n';
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  // Split on "\n" only; a last part of "" means the text ends in a newline
  // and is no line, a non-empty last part is the bare final line. Line j
  // of a text has its newline exactly when j < parts.length - 1.
  const aParts = input.old.split('\n');
  const bParts = input.new.split('\n');
  const aLast = aParts.length - 1;
  const bLast = bParts.length - 1;
  const n = aParts[aLast] === '' ? aLast : aParts.length;
  const m = bParts[bLast] === '' ? bLast : bParts.length;

  // Hash every distinct line to an integer id (one pair of Maps per case:
  // each case is answered alone, nothing is carried from one case to the
  // next). Bare final lines hash in their own map, so a bare "end" never
  // collides with a newline-terminated "end".
  const map = new Map();
  const bareMap = new Map();
  let nextId = 0;
  let nextBareId = 1000000000;
  const aIds = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const s = aParts[i];
    if (i === aLast) {
      let id = bareMap.get(s);
      if (id === undefined) { id = nextBareId++; bareMap.set(s, id); }
      aIds[i] = id;
    } else {
      let id = map.get(s);
      if (id === undefined) { id = nextId++; map.set(s, id); }
      aIds[i] = id;
    }
  }
  const bIds = new Int32Array(m);
  for (let i = 0; i < m; i++) {
    const s = bParts[i];
    if (i === bLast) {
      let id = bareMap.get(s);
      if (id === undefined) { id = nextBareId++; bareMap.set(s, id); }
      bIds[i] = id;
    } else {
      let id = map.get(s);
      if (id === undefined) { id = nextId++; map.set(s, id); }
      bIds[i] = id;
    }
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;

  const mid = myersRuns(
    aIds.subarray(prefix, n - suffix),
    bIds.subarray(prefix, m - suffix),
  );
  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  for (let i = 0; i < mid.length; i++) runs.push(mid[i]);
  if (suffix > 0) runs.push([KEEP, suffix]);
  // Merge neighbours of one kind (only the prefix/suffix seam can need it).
  for (let i = 1; i < runs.length; i++) {
    if (runs[i][0] === runs[i - 1][0]) {
      runs[i - 1][1] += runs[i][1];
      runs.splice(i, 1);
      i--;
    }
  }

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < runs.length; i++) {
    const kind = runs[i][0];
    const count = runs[i][1];
    if (kind === KEEP) { o += count; p += count; continue; }
    let c = changes.length > 0 ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) { c.dels += count; o += count; deleted += count; }
    else { c.ins += count; p += count; inserted += count; }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    const h = hunks.length > 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (let hi = 0; hi < hunks.length; hi++) {
    const h = hunks[hi];
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (let ci = 0; ci < h.length; ci++) {
      const c = h[ci];
      for (; at < c.o; at++) out.push(written('=', aParts[at], at < aLast));
      for (let j = 0; j < c.dels; j++) out.push(written('-', aParts[c.o + j], c.o + j < aLast));
      for (let j = 0; j < c.ins; j++) out.push(written('+', bParts[c.p + j], c.p + j < bLast));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aParts[at], at < aLast));
  }
  return out.join('');
}
