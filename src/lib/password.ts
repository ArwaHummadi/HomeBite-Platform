// Password rule of every portal: at least PASSWORD_MIN characters with at least one
// letter and one digit. The live checklist of <PasswordInput> and the server's Zod schema both use
// these functions, so the browser and the server always give the same answer. Any script counts:
// Arabic letters and Arabic-Indic digits are accepted like Latin ones. This is a fixed security rule,
// not an administrator setting.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 100;

export interface PasswordChecks {
  /** at least PASSWORD_MIN characters */
  length: boolean;
  /** at least one letter (any language) */
  letter: boolean;
  /** at least one digit (any numbering system) */
  digit: boolean;
}

/** Length in characters (code points), so an emoji counts as one character. */
function charCount(pw: string): number {
  return Array.from(pw).length;
}

export function passwordChecks(pw: string): PasswordChecks {
  return {
    length: charCount(pw) >= PASSWORD_MIN,
    letter: /\p{L}/u.test(pw),
    digit: /\p{Nd}/u.test(pw),
  };
}

/** True when the password meets the whole rule (and is not longer than PASSWORD_MAX). */
export function passwordOk(pw: string): boolean {
  const c = passwordChecks(pw);
  return c.length && c.letter && c.digit && charCount(pw) <= PASSWORD_MAX;
}
