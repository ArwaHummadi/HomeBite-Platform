"use client";
// Mounted by the root layout only when testing tools are on (development, test); in production the
// layout renders nothing here. The launcher itself is loaded after the page, in its own small chunk,
// so app pages do not wait for it.
import dynamic from "next/dynamic";

const Launcher = dynamic(() => import("./Launcher"), { ssr: false });

export default function TestLabMount({ env }: { env: string }) {
  return <Launcher env={env} />;
}
