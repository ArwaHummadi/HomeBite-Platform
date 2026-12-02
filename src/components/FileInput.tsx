"use client";
// File field of the upload forms: checks the type and the size as soon as a file is
// picked, makes large photos smaller in the browser before they are sent, and tells the form
// about any problem so the message shows under the field in the page language. The server checks the
// real file type again (checkUpload). `kind`: "image" (meal photo, logo) or "document" (image or PDF).
import { useEffect, useRef, useState } from "react";
import { useActionFormContext } from "@/components/auth/ActionForm";
import { Icon } from "@/components/icons";
import { useT } from "@/i18n/client";
import { compressPhoto } from "@/lib/compressPhoto";
import { splitCode } from "@/lib/formCodes";
import { allowedTypes, clientFileProblem, declaredType, DOCUMENT_PHOTO_MAX_SIDE, isPhotoType, MB, PHOTO_MAX_SIDE, type UploadKind } from "@/lib/uploads";

export default function FileInput({ name, kind, required = false, id }: { name: string; kind: UploadKind; required?: boolean; id?: string }) {
  const t = useT();
  const form = useActionFormContext();
  const ref = useRef<HTMLInputElement>(null);
  const turn = useRef(0);
  const [note, setNote] = useState<{ text: string; busy?: boolean } | null>(null);
  const [ownError, setOwnError] = useState<string | null>(null);

  const size = (bytes: number) => (bytes >= MB / 10 ? t("common.upload.mb", { n: (bytes / MB).toFixed(1) }) : t("common.upload.kb", { n: Math.max(1, Math.round(bytes / 1024)) }));

  // Outside an ActionForm the field shows its own message (inside one, <FieldErr> does).
  const ownText = (code: string) => {
    const { key, n } = splitCode(code);
    if (key === "file_big") return t("common.error.fileBig", { n: n ?? "" });
    return t(key === "image_type" ? "common.error.imageType" : "common.error.fileType");
  };

  const report = (code: string | null) => {
    if (form) form.report(name, code);
    else setOwnError(code);
  };

  // An emptied form (reset after a success) also empties the note under the field.
  useEffect(() => {
    const f = ref.current?.form;
    if (!f) return;
    const onReset = () => {
      turn.current++;
      setNote(null);
      setOwnError(null);
    };
    f.addEventListener("reset", onReset);
    return () => f.removeEventListener("reset", onReset);
  }, []);

  const onChange = async () => {
    const el = ref.current;
    if (!el) return;
    const mine = ++turn.current;
    const picked = el.files?.[0];
    if (!picked) {
      setNote(null);
      report(null);
      return;
    }
    const typeProblem = clientFileProblem({ name: picked.name, type: picked.type, size: 0 }, kind);
    if (typeProblem) {
      setNote(null);
      report(typeProblem);
      return;
    }
    let file = picked;
    let resized = false;
    if (isPhotoType(declaredType(picked))) {
      el.dataset.busy = "1";
      setNote({ text: t("common.upload.preparing"), busy: true });
      try {
        const smaller = await compressPhoto(picked, kind === "image" ? PHOTO_MAX_SIDE : DOCUMENT_PHOTO_MAX_SIDE);
        if (smaller && mine === turn.current) {
          const dt = new DataTransfer();
          dt.items.add(smaller);
          el.files = dt.files;
          file = smaller;
          resized = true;
        }
      } catch {
        // keep the original file; the size check below decides
      } finally {
        if (mine === turn.current) delete el.dataset.busy;
      }
    }
    if (mine !== turn.current) return; // another file was picked meanwhile
    report(clientFileProblem(file, kind));
    setNote({ text: resized ? t("common.upload.resized", { size: size(file.size) }) : `${file.name} · ${size(file.size)}` });
  };

  return (
    <>
      <input ref={ref} id={id} className="in" type="file" name={name} accept={allowedTypes(kind).join(",")} required={required} data-kind={kind} onChange={() => void onChange()} />
      {note ? (
        <small className="file-note" aria-live="polite">
          <Icon name={note.busy ? "clock" : "file"} />
          <span>{note.text}</span>
        </small>
      ) : null}
      {!form && ownError ? <span className="err">{ownText(ownError)}</span> : null}
    </>
  );
}
