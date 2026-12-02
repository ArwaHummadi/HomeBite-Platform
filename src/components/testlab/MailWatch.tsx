"use client";
// Puts "(N new mail)" in the browser tab title when mail arrives while the lab is open, until the
// MAIL tab is opened. Polls the mail count every few seconds (a very small request).
import { useEffect, useRef, useState } from "react";
import { hasNewMail } from "@/server/testlab/mail-links";
import { useLab } from "./LabContext";

export default function MailWatch() {
  const { api, tab } = useLab();
  const [fresh, setFresh] = useState(0);
  const seen = useRef<number | null>(null);
  const base = useRef<string | null>(null);

  useEffect(() => {
    if (base.current === null) base.current = document.title;
    let alive = true;
    const tick = async () => {
      const r = await api<{ count: number; latestId: number }>("/api/testlab/mail?stats=1", { quiet: true });
      if (!alive || !r.data) return;
      const latest = r.data.latestId;
      if (seen.current === null) seen.current = latest;
      else if (hasNewMail(seen.current, latest)) {
        setFresh((n) => n + 1);
        seen.current = latest;
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [api]);

  useEffect(() => {
    if (tab === "mail") setFresh(0);
  }, [tab, fresh]);

  useEffect(() => {
    document.title = fresh > 0 && tab !== "mail" ? `(${fresh} new mail) ${base.current ?? "Test Lab"}` : (base.current ?? document.title);
  }, [fresh, tab]);

  return null;
}
