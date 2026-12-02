// Digits typed on an Arabic or Persian keyboard (٠-٩ and ۰-۹) become 0-9.
// Pure and free of server code, so the PIN boxes in the browser and the Server Actions share it.

/** Maps Arabic-Indic and Persian digits to 0-9 and leaves every other character as it is. */
export function toWesternDigits(s: string): string {
  return s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) => {
    const c = ch.charCodeAt(0);
    return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660);
  });
}

/** Only the digits of a text, after the mapping above ("٤٨ 21" gives "4821"). */
export function digitsOnly(s: string): string {
  return toWesternDigits(s).replace(/\D/g, "");
}
