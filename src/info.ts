import {
  CH_0,
  CH_COMMA,
  CH_CR,
  CH_DASH,
  CH_DOT,
  CH_DQUOTE,
  CH_EQ,
  CH_LBRACE,
  CH_LF,
  CH_N,
  CH_R,
  CH_RBRACE,
  CH_SPACE,
  CH_SQUOTE,
  CH_T,
  CH_TAB,
  CH_9,
  CH_BACKSLASH,
} from "./chars.ts";
import { FenceInfoError } from "./errors.ts";
import { LineSet, MAX_HIGHLIGHT_LINES } from "./lines.ts";
import type { FenceInfo, ParseOptions, Scalar } from "./types.ts";

const CHAR_SPACE = 1;
const CHAR_BARE_STOP = 2;

/** ASCII classification table: whitespace, and characters that end a bare token. */
const CHAR_TABLE = new Uint8Array(128);
CHAR_TABLE[CH_SPACE] = CHAR_SPACE | CHAR_BARE_STOP;
CHAR_TABLE[CH_TAB] = CHAR_SPACE | CHAR_BARE_STOP;
CHAR_TABLE[CH_LF] = CHAR_SPACE | CHAR_BARE_STOP;
CHAR_TABLE[CH_CR] = CHAR_SPACE | CHAR_BARE_STOP;
CHAR_TABLE[CH_EQ] = CHAR_BARE_STOP;
CHAR_TABLE[CH_LBRACE] = CHAR_BARE_STOP;
CHAR_TABLE[CH_RBRACE] = CHAR_BARE_STOP;

interface Cursor {
  index: number;
  readonly str: string;
  readonly length: number;
}

/** Creates an attribute bag whose keys can never collide with `Object.prototype`. */
export function createAttrs(): Record<string, Scalar> {
  return Object.create(null) as Record<string, Scalar>;
}

function skipWs(cursor: Cursor): void {
  const { str, length } = cursor;
  let i = cursor.index;
  while (i < length) {
    const ch = str.charCodeAt(i);
    if (ch >= 128 || ((CHAR_TABLE[ch] ?? 0) & CHAR_SPACE) === 0) break;
    i++;
  }
  cursor.index = i;
}

/** Reads a quoted string starting at the opening quote. Supports `\n`, `\r`, `\t` and `\<char>`. */
function readQuoted(cursor: Cursor, quote: number): string {
  const { str, length } = cursor;
  const open = cursor.index;
  let i = open + 1;
  let chunkStart = i;
  let out = "";
  while (i < length) {
    const ch = str.charCodeAt(i);
    if (ch === quote) {
      cursor.index = i + 1;
      return out + str.slice(chunkStart, i);
    }
    if (ch !== CH_BACKSLASH) {
      i++;
      continue;
    }
    out += str.slice(chunkStart, i);
    i++;
    if (i >= length) {
      throw new FenceInfoError("UNTERMINATED_STRING", "unterminated escape sequence", open);
    }
    const escaped = str.charCodeAt(i++);
    switch (escaped) {
      case CH_N:
        out += "\n";
        break;
      case CH_R:
        out += "\r";
        break;
      case CH_T:
        out += "\t";
        break;
      default:
        out += String.fromCharCode(escaped);
        break;
    }
    chunkStart = i;
  }
  throw new FenceInfoError("UNTERMINATED_STRING", "unterminated string", open);
}

function readBare(cursor: Cursor): string {
  const { str, length } = cursor;
  const start = cursor.index;
  let i = start;
  while (i < length) {
    const ch = str.charCodeAt(i);
    if (ch < 128 && ((CHAR_TABLE[ch] ?? 0) & CHAR_BARE_STOP) !== 0) break;
    i++;
  }
  cursor.index = i;
  return str.slice(start, i);
}

function isNumericLiteral(raw: string): boolean {
  const length = raw.length;
  let i = raw.charCodeAt(0) === CH_DASH ? 1 : 0;
  if (i >= length) return false; // empty, or a lone "-"
  let ch = raw.charCodeAt(i);
  if (ch < CH_0 || ch > CH_9) return false;
  i++;
  let sawDot = false;
  for (; i < length; i++) {
    ch = raw.charCodeAt(i);
    if (ch >= CH_0 && ch <= CH_9) continue;
    if (ch === CH_DOT && !sawDot && i + 1 < length) {
      sawDot = true;
      continue;
    }
    return false;
  }
  return true;
}

/**
 * Converts a bare token to a scalar without losing information: only the exact words
 * `true` and `false`, and numbers that print back to the same text, are coerced.
 * `007`, `1.50` and `True` stay strings.
 */
function coerceBareScalar(raw: string): Scalar {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (isNumericLiteral(raw)) {
    const num = Number(raw);
    if (Number.isFinite(num) && String(num) === raw) return num;
  }
  return raw;
}

