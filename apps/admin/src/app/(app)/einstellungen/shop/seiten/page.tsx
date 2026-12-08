import type { Metadata } from "next";
import { designImages, getDesign, homeSections, withTenant } from "@wawisys/db";
import { pickWidth } from "@wawisys/media/srcset";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { PageEditor } from "./page-editor";

export const metadata: Metadata = { title: "Seiten gestalten" };

/** Seiten-Editor (Phase W): Startseite aus Abschnitten, Vorschau mit dem Entwurf */
export default async function PagesEditorPage() {
  const { tenant } = await requirePermission("shop:design");
  const data = await withTenant(db, tenant.tenantId, async (tx) => {
    const design = await getDesign(tx);
    if (!design) return null;
    return { design, images: await designImages(tx, design.shopId, 60) };
  });
  if (!data) return <PageHeader title="Seiten gestalten" />;
  const theme = data.design.draft ?? data.design.live;
  return (
    <PageEditor
      initial={homeSections(theme)}
      images={data.images.map((i) => ({
        id: i.id,
        label: i.label,
        url: `/media/${i.image.basePath}-${pickWidth(i.image, 320)}.webp`,
      }))}
    />
  );
}
