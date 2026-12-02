"use client";
// "Who gets the order next, and why not the others": one line per driver in plain words.
import type { WavePreview } from "@/server/services/dispatch";
import type { CandidateStatus } from "@/domain/waves";
import { useL } from "./kit";
import { reasonChip } from "./texts";

export default function NextWave({ preview, selectedDriverId, onSelect }: { preview: WavePreview | null; selectedDriverId?: number | null; onSelect?: (driverId: number) => void }) {
  const L = useL();
  if (!preview) return <p className="tl-empty">{L("يُرجى اختيار طلب توصيل.", "Choose a delivery order.")}</p>;
  const r = preview.rules;
  const why = (s: CandidateStatus): string => {
    switch (s) {
      case "eligible":
        return L("يمكن أن يصله العرض", "can get the offer");
      case "not_approved":
        return L("حسابه غير معتمد", "account not approved");
      case "suspended":
        return L("حسابه موقوف", "account suspended");
      case "unavailable":
        return L("غير متاح", "unavailable");
      case "no_location":
        return L("لا موقع له بعد", "no location yet");
      case "stale_location":
        return L(`موقعه قديم (أكثر من ${r.freshnessMinutes} دقيقة)`, `location older than ${r.freshnessMinutes} min`);
      case "outside_radius":
        return L(`بعيد: أكثر من ${r.radiusKm} كم عن المطبخ`, `too far: over ${r.radiusKm} km from the kitchen`);
      case "busy":
        return L(`مشغول: لديه ${r.maxActiveDeliveries} طلبات`, `busy: already has ${r.maxActiveDeliveries} orders`);
      case "rejected_earlier":
        return L("رفض هذا الطلب سابقاً", "rejected this order earlier");
      case "already_offered":
        return L("عُرض عليه في هذه الجولة", "already offered in this round");
    }
  };
  return (
    <div className="tl-scroll">
      <table className="tl-table">
        <thead>
          <tr>
            <th>{L("السائق", "Driver")}</th>
            <th>{L("المسافة إلى المطبخ", "Distance to the kitchen")}</th>
            <th>{L("هل يصله العرض التالي؟", "Gets the next offer?")}</th>
          </tr>
        </thead>
        <tbody>
          {preview.candidates.map((c, i) => (
            <tr key={c.driverId} className={c.driverId === selectedDriverId ? "sel" : c.status === "eligible" ? "" : "tl-off"} onClick={() => onSelect?.(c.driverId)}>
              <td>
                {c.name} {c.status === "eligible" && i < preview.waveSize ? <span className="tl-chip blue">{L("التالي", "next")}</span> : null}
              </td>
              <td>{c.distanceKm === null ? "-" : <span className="n">{c.distanceKm} km</span>}</td>
              <td>
                <span className={`tl-chip ${reasonChip(c.status)}`}>{why(c.status)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
