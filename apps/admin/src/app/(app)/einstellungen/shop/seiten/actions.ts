"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  ContentError,
  createPreviewToken,
  getContentPage,
  listContentPages,
  saveContentPage,
  DesignError,
  DraftConflictError,
  getDesign,
  MAX_PAGE_TEMPLATES,
  pickProducts,
  saveDraft,
  withTenant,
  type ShopTheme,
  type Tx,
} from "@wawisys/db";
import {
  newSection,
  TEXT_SECTION_MAX,
  type ImageValue,
  type SectionInstance,
} from "@wawisys/db/sections";
import { ImageError, storeImage } from "@wawisys/media";
import { db } from "@/lib/db";
import { pickHeroImage, themeImageDir } from "@/lib/design";
import {
  checkTemplate,
  FIXED_TARGETS,
  pageSaveSchema,
  stampDate,
  TARGET_PLACE,
  type FixedTarget,
} from "@/lib/page-input";
import { requirePermission } from "@/lib/session";
import { STORAGE_ROOT } from "@/lib/storage";
import { shopUrl } from "@/lib/urls";

/*
 * Seiten-Editor (Phase W). Alles schreibt nur in den Entwurf; veröffentlicht wird wie bisher unter
 * „Shop gestalten“. Recht `shop:design`.
 */

const EDITOR_PATH = "/einstellungen/shop/seiten";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string; conflict?: boolean };

/**
 * Editor öffnen: Ohne offenen Entwurf wird einer aus dem veröffentlichten Design angelegt – die
 * Vorschau im Editor zeigt immer den Entwurf. Dazu ein frisches Vorschau-Token (24 h).
 */
export async function startEditorAction(): Promise<
  Result<{ base: string; token: string; stamp: string }>
> {
  const { session, tenant } = await requirePermission("shop:design");
  return withTenant(db, tenant.tenantId, async (tx) => {
    const design = await getDesign(tx);
    if (!design) return { ok: false, error: "Kein Shop gefunden." };
    if (!design.draft) await saveDraft(tx, design.shopId, design.live, { by: session.user.name });
    const { token } = await createPreviewToken(tx, design.shopId);
    const stamp = (await getDesign(tx))?.draftUpdatedAt?.toISOString() ?? "";
    return { ok: true, base: shopUrl(design.slug), token, stamp };
  });
}

