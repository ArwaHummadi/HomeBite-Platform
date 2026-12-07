// The addresses of the demo accounts created by the seed (prisma/seed.ts):
// every cook, customer and driver uses an invented @mail.com address, and the administrator is
// nawaf.alsaeed@homebite.sa. Nobody reads these mailboxes, so MAIL_PROVIDER=both never sends to them.
const SEED_DOMAIN = "@mail.com";
const SEED_ADMIN = "nawaf.alsaeed@homebite.sa";

/** True for an e-mail address that belongs to a seeded demo account. */
export function isSeedAddress(address: string): boolean {
  const a = address.trim().toLowerCase();
  return a.endsWith(SEED_DOMAIN) || a === SEED_ADMIN;
}
