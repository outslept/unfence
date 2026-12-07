import { CH_BACKTICK, CH_CR, CH_LF, CH_SPACE, CH_TAB, CH_TILDE } from "./chars.ts";
import { FenceInfoError } from "./errors.ts";
import { parseInfo } from "./info.ts";
import type { FenceBlock, FenceInfo, ParsedBlock, ParseOptions } from "./types.ts";

const MIN_FENCE_LENGTH = 3;
const MAX_FENCE_INDENT = 3;

interface Opener {
  /** `CH_BACKTICK` or `CH_TILDE`. */
  readonly char: number;
  readonly length: number;
  /** Number of leading spaces, 0-3. Removed from every content line. */
  readonly indent: number;
  readonly info: string;
}

function isSpaceOrTab(ch: number): boolean {
  return ch === CH_SPACE || ch === CH_TAB;
}

/** Index of the first line terminator at or after `from`, or `str.length`. */
function findLineEnd(str: string, from: number): number {
  const length = str.length;
  let i = from;
  while (i < length) {
    const ch = str.charCodeAt(i);
    if (ch === CH_LF || ch === CH_CR) return i;
    i++;
  }
  return length;
}

/** Index just past the terminator at `lineEnd`; `\r\n` counts as one terminator. */
function skipTerminator(str: string, lineEnd: number): number {
  if (lineEnd >= str.length) return lineEnd;
  if (str.charCodeAt(lineEnd) === CH_CR && str.charCodeAt(lineEnd + 1) === CH_LF) {
    return lineEnd + 2;
  }
  return lineEnd + 1;
}

/** Recognises an opening fence on the line `[start, end)`. */
function matchOpener(md: string, start: number, end: number): Opener | undefined {
  let i = start;
  while (i < end && md.charCodeAt(i) === CH_SPACE) i++;
  const indent = i - start;
  if (indent > MAX_FENCE_INDENT || i >= end) return undefined;

  const char = md.charCodeAt(i);
  if (char !== CH_BACKTICK && char !== CH_TILDE) return undefined;
  const fenceStart = i;
  while (i < end && md.charCodeAt(i) === char) i++;
  const length = i - fenceStart;
  if (length < MIN_FENCE_LENGTH) return undefined;

  let from = i;
  let to = end;
  while (from < to && isSpaceOrTab(md.charCodeAt(from))) from++;
  while (to > from && isSpaceOrTab(md.charCodeAt(to - 1))) to--;
  const info = md.slice(from, to);

  // A backtick fence cannot carry backticks in its info string: that line is inline code.
  if (char === CH_BACKTICK && info.includes("`")) return undefined;
  return { char, length, indent, info };
}

/** True if the line `[start, end)` closes a fence of `char` that was opened with `minLength`. */
function isClosingFence(
  md: string,
  start: number,
  end: number,
  char: number,
  minLength: number,
): boolean {
  let i = start;
  while (i < end && md.charCodeAt(i) === CH_SPACE) i++;
  if (i - start > MAX_FENCE_INDENT) return false;
  const fenceStart = i;
  while (i < end && md.charCodeAt(i) === char) i++;
  if (i - fenceStart < minLength) return false;
  while (i < end) {
    if (!isSpaceOrTab(md.charCodeAt(i))) return false;
    i++;
  }
  return true;
}

/** Removes up to `indent` columns of leading whitespace; a tab is expanded to the next tab stop of 4. */
function stripIndent(md: string, start: number, end: number, indent: number): string {
  let i = start;
  let column = 0;
  while (i < end && column < indent) {
    const ch = md.charCodeAt(i);
    if (ch === CH_SPACE) {
      column++;
      i++;
    } else if (ch === CH_TAB) {
      const next = column + 4 - (column % 4);
      if (next > indent) {
        // The tab straddles the boundary: keep the part that lies beyond it as spaces.
        return " ".repeat(next - indent) + md.slice(i + 1, end);
      }
      column = next;
      i++;
    } else {
      break;
    }
  }
  return md.slice(i, end);
}

/**
 * Extracts top-level fenced code blocks following CommonMark section 4.5.
 *
 * - Fences are 3+ backticks or tildes with at most 3 spaces of indentation.
 * - A closing fence uses the same character, is at least as long as the opening one, and is
 *   followed only by spaces or tabs. An unclosed block extends to the end of the document.
 * - Line terminators are `\n`, `\r\n` and `\r`. Inside `code` they are kept as they were.
 *
 * Fences nested in containers (block quotes, list items) or HTML blocks are not recognised,
 * and escapes and entities in the info string are not decoded.
 */
export function extractBlocks(md: string): Array<FenceBlock> {
  const blocks: Array<FenceBlock> = [];
  const total = md.length;
  let pos = 0;

  while (pos < total) {
    const lineEnd = findLineEnd(md, pos);
    const opener = matchOpener(md, pos, lineEnd);
    pos = skipTerminator(md, lineEnd);
    if (opener === undefined) continue;

    const { char, length: fenceLength, indent, info } = opener;
    const codeStart = pos;
    let contentEnd = codeStart; // end of the last content line, without its terminator
    let hasLines = false;
    let stripped = ""; // only used when `indent > 0`

    while (pos < total) {
      const end = findLineEnd(md, pos);
      if (isClosingFence(md, pos, end, char, fenceLength)) {
        pos = skipTerminator(md, end);
        break;
      }
      if (indent > 0) {
        // `md.slice(contentEnd, pos)` is the terminator of the previous line.
        stripped += (hasLines ? md.slice(contentEnd, pos) : "") + stripIndent(md, pos, end, indent);
      }
      hasLines = true;
      contentEnd = end;
      pos = skipTerminator(md, end);
    }

    blocks.push({ info, code: indent > 0 ? stripped : md.slice(codeStart, contentEnd) });
  }

  return blocks;
}

/**
 * Extracts every fenced block and parses its info string. A malformed info string yields
 * `{ ok: false }` for that block only; other errors are rethrown.
 */
export function parseBlocks(md: string, options?: ParseOptions): Array<ParsedBlock> {
  const out: Array<ParsedBlock> = [];
  for (const block of extractBlocks(md)) {
    let meta: FenceInfo;
    try {
      meta = parseInfo(block.info, options);
    } catch (error) {
      if (!(error instanceof FenceInfoError)) throw error;
      out.push({ ok: false, info: block.info, code: block.code, error });
      continue;
    }
    out.push({ ok: true, info: block.info, code: block.code, meta });
  }
  return out;
}
