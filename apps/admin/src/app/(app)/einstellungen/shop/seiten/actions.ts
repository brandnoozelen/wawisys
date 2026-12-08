"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createPreviewToken,
  DesignError,
  DraftConflictError,
  getDesign,
  pickProducts,
  saveDraft,
  withTenant,
} from "@wawisys/db";
import type { ImageValue, SectionInstance } from "@wawisys/db/sections";
import { ImageError, storeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { pickHeroImage, themeImageDir } from "@/lib/design";
import { checkTemplate, pageSaveSchema, stampDate } from "@/lib/page-input";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";
import { shopUrl } from "@/lib/urls";

/*
 * Seiten-Editor (Phase W). Alles schreibt nur in den Entwurf; veröffentlicht wird wie bisher unter
 * „Shop gestalten“. Recht `shop:design`.
 */

type Result<T> = ({ ok: true } & T) | { ok: false; error: string; conflict?: boolean };

const EDITOR_PARAM = "wws_editor";

/**
 * Editor öffnen: Ohne offenen Entwurf wird einer aus dem veröffentlichten Design angelegt – die
 * Vorschau im Editor zeigt immer den Entwurf. Dazu ein frisches Vorschau-Token (24 h).
 */
export async function startEditorAction(): Promise<Result<{ url: string; stamp: string }>> {
  const { session, tenant } = await requirePermission("shop:design");
  return withTenant(db, tenant.tenantId, async (tx) => {
    const design = await getDesign(tx);
    if (!design) return { ok: false, error: "Kein Shop gefunden." };
    if (!design.draft) await saveDraft(tx, design.shopId, design.live, { by: session.user.name });
    const { token } = await createPreviewToken(tx, design.shopId);
    const stamp = (await getDesign(tx))?.draftUpdatedAt?.toISOString() ?? "";
    return { ok: true, url: `${shopUrl(design.slug)}?${EDITOR_PARAM}=${token}`, stamp };
  });
}

export async function savePageAction(
  input: unknown,
): Promise<Result<{ stamp: string; sections: SectionInstance[] }>> {
  const { session, tenant } = await requirePermission("shop:design");
  const parsed = pageSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültig." };
  const checked = checkTemplate(parsed.data.home, themeImageDir(tenant.tenantId));
  if (!checked.ok) return checked;
  try {
    return await withTenant(db, tenant.tenantId, async (tx) => {
      const design = await getDesign(tx);
      if (!design) return { ok: false as const, error: "Kein Shop gefunden." };
      const base = design.draft ?? design.live;
      await saveDraft(
        tx,
        design.shopId,
        { ...base, templates: { ...base.templates, home: checked.sections } },
        { by: session.user.name, expected: stampDate(parsed.data.stamp) },
      );
      const stamp = (await getDesign(tx))?.draftUpdatedAt?.toISOString() ?? "";
      return { ok: true as const, stamp, sections: checked.sections };
    });
  } catch (error) {
    if (error instanceof DraftConflictError) {
      return {
        ok: false,
        conflict: true,
        error: "Der Entwurf wurde inzwischen woanders geändert. Bitte die Seite neu laden.",
      };
    }
    if (error instanceof DesignError) return { ok: false, error: error.message };
    throw error;
  } finally {
    revalidatePath("/einstellungen/shop");
  }
}

/** Neues Bild hochladen (wie das Bannerbild: geprüft und in Größen umgerechnet) */
export async function uploadSectionImageAction(
  form: FormData,
): Promise<Result<{ image: ImageValue }>> {
  const { tenant } = await requirePermission("shop:design");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, error: "Bitte ein Bild wählen." };
  try {
    const image = await storeImage(
      STORAGE_ROOT,
      themeImageDir(tenant.tenantId),
      Buffer.from(await file.arrayBuffer()),
    );
    return { ok: true, image };
  } catch (error) {
    if (error instanceof ImageError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Vorhandenes Bild wählen (Designs oder Artikel – Artikelbilder werden kopiert) */
export async function pickSectionImageAction(id: unknown): Promise<Result<{ image: ImageValue }>> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = z.string().max(120).safeParse(id);
  if (!parsed.success) return { ok: false, error: "Unbekanntes Bild." };
  const design = await withTenant(db, tenant.tenantId, (tx) => getDesign(tx));
  if (!design) return { ok: false, error: "Kein Shop gefunden." };
  const image = await pickHeroImage(tenant.tenantId, design.shopId, parsed.data);
  return image ? { ok: true, image } : { ok: false, error: "Unbekanntes Bild." };
}

const findSchema = z.union([
  z.object({ q: z.string().max(100) }),
  z.object({ ids: z.array(z.uuid()).max(50) }),
]);

/** Artikel für Auswahl- und Linkfelder: Suche im Titel oder Namen gewählter IDs */
export async function findProductsAction(
  query: unknown,
): Promise<Result<{ products: { id: string; title: string; slug: string; active: boolean }[] }>> {
  const { tenant } = await requirePermission("shop:design");
  const parsed = findSchema.safeParse(query);
  if (!parsed.success) return { ok: false, error: "Ungültige Suche." };
  const products = await withTenant(db, tenant.tenantId, (tx) => pickProducts(tx, parsed.data));
  return { ok: true, products };
}
