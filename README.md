# Rubik's Cube solver — make.fun entry

A self-contained two-phase (Kociemba) Rubik's Cube solver in a single file
(`main.ts`, no dependencies, no network). It reads every cube in the input
directory and writes one whitespace-separated move list per cube.

## Algorithm

- **Representation:** cubie model (corner/edge permutation + orientation),
  parsed from the 54-facelet string (Kociemba order U,R,F,D,L,B).
- **Phase 1 (IDA\*):** search into the subgroup G1 (oriented edges/corners,
  middle-slice edges in place), guided by pruning tables built at runtime
  by BFS (flip+slice, twist+slice).
- **Phase 2 (IDA\*):** solve inside G1, guided by pruning tables
  (UR-to-DF+slice+parity, URF-to-DLF+slice+parity).
- **Shortening the solution:** instead of taking the first phase-1
  solution, the solver tries up to 500 phase-1 solutions per depth, under
  6 deterministic phase-1 move orderings (fixed-seed shuffles) and all
  3 choices of U/D axis (whole-cube rotations), keeping the shortest
  verified total. The best length found so far caps later searches.
- **Determinism:** fixed node budgets only — no clock, no randomness, no
  environment-dependent behaviour. Every solution is verified by replaying
  it on the parsed cube before it is returned.

## Practice results (10 cubes, local)

Move counts: i001 16, i002 20, i003 20, i004 21, i005 19, i006 20, i007 20,
i008 19, i009 20, i010 20 — mean 19.5, all 10 verified solved. Total local
runtime ≈ 10 s for the set (limit is 60 s).

## Run locally

```sh
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node bot/main.ts
```

This writes `out/<id>/solution.txt` for each cube id. Requires Node 22+
(uses native TypeScript type stripping; erasable syntax only).

## License

MIT — see `LICENSE`.
