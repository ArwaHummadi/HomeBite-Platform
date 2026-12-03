"use server";
// Cities reference list: add and edit, never delete.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import { zodFields, type FormState } from "@/components/auth/formState";
import { idSchema } from "@/lib/validation";
import { cities } from "@/server/services";

const names = { nameAr: z.string().trim().min(2).max(80), nameEn: z.string().trim().min(2).max(80) };

export async function addCityAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = z.object(names).safeParse({ nameAr: str(formData, "nameAr"), nameEn: str(formData, "nameEn") });
  if (!p.success) return { fields: zodFields(p.error) };
  return runAdminAction(async (admin) => {
    await cities.addCity(admin.id, p.data.nameAr, p.data.nameEn);
    revalidatePath("/admin/cities");
    return { ok: "added" };
  });
}

export async function updateCityAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = z.object({ id: idSchema, ...names }).safeParse({ id: str(formData, "id"), nameAr: str(formData, "nameAr"), nameEn: str(formData, "nameEn") });
  if (!p.success) return { fields: zodFields(p.error) };
  return runAdminAction(async (admin) => {
    await cities.updateCity(admin.id, p.data.id, { nameAr: p.data.nameAr, nameEn: p.data.nameEn });
    revalidatePath("/admin/cities");
    return { ok: "updated" };
  });
}
