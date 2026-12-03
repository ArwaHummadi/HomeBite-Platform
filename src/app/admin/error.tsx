"use client";
// Error screen of the admin portal: inside the portal's frame, "Try again" and a
// link back to this portal's home (never to another portal).
import { PortalError } from "@/components/PortalFrame";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PortalError portal="admin" error={error} reset={reset} />;
}
