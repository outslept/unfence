# unfence

A tiny, predictable parser for Markdown fenced code block info strings and blocks. Extracts the language, attributes, and line highlights. Zero dependencies, ESM only.

## Install

```sh
pnpm add unfence
```

## Usage

````markdown
```ts {1,3-5} title="App.tsx" line-numbers
const a = 1;
function foo() {}
foo();
bar();
baz();
```
````

```ts
import { parseInfo, normalize } from "unfence";

const raw = parseInfo('ts {1,3-5} title="App.tsx" line-numbers');
const meta = normalize(raw);
```

Normalized meta:

```json
{
  "lang": "ts",
  "title": "App.tsx",
  "lineNumbers": true,
  "highlight": [1, 3, 4, 5],
  "attrs": {}
}
```

To process a whole document, use `parseBlocks`:

```ts
import { parseBlocks, normalize } from "unfence";

for (const block of parseBlocks(markdown)) {
  if (!block.ok) {
    console.warn(block.error.code, block.error.message);
    continue;
  }
  const meta = normalize(block.meta);
  // block.code is the raw code, meta.highlight is 1-based
}
```

## Info string syntax

### Language

The first bare token is the language:

```text
js
ts
bash
```

### Attributes

Key-value attributes:

```text
key=value
```

Bare flags become `true`:

```text
line-numbers
```

Unquoted values are coerced only when the conversion is lossless:

- `true` and `false` (exactly, lowercase) become booleans.
- A number becomes a number only if `String(Number(raw)) === raw`.
- Everything else stays a string: `007`, `1.50`, `True`, and integers beyond the safe range are kept as written.
- Quoted values are never coerced: `title="123"` is the string `"123"`.

Quoted strings can use double or single quotes:

```text
title="App.tsx"
title='App.tsx'
```

Escapes inside quotes: `\n`, `\r`, `\t` produce the control character. `\` followed by any other character produces that character, so `\"`, `\'` and `\\` work as expected. Note that `\u0041` is not a Unicode escape and yields `u0041`.

If the same key appears more than once, the last one wins. Keys are lowercased by default (see `lowercaseKeys`).

### Line highlights

Curly-brace syntax:

```text
{1,3-5}
```

- Lines are numbered from 1.
- Items must be separated by commas. `{1 2}`, `{1,}`, `{,1}` and `{1,,2}` are errors.
- Ranges may be reversed: `{5-3}` is the same as `{3-5}`.
- Several `{...}` blocks in one info string are merged.
- At most 10,000 distinct lines per info string. Larger input throws `LIMIT_EXCEEDED`.

Or the attribute aliases:

```text
highlight="1,3-5"
lines="1,3-5"
hl="1,3-5"
```

Attribute values are parsed leniently by `parseLineSpec`: garbage segments, `0`, and oversized ranges are skipped instead of throwing.

## API

### `parseInfo(info: string, options?: ParseOptions): FenceInfo`

Parses a fence info string into the language, raw attributes, and line highlights. Throws `FenceInfoError` on malformed input.

Returns:

```ts
{
  readonly lang?: string;
  readonly attrs: Readonly<Record<string, string | number | boolean>>;
  readonly highlight: ReadonlyArray<number>; // 1-based, ascending, unique
}
```

`attrs` has a `null` prototype, so keys such as `__proto__` are safe. Use `Object.hasOwn(attrs, key)` or `key in attrs` instead of `attrs.hasOwnProperty(key)`.

Options:

```ts
{
  lowercaseKeys?: boolean; // default: true
  treatFirstBareAsLang?: boolean; // default: true
}
```

### `FenceInfoError`

Thrown by `parseInfo`. It has a `code` and a zero-based `index` into the info string, and the message ends with `at index N`.

| Code                     | Meaning                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------- |
| `UNTERMINATED_STRING`    | A quoted value has no closing quote.                                                  |
| `UNTERMINATED_HIGHLIGHT` | A `{` has no matching `}`. `index` points at the `{`.                                 |
| `UNEXPECTED_TOKEN`       | A stray `=` or `}`, or a malformed highlight list such as `{1 2}` or `{1,}`.          |
| `EXPECTED_DIGIT`         | Something other than a digit where a line number is required, such as `{a}`.          |
| `LIMIT_EXCEEDED`         | A line number above `Number.MAX_SAFE_INTEGER`, or more than 10,000 highlighted lines. |

### `extractBlocks(md: string): FenceBlock[]`

