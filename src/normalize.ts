import { createAttrs } from "./info.ts";
import { compareAsc, parseLineSpec } from "./lines.ts";
import { KNOWN_KEYS } from "./types.ts";
import type { FenceInfo, KnownKey, NormalizedMeta, NormalizeOptions, Scalar } from "./types.ts";

/** `NormalizedMeta` while it is being assembled. */
type Draft = { -readonly [K in keyof NormalizedMeta]: NormalizedMeta[K] };

const DEFAULT_KEYMAP: Readonly<Record<KnownKey, ReadonlyArray<string>>> = {
  title: ["title"],
  filename: ["filename", "file", "name"],
  lineNumbers: ["linenumbers", "line-numbers", "linenos"],
  pinned: ["pinned"],
  collapsed: ["collapsed"],
};

const HIGHLIGHT_KEYS: ReadonlySet<string> = new Set(["highlight", "lines", "hl"]);

/** Strings that mean "off". Everything else, including the empty string, means "on". */
const FALSY_STRINGS: ReadonlySet<string> = new Set(["0", "false", "no", "off"]);

function buildCanonicalMap(keyMap: NonNullable<NormalizeOptions["keyMap"]>): Map<string, KnownKey> {
  const map = new Map<string, KnownKey>();
  for (const key of KNOWN_KEYS) {
    for (const alias of keyMap[key] ?? DEFAULT_KEYMAP[key]) {
      map.set(alias.toLowerCase(), key);
    }
  }
  return map;
}

const DEFAULT_CANONICAL_MAP = buildCanonicalMap({});

function coerceBool(value: Scalar): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return !FALSY_STRINGS.has(value.toLowerCase());
}

function assertNever(value: never): never {
  throw new Error(`unreachable: ${String(value)}`);
}

/**
 * Maps parsed attributes to well-known fields and merges `highlight`/`lines`/`hl`
 * attributes into `highlight`. Unrecognised attributes stay in `attrs`.
 */
export function normalize(meta: FenceInfo, options?: NormalizeOptions): NormalizedMeta {
  const lowercaseKeys = options?.lowercaseKeys ?? true;
  const mergeHighlightAttr = options?.mergeHighlightAttr ?? true;
  const canonical =
    options?.keyMap === undefined ? DEFAULT_CANONICAL_MAP : buildCanonicalMap(options.keyMap);

  const attrs = createAttrs();
  const out: Draft = { highlight: meta.highlight.slice(), attrs };
  if (meta.lang !== undefined) out.lang = meta.lang;

  const extraLines: Array<number> = [];
  for (const rawKey of Object.keys(meta.attrs)) {
    const value = meta.attrs[rawKey];
    if (value === undefined) continue;

    const lcKey = rawKey.toLowerCase();
    if (mergeHighlightAttr && HIGHLIGHT_KEYS.has(lcKey)) {
      for (const line of parseLineSpec(value)) extraLines.push(line);
      continue;
    }

    const known = canonical.get(lcKey);
    if (known === undefined) {
      attrs[lowercaseKeys ? lcKey : rawKey] = value;
      continue;
    }
    switch (known) {
      case "title":
      case "filename":
        out[known] = typeof value === "string" ? value : String(value);
        break;
      case "lineNumbers":
      case "pinned":
      case "collapsed":
        out[known] = coerceBool(value);
        break;
      default:
        assertNever(known);
    }
  }

  if (extraLines.length > 0) {
    out.highlight = Array.from(new Set([...out.highlight, ...extraLines])).sort(compareAsc);
  }
  return out;
}
