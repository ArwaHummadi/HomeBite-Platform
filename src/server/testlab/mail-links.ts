// Pure helpers of the Test Lab mailbox.

/** Every http(s) link of a mail, from the HTML and the text version, without duplicates. */
export function linksOf(html: string, text?: string | null): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/href="(https?:\/\/[^"]+)"/g)) found.add(m[1].replace(/&amp;/g, "&"));
  for (const m of (text ?? "").matchAll(/https?:\/\/[^\s"'<>]+/g)) found.add(m[0]);
  return [...found];
}

/** True when a newer mail has arrived since the last id the viewer saw. */
export function hasNewMail(lastSeenId: number | null, latestId: number): boolean {
  return lastSeenId !== null && latestId > lastSeenId;
}
