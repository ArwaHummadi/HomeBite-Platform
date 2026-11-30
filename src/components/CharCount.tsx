"use client";
// Character counter under a long text box ("120 / 1000"), placed right after the <textarea> by
// <Textarea> in ui.tsx. It follows the box it sits next to, also after a reset.
import { useEffect, useRef, useState } from "react";

export default function CharCount({ max }: { max: number }) {
  const ref = useRef<HTMLElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const box = ref.current?.previousElementSibling;
    if (!(box instanceof HTMLTextAreaElement)) return;
    const update = () => setN(box.value.length);
    update();
    box.addEventListener("input", update);
    const form = box.form;
    const onReset = () => setTimeout(update, 0); // the reset changes the value after the event
    form?.addEventListener("reset", onReset);
    return () => {
      box.removeEventListener("input", update);
      form?.removeEventListener("reset", onReset);
    };
  }, []);
  return (
    <small ref={ref} className={`count ${n >= max ? "full" : ""}`.trim()} aria-hidden="true">
      <span className="n">
        {n} / {max}
      </span>
    </small>
  );
}
