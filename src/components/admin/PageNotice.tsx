// Outcome banner of the one-click actions: reads `done` / `error` from the page's search params.
// `done` is "<code>" or "<code>:<part>:<part>…" (e.g. refund_failed:12:no_gateway_reference).
import { Alert } from "@/components/ui";

export default function PageNotice({ done, error, texts, doneText }: { done?: string; error?: string; texts: Record<string, string>; doneText?: (code: string, parts: string[]) => string | null }) {
  if (error) {
    return (
      <Alert tone="rdw" icon="alert">
        {texts[error] ?? texts.generic ?? error}
      </Alert>
    );
  }
  if (done) {
    const [code, ...parts] = done.split(":");
    const text = doneText?.(code, parts) ?? texts[code] ?? null;
    if (!text) return null;
    return (
      <Alert tone="gr" icon="check">
        {text}
      </Alert>
    );
  }
  return null;
}

export function pageParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v || undefined;
}