Extracts fenced code blocks from a Markdown string, following the CommonMark rules for fenced code blocks (section 4.5).

Returns:

```ts
Array<{
  info: string; // trimmed of spaces and tabs
  code: string; // without the final line terminator
}>;
```

Behavior:

- Backtick (`` ` ``) and tilde (`~`) fences, three or more characters.
- The opening fence may be indented by up to 3 spaces. A deeper indent is not a fence. When the opener is indented, up to that many columns are stripped from each code line.
- A backtick fence cannot have a backtick in its info string (that is inline code).
- The closing fence uses the same character, is at least as long as the opener, is indented by up to 3 spaces, and is followed only by spaces or tabs.
- An unclosed block runs to the end of the document and is still returned.
- Empty blocks are returned with `code: ""`.
- `\n`, `\r\n` and `\r` are all recognized as line terminators and are kept unchanged inside `code`.
- Runs in linear time.

Not supported: fences nested in containers (block quotes, list items), HTML blocks, and backslash or entity decoding in the info string.

### `parseBlocks(md: string, options?: ParseOptions): ParsedBlock[]`

Extracts the blocks and parses each `info` string. A bad info string does not throw; it produces a failed entry, so one broken block does not hide the others.

Returns:

```ts
type ParsedBlock =
  | { ok: true; info: string; code: string; meta: FenceInfo }
  | { ok: false; info: string; code: string; error: FenceInfoError };
```

### `normalize(meta: FenceInfo, options?: NormalizeOptions): NormalizedMeta`

Maps known attribute keys to canonical fields and merges the highlight aliases. Also available as `import { normalize } from "unfence/normalize"`.

Options:

```ts
{
  lowercaseKeys?: boolean; // default: true
  mergeHighlightAttr?: boolean; // default: true
  keyMap?: Partial<Record<KnownKey, string[]>>;
}
```

`keyMap` replaces the aliases only for the keys you list. The other keys keep their defaults.

Default key map:

| Input                                    | Output                       |
| ---------------------------------------- | ---------------------------- |
| `title`                                  | `meta.title`                 |
| `filename`, `file`, `name`               | `meta.filename`              |
| `line-numbers`, `linenumbers`, `linenos` | `meta.lineNumbers`           |
| `pinned`                                 | `meta.pinned`                |
| `collapsed`                              | `meta.collapsed`             |
| `highlight`, `lines`, `hl`               | merged into `meta.highlight` |

Rules:

- `title` and `filename` are converted with `String(value)`, so `title=007` gives `"007"`.
- Boolean fields are `false` for `false`, `0`, `no` and `off`, and `true` for anything else, including a bare flag.
- Every highlight attribute is merged, not just the last one. `js {1,5} hl=3-4 lines=2,5` gives `[1, 2, 3, 4, 5]`.
- With `mergeHighlightAttr: false`, the highlight attributes stay in `attrs` and `highlight` only contains the `{...}` lines.
- Attributes that are not mapped stay in `attrs`.

Returns:

```ts
{
  readonly lang?: string;
  readonly title?: string;
  readonly filename?: string;
  readonly lineNumbers?: boolean;
  readonly pinned?: boolean;
  readonly collapsed?: boolean;
  readonly highlight: ReadonlyArray<number>;
  readonly attrs: Readonly<Record<string, string | number | boolean>>;
}
```

### `parseLineSpec(value: string | number | boolean): number[]`

Parses a line spec into a sorted array of unique line numbers. Never throws.

```ts
parseLineSpec("1,3-5"); // [1, 3, 4, 5]
parseLineSpec("5-3"); // [3, 4, 5]
parseLineSpec(7); // [7]
parseLineSpec("0"); // []
parseLineSpec("0-3"); // [1, 2, 3]
parseLineSpec("abc,2"); // [2]
parseLineSpec("1-99999"); // [] (over the 10,000 line limit)
```

- Numbers are accepted only if they are safe integers ≥ 1.
- A range that starts below 1 is clamped to 1.
- Segments that are malformed, unsafe, or over the limit are skipped.

## Exported types

`FenceBlock`, `FenceInfo`, `FenceInfoErrorCode`, `KnownKey`, `NormalizedMeta`, `NormalizeOptions`, `ParsedBlock`, `ParseOptions`, `Scalar`.

## Development

```sh
pnpm verify   # typecheck, lint, format check, tests
pnpm build    # compile to dist/
```

## License

MIT
