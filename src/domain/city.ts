// A city name compared without case and without spaces, so "Al Khobar" and "alkhobar" are the same city.
export function cityKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, "");
}