function readValue(cursor: Cursor): Scalar {
  skipWs(cursor);
  if (cursor.index < cursor.length) {
    const ch = cursor.str.charCodeAt(cursor.index);
    if (ch === CH_DQUOTE || ch === CH_SQUOTE) return readQuoted(cursor, ch);
  }
  return coerceBareScalar(readBare(cursor));
}

function readLineNumber(cursor: Cursor): number {
  const { str, length } = cursor;
  const start = cursor.index;
  let i = start;
  let value = 0;
  while (i < length) {
    const digit = str.charCodeAt(i) - CH_0;
    if (digit < 0 || digit > 9) break;
    value = value * 10 + digit;
    if (value > Number.MAX_SAFE_INTEGER) {
      throw new FenceInfoError("LIMIT_EXCEEDED", "line number is too large", start);
    }
    i++;
  }
  if (i === start) throw new FenceInfoError("EXPECTED_DIGIT", "expected a digit", start);
  cursor.index = i;
  return value;
}

const STATE_START = 0;
const STATE_AFTER_COMMA = 1;
const STATE_AFTER_VALUE = 2;

/** Parses `{1,3-5}` starting at the opening brace. Values must be separated by commas. */
function parseHighlightBlock(cursor: Cursor, lines: LineSet): void {
  const { str, length } = cursor;
  const open = cursor.index;
  cursor.index++;
  skipWs(cursor);
  let state = STATE_START;
  while (cursor.index < length) {
    const at = cursor.index;
    const ch = str.charCodeAt(at);
    if (ch === CH_RBRACE) {
      if (state === STATE_AFTER_COMMA) {
        throw new FenceInfoError("UNEXPECTED_TOKEN", "trailing comma in highlight block", at);
      }
      cursor.index++;
      return;
    }
    if (ch === CH_COMMA) {
      if (state !== STATE_AFTER_VALUE) {
        throw new FenceInfoError("UNEXPECTED_TOKEN", "unexpected ','", at);
      }
      cursor.index++;
      skipWs(cursor);
      state = STATE_AFTER_COMMA;
      continue;
    }
    if (state === STATE_AFTER_VALUE) {
      throw new FenceInfoError("UNEXPECTED_TOKEN", "expected ',' or '}'", at);
    }
    const first = readLineNumber(cursor);
    let last = first;
    skipWs(cursor);
    if (cursor.index < length && str.charCodeAt(cursor.index) === CH_DASH) {
      cursor.index++;
      skipWs(cursor);
      last = readLineNumber(cursor);
    }
    if (!lines.addRange(first, last)) {
      throw new FenceInfoError(
        "LIMIT_EXCEEDED",
        `too many highlighted lines (limit ${MAX_HIGHLIGHT_LINES})`,
        at,
      );
    }
    skipWs(cursor);
    state = STATE_AFTER_VALUE;
  }
  throw new FenceInfoError("UNTERMINATED_HIGHLIGHT", "unterminated highlight block", open);
}

/**
 * Parses a fence info string such as `ts title="a b" pinned {1,3-5}`.
 *
 * @throws {FenceInfoError} if the string is malformed.
 */
export function parseInfo(info: string, options?: ParseOptions): FenceInfo {
  const attrs = createAttrs();
  const length = info.length;
  if (length === 0) return { attrs, highlight: [] };

  const lowercaseKeys = options?.lowercaseKeys ?? true;
  const treatFirstBareAsLang = options?.treatFirstBareAsLang ?? true;
  const toKey = (token: string): string => (lowercaseKeys ? token.toLowerCase() : token);

  const cursor: Cursor = { index: 0, str: info, length };
  let lang: string | undefined;
  let lines: LineSet | undefined;
  let sawBareToken = false;

  skipWs(cursor);
  while (cursor.index < length) {
    const at = cursor.index;
    if (info.charCodeAt(at) === CH_LBRACE) {
      lines ??= new LineSet();
      parseHighlightBlock(cursor, lines);
      skipWs(cursor);
      continue;
    }

    const token = readBare(cursor);
    if (token.length === 0) {
      throw new FenceInfoError("UNEXPECTED_TOKEN", `unexpected '${info.charAt(at)}'`, at);
    }
    skipWs(cursor);

    if (cursor.index < length && info.charCodeAt(cursor.index) === CH_EQ) {
      cursor.index++;
      attrs[toKey(token)] = readValue(cursor);
      skipWs(cursor);
      continue;
    }

    if (!sawBareToken && treatFirstBareAsLang) {
      lang = token;
    } else {
      attrs[toKey(token)] = true;
    }
    sawBareToken = true;
    skipWs(cursor);
  }

  const highlight = lines === undefined ? [] : lines.toSortedArray();
  return lang === undefined ? { attrs, highlight } : { lang, attrs, highlight };
}
