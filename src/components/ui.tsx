// Small building blocks that map one-to-one to the D3 CSS classes (globals.css). Server-safe.
import Link from "next/link";
import { Children, cloneElement, isValidElement, useId } from "react";
import type { ReactNode, ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import CharCount from "./CharCount";
import { Icon, type IconName } from "./icons";
import { fmtAmount } from "@/lib/money";

/** Text boxes allowing at least this many characters show a live counter under them. */
const LONG_TEXT_CHARS = 200;

type BtnVariant = "dark" | "g" | "l" | "soft" | "red";
type BtnSize = "sm" | "md" | "lg";

function btnClass(variant: BtnVariant = "dark", size: BtnSize = "md", wide = false, extra = "") {
  return ["btn", variant !== "dark" ? variant : "", size === "sm" ? "sm" : size === "lg" ? "lg" : "", wide ? "w" : "", extra].filter(Boolean).join(" ");
}

export function Btn({ variant, size, wide, className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: BtnSize; wide?: boolean }) {
  return (
    <button type={rest.type ?? "button"} {...rest} className={btnClass(variant, size, wide, className)}>
      {children}
    </button>
  );
}

export function BtnLink({ href, variant, size, wide, className = "", children }: { href: string; variant?: BtnVariant; size?: BtnSize; wide?: boolean; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={btnClass(variant, size, wide, className)}>
      {children}
    </Link>
  );
}

export function Chip({ tone = "", icon, children, className = "" }: { tone?: "" | "gr" | "am" | "ye" | "rd" | "bl" | "dk" | "wh" | "red"; icon?: IconName | string; children: ReactNode; className?: string }) {
  return (
    <span className={`chip ${tone} ${className}`.trim()}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </span>
  );
}

export function Alert({ tone = "gr", icon = "info", children }: { tone?: "gr" | "am" | "ye" | "rdw"; icon?: IconName | string; children: ReactNode }) {
  return (
    <div className={`alert ${tone}`}>
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

export function Card({ children, className = "", padded = true }: { children: ReactNode; className?: string; padded?: boolean }) {
  return <div className={`${padded ? "card" : "glass"} ${className}`.trim()}>{children}</div>;
}

/**
 * Label + control + messages. The label is linked to the first child that has a `name` (its own id,
 * or a generated one), so tapping the label focuses the field and screen readers read the label.
 */
export function Field({ label, error, hint, children, className = "" }: { label?: ReactNode; error?: string | null; hint?: ReactNode; children: ReactNode; className?: string }) {
  const autoId = useId();
  let controlId: string | undefined;
  const kids = Children.map(children, (child) => {
    if (controlId !== undefined || !isValidElement<{ name?: unknown; id?: unknown; type?: unknown }>(child)) return child;
    const { name, id, type } = child.props;
    if (typeof name !== "string" || type === "hidden") return child;
    if (typeof id === "string" && id) {
      controlId = id;
      return child;
    }
    controlId = autoId;
    return cloneElement(child, { id: autoId });
  });
  return (
    <div className={`field ${className}`.trim()}>
      {label ? <label htmlFor={controlId}>{label}</label> : null}
      {kids}
      {hint ? <small className="muted sm">{hint}</small> : null}
      {error ? <span className="err">{error}</span> : null}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement> & { ltr?: boolean }) {
  const { ltr, className = "", ...rest } = props;
  return <input {...rest} className={`in ${ltr ? "ltr" : ""} ${className}`.trim()} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = "", ...rest } = props;
  return <select {...rest} className={`in ${className}`.trim()} />;
}

/** Text box; long ones (maxLength of LONG_TEXT_CHARS or more) get a character counter unless `counter={false}`. */
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement> & { counter?: boolean }) {
  const { className = "", counter, ...rest } = props;
  const box = <textarea {...rest} className={`in ${className}`.trim()} />;
  const max = typeof rest.maxLength === "number" ? rest.maxLength : 0;
  if (!max || !(counter ?? max >= LONG_TEXT_CHARS)) return box;
  return (
    <>
      {box}
      <CharCount max={max} />
    </>
  );
}

export function Money({ value, locale, className = "price" }: { value: unknown; locale: "ar" | "en"; className?: string }) {
  return (
    <span className={className}>
      <span className="n">{fmtAmount(value)}</span>
      <small>{locale === "ar" ? "ر.س" : "SAR"}</small>
    </span>
  );
}

export function Stars({ value, size = "sm" }: { value: number; size?: "sm" | "lg" }) {
  const full = Math.round(value);
  return (
    <span className={`stars ${size === "lg" ? "lg" : ""}`.trim()} aria-label={`${value}/5`}>
      {Array.from({ length: full }).map((_, i) => (
        <Icon key={`f${i}`} name="star" />
      ))}
      <span className="off">
        {Array.from({ length: 5 - full }).map((_, i) => (
          <Icon key={`o${i}`} name="star" />
        ))}
      </span>
    </span>
  );
}

export function Avatar({ name, src, size = 42 }: { name: string; src?: string | null; size?: number }) {
  if (src) return <img className="logo" src={src} width={size} height={size} alt="" style={{ width: size, height: size, borderRadius: "50%" }} />;
  // Two initials; the Arabic definite article is skipped so "نواف السعيد" gives "نس" (D3 sidebar).
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => (p.length > 2 && p.startsWith("ال") ? p[2] : p[0]) ?? "")
    .join("");
  return (
    <span className="ava" style={{ width: size, height: size }}>
      {initials}
    </span>
  );
}

export function Empty({ children, icon = "info" }: { children: ReactNode; icon?: IconName | string }) {
  return (
    <div className="empty">
      <div className="nic" style={{ margin: "0 auto 10px", width: 48, height: 48 }}>
        <Icon name={icon} size={24} />
      </div>
      {children}
    </div>
  );
}

export function Kpi({ label, value, unit, tone = "" }: { label: ReactNode; value: ReactNode; unit?: ReactNode; tone?: "" | "g" | "y" }) {
  return (
    <div className={`kpi ${tone}`.trim()}>
      <small>{label}</small>
      <b>
        <span className="n">{value}</span>
        {unit ? <em>{unit}</em> : null}
      </b>
    </div>
  );
}

export function Prog({ used, total }: { used: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div className={`prog ${pct >= 100 ? "full" : ""}`.trim()}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <div className="sec">{children}</div>;
}

export function Toggle({ on, label, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`tog ${on ? "on" : ""}`.trim()} {...rest} />;
}

/** Grey placeholder block of the loading screens, in the `.skel` style. */
export function Skeleton({ width = "100%", height = 14, radius, className = "", style }: { width?: number | string; height?: number | string; radius?: number | string; className?: string; style?: CSSProperties }) {
  return <span className={`skel ${className}`.trim()} aria-hidden="true" style={{ display: "block", width, height, minHeight: 0, borderRadius: radius, ...style }} />;
}

/** Hidden-input helper for server actions. */
export function Hidden({ name, value }: { name: string; value: string | number | null | undefined }) {
  return <input type="hidden" name={name} value={value ?? ""} />;
}
