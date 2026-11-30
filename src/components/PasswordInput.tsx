"use client";
// Password field with a show / hide button, used by every login, registration,
// reset and password-change form. `rules` adds the live checklist of the password rule (length,
// a letter, a digit) that turns green as it is met; the same rule is checked on submit and on the
// server. `match` names the field this one must equal (the confirmation). Inside <ActionForm> the
// field empties itself after every server answer (password fields are never kept).
import { useEffect, useState } from "react";
import { useActionFormContext } from "@/components/auth/ActionForm";
import { Icon } from "@/components/icons";
import { useT } from "@/i18n/client";
import { PASSWORD_MAX, PASSWORD_MIN, passwordChecks } from "@/lib/password";

export default function PasswordInput({
  name,
  id,
  autoComplete = "current-password",
  rules = false,
  match,
  required = true,
}: {
  name: string;
  id?: string;
  autoComplete?: "current-password" | "new-password";
  /** show the rule checklist and check the rule (new passwords) */
  rules?: boolean;
  /** name of the password field this confirmation must equal */
  match?: string;
  required?: boolean;
}) {
  const t = useT();
  const form = useActionFormContext();
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const round = form?.secrets.round ?? 0;
  const names = form?.secrets.names ?? null;

  useEffect(() => {
    if (round === 0) return;
    if (!names || names.includes(name)) {
      setValue("");
      setShown(false);
    }
    // only a new round empties the field
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  const checks = passwordChecks(value);
  const items = [
    { ok: checks.length, label: t("common.pw.ruleLength", { n: PASSWORD_MIN }) },
    { ok: checks.letter, label: t("common.pw.ruleLetter") },
    { ok: checks.digit, label: t("common.pw.ruleDigit") },
  ];

  return (
    <>
      <div className="pw">
        <input
          id={id}
          className="in"
          name={name}
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required={required}
          autoComplete={autoComplete}
          maxLength={PASSWORD_MAX}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          data-rule={rules ? "password" : undefined}
          data-match={match}
        />
        <button type="button" className="pw-eye" onClick={() => setShown((s) => !s)} aria-label={shown ? t("common.pw.hide") : t("common.pw.show")} aria-pressed={shown} aria-controls={id}>
          <Icon name={shown ? "eyeOff" : "eye"} />
        </button>
      </div>
      {rules ? (
        <ul className="pw-rules">
          {items.map((it) => (
            <li key={it.label} className={it.ok ? "ok" : undefined}>
              {it.ok ? <Icon name="checkc" /> : <i aria-hidden="true" />}
              {it.label}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
