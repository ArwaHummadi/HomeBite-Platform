"use client";
// «عرض المزيد»: a plain link at the end of a list. It raises the `?limit=` search
// parameter by one page size and keeps every other parameter. When the total is known it adds the line
// «يُعرض {shown} من {total}». Nothing is rendered when everything is already shown.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/i18n/client";

export interface ShowMoreProps {
  /** how many rows the page shows now */
  shown: number;
  /** the total number of rows, when the page knows it */
  total?: number | null;
  /** the page size of this list (see src/lib/page-sizes.ts) */
  pageSize: number;
  /** the current `?limit=` (defaults to one page) */
  limit?: number;
  /** the other search parameters of the page, kept in the new link */
  params?: Record<string, string | undefined>;
  /** true when the page loaded one row more than it shows, so the total is not needed */
  hasMore?: boolean;
}

export default function ShowMore({ shown, total = null, pageSize, limit, params = {}, hasMore }: ShowMoreProps) {
  const t = useT();
  const path = usePathname();
  const more = hasMore ?? (total !== null ? shown < total : false);
  if (!more && !(total !== null && shown < total)) return null;
  const next = (limit ?? shown) + pageSize;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "" && k !== "limit") qs.set(k, v);
  qs.set("limit", String(next));
  return (
    <div className="center mt" style={{ marginBottom: 8 }}>
      {total !== null ? (
        <div className="xs muted" role="status">
          {t("common.shownOf", { shown, total })}
        </div>
      ) : null}
      <Link href={`${path}?${qs.toString()}`} scroll={false} className="btn soft sm" style={{ marginTop: 6 }} data-testid="show-more">
        {t("common.showMore")}
      </Link>
    </div>
  );
}
