import type { Scalar } from "./types.ts";

/**
 * Upper bound on highlighted lines produced from one info string or one attribute value.
 * Protects against inputs such as `{1-999999999}`.
 */
export const MAX_HIGHLIGHT_LINES = 10_000;

export const compareAsc = (a: number, b: number): number => a - b;

/**
 * Collects 1-based line numbers under a fixed budget.
 *
 * The budget is charged for every added range, including overlapping ones, so the total
 * work is bounded regardless of how the input is shaped.
 */
export class LineSet {
  readonly #lines = new Set<number>();
  #budget = MAX_HIGHLIGHT_LINES;

  /**
   * Adds `a..b` (inclusive, in either order). Both bounds must be safe integers.
   * Lines below 1 are dropped. Returns `false`, adding nothing, when the budget is exceeded.
   */
  addRange(a: number, b: number): boolean {
    const hi = a >= b ? a : b;
    if (hi < 1) return true;
    const lo = Math.max(1, a <= b ? a : b);
    const count = hi - lo + 1;
    if (count > this.#budget) return false;
    this.#budget -= count;
    for (let line = lo; line <= hi; line++) this.#lines.add(line);
    return true;
  }

  toSortedArray(): Array<number> {
    const result = Array.from(this.#lines);
    return result.length > 1 ? result.sort(compareAsc) : result;
  }
}

const SEGMENT = /^(\d+)(?:\s*-\s*(\d+))?$/;

/**
 * Parses a line specification such as `"1,3-5"` into ascending, unique, 1-based line numbers.
 *
 * Malformed segments, lines below 1 and segments that exceed {@link MAX_HIGHLIGHT_LINES}
 * are skipped. A number is accepted only if it is a safe integer >= 1.
 */
export function parseLineSpec(value: Scalar): Array<number> {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 1 ? [value] : [];
  }
  if (typeof value !== "string") return [];

  const lines = new LineSet();
  for (const segment of value.split(",")) {
    const match = SEGMENT.exec(segment.trim());
    if (match === null) continue;
    const [, from, to] = match;
    if (from === undefined) continue;
    const start = Number(from);
    const end = to === undefined ? start : Number(to);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) continue;
    lines.addRange(start, end);
  }
  return lines.toSortedArray();
}
