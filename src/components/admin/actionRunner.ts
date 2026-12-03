// Server-only wrapper of the administrator's Server Actions: re-checks the admin session (every
// action, ARCHITECTURE "Conventions"), runs the service call and converts a ServiceError into the
// FormState codes the forms display. Redirects thrown inside are passed through untouched.
import { redirect, unstable_rethrow } from "next/navigation";
import type { FormState } from "@/components/auth/formState";
import { requireAdmin } from "@/server/auth";
import { errorCode, isServiceError } from "@/server/services/errors";

export type AdminSession = Awaited<ReturnType<typeof requireAdmin>>;

export async function runAdminAction(fn: (admin: AdminSession) => Promise<FormState>): Promise<FormState> {
  const admin = await requireAdmin();
  try {
    return await fn(admin);
  } catch (e) {
    unstable_rethrow(e);
    return serviceErrorState(e);
  }
}

/**
 * One-click actions (approve): run, then redirect back to `back` with `?done=<code>` or
 * `?error=<code>` so the page shows the outcome with <PageNotice> after the list refreshed.
 */
export async function runRedirectAction(back: string, fn: (admin: AdminSession) => Promise<string>): Promise<never> {
  const admin = await requireAdmin();
  let q: string;
  try {
    q = `done=${encodeURIComponent(await fn(admin))}`;
  } catch (e) {
    unstable_rethrow(e);
    const s = serviceErrorState(e);
    q = `error=${encodeURIComponent(s?.error ?? "generic")}`;
  }
  redirect(`${back}${back.includes("?") ? "&" : "?"}${q}`);
}

/** ServiceError -> { fields } for a field code, otherwise { error, vars } (e.g. amount_exceeds { max }). */
export function serviceErrorState(e: unknown): FormState {
  if (isServiceError(e)) {
    if (e.code === "validation") {
      const field = typeof e.detail?.field === "string" ? e.detail.field : null;
      const code = typeof e.detail?.code === "string" ? e.detail.code : "invalid";
      return field ? { fields: { [field]: code } } : { error: "validation" };
    }
    const vars: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(e.detail ?? {})) if (typeof v === "string" || typeof v === "number") vars[k] = v;
    return { error: e.code, vars };
  }
  return { error: errorCode(e) };
}
