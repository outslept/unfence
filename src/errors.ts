export type FenceInfoErrorCode =
  | "UNTERMINATED_STRING"
  | "UNTERMINATED_HIGHLIGHT"
  | "UNEXPECTED_TOKEN"
  | "EXPECTED_DIGIT"
  | "LIMIT_EXCEEDED";

export class FenceInfoError extends Error {
  readonly code: FenceInfoErrorCode;
  readonly index: number;

  constructor(code: FenceInfoErrorCode, message: string, index: number) {
    super(`${message} at index ${index}`);
    this.name = "FenceInfoError";
    this.code = code;
    this.index = index;
  }
}
