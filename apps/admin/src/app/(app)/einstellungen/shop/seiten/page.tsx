import type { Metadata } from "next";
import {
  designImages,
  getDesign,
  homeSections,
  listCategories,
  menuContent,
  withTenant,
} from "@wawisys/db";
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
    return {
      design,
      images: await designImages(tx, design.shopId, 60),
      categories: await listCategories(tx),
      content: await menuContent(tx),
    };
  });
  if (!data) return <PageHeader title="Seiten gestalten" />;
  const theme = data.design.draft ?? data.design.live;
  const { categories, content } = data;
  const links = [
    { label: "Startseite", href: "/" },
    { label: "Alle Artikel", href: "/alle" },
    ...categories.map((c) => ({ label: `Kategorie: ${c.name}`, href: `/kategorie/${c.slug}` })),
    ...content.pages.map((p) => ({ label: `Seite: ${p.title}`, href: `/seite/${p.slug}` })),
    ...(content.posts.length > 0 ? [{ label: "Blog", href: "/blog" }] : []),
    ...content.posts.map((p) => ({ label: `Beitrag: ${p.title}`, href: `/blog/${p.slug}` })),
  ];
  return (
    <PageEditor
      initial={homeSections(theme)}
      data={{
        images: data.images.map((i) => ({
          id: i.id,
          label: i.label,
          url: `/media/${i.image.basePath}-${pickWidth(i.image, 320)}.webp`,
        })),
        categories: categories.map((c) => ({ id: c.id, name: c.name })),
        links,
      }}
    />
  );
}