export async function savePageAction(
  input: unknown,
): Promise<Result<{ stamp: string; sections: SectionInstance[] }>> {
  const { session, tenant } = await requirePermission("shop:design");
  const parsed = pageSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültig." };
  const { target, stamp } = parsed.data;
  const place = target in TARGET_PLACE ? TARGET_PLACE[target as FixedTarget] : "main";
  const checked = checkTemplate(parsed.data.sections, themeImageDir(tenant.tenantId), place);
  if (!checked.ok) return checked;
  try {
    return await withTenant(db, tenant.tenantId, async (tx) => {
      const design = await getDesign(tx);
      if (!design) return { ok: false as const, error: "Kein Shop gefunden." };
      const base = design.draft ?? design.live;
      const templates = (FIXED_TARGETS as readonly string[]).includes(target)
        ? { ...base.templates, [target]: checked.sections }
        : await withPage(tx, base.templates, target, checked.sections);
      if (!templates) return { ok: false as const, error: "Seite nicht gefunden." };
      await saveDraft(
        tx,
        design.shopId,
        { ...base, templates },
        { by: session.user.name, expected: stampDate(stamp) },
      );
      const next = (await getDesign(tx))?.draftUpdatedAt?.toISOString() ?? "";
      return { ok: true as const, stamp: next, sections: checked.sections };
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

type Templates = ShopTheme["templates"];

/**
 * Vorlage einer Landingpage setzen (null = entfernen, die Seite zeigt wieder ihren Text). Nur für
 * eigene Inhaltsseiten (RLS); Vorlagen gelöschter Seiten fallen dabei weg.
 */
async function withPage(
  tx: Tx,
  templates: Templates,
  pageId: string,
  sections: SectionInstance[] | null,
): Promise<Templates | null> {
  const page = await getContentPage(tx, pageId);
  if (!page || page.kind !== "page") return null;
  const existing = new Set((await listContentPages(tx)).map((p) => p.id));
  const pages = Object.fromEntries(
    Object.entries(templates.pages).filter(([id]) => existing.has(id) && id !== pageId),
  );
  if (sections) pages[pageId] = sections;
  return { ...templates, pages };
}

/** Textseite mit Abschnitten gestalten: Start mit einem Textblock aus ihrem bisherigen Text */
export async function convertPageAction(pageId: unknown): Promise<void> {
  const { session, tenant } = await requirePermission("shop:design");
  const id = z.uuid().safeParse(pageId);
  if (!id.success) redirect(EDITOR_PATH);
  await withTenant(db, tenant.tenantId, async (tx) => {
    const design = await getDesign(tx);
    const page = await getContentPage(tx, id.data);
    if (!design || !page) return;
    const base = design.draft ?? design.live;
    const text = newSection("text", "text-1");
    text.settings = { title: "", text: page.body.slice(0, TEXT_SECTION_MAX) };
    const templates = await withPage(tx, base.templates, page.id, [text]);
    if (templates)
      await saveDraft(tx, design.shopId, { ...base, templates }, { by: session.user.name });
  });
  redirect(`${EDITOR_PATH}?seite=${id.data}`);
}

/** Abschnitte einer Landingpage entfernen – sie zeigt wieder ihren Text (nach Veröffentlichen) */
export async function revertPageAction(pageId: unknown): Promise<void> {
  const { session, tenant } = await requirePermission("shop:design");
  const id = z.uuid().safeParse(pageId);
  if (!id.success) redirect(EDITOR_PATH);
  await withTenant(db, tenant.tenantId, async (tx) => {
    const design = await getDesign(tx);
    if (!design) return;
    const base = design.draft ?? design.live;
    const templates = await withPage(tx, base.templates, id.data, null);
    if (templates)
      await saveDraft(tx, design.shopId, { ...base, templates }, { by: session.user.name });
  });
  redirect(`${EDITOR_PATH}?seite=${id.data}`);
}

const createSchema = z.string().trim().min(1, "Bitte einen Titel eingeben.").max(120);

/** Neue Landingpage: Inhaltsseite als Entwurf und eine Vorlage mit Banner und Textblock */
export async function createLandingPageAction(title: unknown): Promise<Result<object>> {
  const { session, tenant } = await requirePermission("shop:design");
  const parsed = createSchema.safeParse(title);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültig." };
  let pageId = "";
  try {
    await withTenant(db, tenant.tenantId, async (tx) => {
      const design = await getDesign(tx);
      if (!design) throw new ContentError("Kein Shop gefunden.");
      const page = await saveContentPage(tx, tenant.tenantId, {
        kind: "page",
        title: parsed.data,
        body: "",
        status: "draft",
      });
      pageId = page.id;
      const base = design.draft ?? design.live;
      const hero = newSection("hero", "hero-1");
      hero.settings = { ...hero.settings, title: parsed.data };
      const templates = await withPage(tx, base.templates, page.id, [
        hero,
        newSection("text", "text-1"),
      ]);
      if (Object.keys(templates?.pages ?? {}).length > MAX_PAGE_TEMPLATES)
        throw new ContentError(`Höchstens ${MAX_PAGE_TEMPLATES} Landingpages.`);
      await saveDraft(
        tx,
        design.shopId,
        { ...base, templates: templates! },
        { by: session.user.name },
      );
    });
  } catch (error) {
    if (error instanceof ContentError || error instanceof DesignError)
      return { ok: false, error: error.message };
    throw error;
  }
  redirect(`${EDITOR_PATH}?seite=${pageId}`);
}
