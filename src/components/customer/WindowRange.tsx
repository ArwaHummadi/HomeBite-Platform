// A delivery window as D3 writes it: "<span class=n>12:00–2:00</span> م" (one suffix when both ends
// share it), so the times keep their order inside right-to-left text. Server- and client-safe.
import { fmtHhmm } from "@/lib/time";

function split(s: string): { time: string; suffix: string } {
  const i = s.lastIndexOf(" ");
  return i < 0 ? { time: s, suffix: "" } : { time: s.slice(0, i), suffix: s.slice(i + 1) };
}

export default function WindowRange({ start, end, locale }: { start: string; end: string; locale: "ar" | "en" }) {
  const a = split(fmtHhmm(start, locale));
  const b = split(fmtHhmm(end, locale));
  if (a.suffix === b.suffix) {
    return (
      <>
        <span className="n">
          {a.time}–{b.time}
        </span>{" "}
        {a.suffix}
      </>
    );
  }
  return (
    <>
      <span className="n">{a.time}</span> {a.suffix} – <span className="n">{b.time}</span> {b.suffix}
    </>
  );
}
