// Test cards of the built-in payment page. They exist only while testing
// tools are on (APP_ENV development or test); in production the page accepts any valid card and the
// numbers below are ordinary numbers. Every number passes the Luhn check, like a real card.

export type TestCardOutcome = "success" | "declined" | "insufficient_funds" | "expired_card" | "wrong_cvc";

export const TEST_CARDS: readonly { number: string; outcome: TestCardOutcome }[] = [
  { number: "4111111111111111", outcome: "success" },
  { number: "4000000000000002", outcome: "declined" },
  { number: "4000000000009995", outcome: "insufficient_funds" },
  { number: "4000000000000069", outcome: "expired_card" },
  { number: "4000000000000127", outcome: "wrong_cvc" },
];

/** The outcome a test card asks for, or null for any other number. */
export function testCardOutcome(number: string): TestCardOutcome | null {
  const digits = number.replace(/\D/g, "");
  return TEST_CARDS.find((c) => c.number === digits)?.outcome ?? null;
}

/** "4111111111111111" -> "4111 1111 1111 1111" */
export function groupCardNumber(number: string): string {
  return number.replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
}

/**
 * True when an MM / YY expiry is a real month that has not passed yet (the card stays valid until the
 * end of its month). Months are counted in UTC, which is close enough for a month boundary.
 */
export function expiryValid(expiry: string, now: Date = new Date()): boolean {
  const m = expiry.trim().match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!m) return false;
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) return false;
  return year > now.getUTCFullYear() || (year === now.getUTCFullYear() && month >= now.getUTCMonth() + 1);
}
