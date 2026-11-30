// Logout confirmation card (D3 prototype p_logout): the POST action logs out, the link cancels.
import Link from "next/link";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";

export default function LogoutCard({
  title,
  text,
  confirmLabel,
  cancelLabel,
  cancelHref,
  pendingLabel,
  action,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  cancelHref: string;
  pendingLabel: string;
  action: () => Promise<void>;
}) {
  return (
    <div className="card center" style={{ width: "100%", maxWidth: 440, margin: "0 auto" }}>
      <div className="erricon ne">
        <Icon name="user" />
      </div>
      <b className="errt">{title}</b>
      <p className="errm">{text}</p>
      <form action={action} className="stack">
        <SubmitBtn className="btn red w" pendingText={pendingLabel}>
          {confirmLabel}
        </SubmitBtn>
        <Link className="btn soft w" href={cancelHref}>
          {cancelLabel}
        </Link>
      </form>
    </div>
  );
}
