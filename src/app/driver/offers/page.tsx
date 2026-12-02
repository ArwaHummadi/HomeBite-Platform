// D3 14 used the path /driver/offers; the offers live on the driver's home.
import { redirect } from "next/navigation";

export default function DriverOffersPage() {
  redirect("/driver");
}
