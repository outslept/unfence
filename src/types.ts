import type { FenceInfoError } from "./errors.ts";

/** A value of an info-string attribute after bare-token coercion. */
export type Scalar = string | number | boolean;

export interface FenceInfo {
  /** The first bare token, unless `treatFirstBareAsLang` is disabled. */
  readonly lang?: string;
  /**
   * Attributes in source order. The object has a null prototype, so keys such as
   * `__proto__` or `constructor` are ordinary data;
   */
  readonly attrs: Readonly<Record<string, Scalar>>;
  /** Highlighted lines: 1-based, ascending, unique. */
  readonly highlight: ReadonlyArray<number>;
}

export interface ParseOptions {
  /** Lower-case attribute keys. Default: `true`. */
  readonly lowercaseKeys?: boolean;
  /** Treat the first bare token as the language. Default: `true`. */
  readonly treatFirstBareAsLang?: boolean;
}

export interface FenceBlock {
  /** The info string, trimmed of spaces and tabs. */
  readonly info: string;
  /** The block content without the final line terminator. */
  readonly code: string;
}

/** Result of parsing one block: a malformed info string does not abort the document. */
export type ParsedBlock =
  | { readonly ok: true; readonly info: string; readonly code: string; readonly meta: FenceInfo }
  | {
      readonly ok: false;
      readonly info: string;
      readonly code: string;
      readonly error: FenceInfoError;
    };

export const KNOWN_KEYS = ["title", "filename", "lineNumbers", "pinned", "collapsed"] as const;

export type KnownKey = (typeof KNOWN_KEYS)[number];

export interface NormalizeOptions {
  /** Lower-case the keys of unrecognised attributes. Default: `true`. */
  readonly lowercaseKeys?: boolean;
  /** Merge `highlight`, `lines` and `hl` attributes into `highlight`. Default: `true`. */
  readonly mergeHighlightAttr?: boolean;
  /** Replaces the aliases of the given keys; keys that are not listed keep their defaults. */
  readonly keyMap?: Readonly<Partial<Record<KnownKey, ReadonlyArray<string>>>>;
}

export interface NormalizedMeta {
  readonly lang?: string;
  readonly highlight: ReadonlyArray<number>;
  readonly title?: string;
  readonly filename?: string;
  readonly lineNumbers?: boolean;
  readonly pinned?: boolean;
  readonly collapsed?: boolean;
  readonly attrs: Readonly<Record<string, Scalar>>;
}
