"use client";
// Makes a file input required with our own message (the form's code `code`) instead of the generic
// "required" one. It sits next to the <FileInput> and sets a custom validity on the file input until
// a file is picked; <ActionForm> reads that validity as the field's error code. Render it only when
// the file is really needed (e.g. not when a meal already has a photo).
import { useEffect, useRef } from "react";

export default function RequiredFileGuard({ name, code }: { name: string; code: string }) {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = marker.current?.closest("form");
    const input = form?.querySelector<HTMLInputElement>(`input[type="file"][name="${CSS.escape(name)}"]`);
    if (!input) return;
    const sync = () => input.setCustomValidity(input.files && input.files.length > 0 ? "" : code);
    sync();
    input.addEventListener("change", sync);
    // an emptied form (reset) needs the guard again
    form?.addEventListener("reset", () => setTimeout(sync, 0));
    return () => {
      input.removeEventListener("change", sync);
      input.setCustomValidity("");
    };
  }, [name, code]);
  return <span ref={marker} hidden />;
}
