import { listStorefrontProducts, withTenant } from "@wawisys/db";
import { productGridSection, settingsOf } from "@wawisys/db/sections";
import { Latest } from "@/components/home/sections";
import { db } from "@/lib/db";
import { newestProducts, shopCategories } from "./data";
import type { Renderer } from "./types";

/**
 * Artikel-Auswahl (W3): die neuesten, aus einer Kategorie oder von Hand gewählt. Gewählte Artikel,
 * die es nicht mehr gibt oder die gerade nicht sichtbar sind, fallen still weg.
 */
export const renderProductGrid: Renderer<"product-grid"> = async (
  section,
  { front, base, member, priority },
) => {
  const s = settingsOf(productGridSection, section);
  const tenantId = front.shop.tenantId;
  let link: { href: string; label: string } | null = {
    href: `${base}/alle`,
    label: "Alle Artikel",
  };
  let products;
  if (s.source === "auswahl") {
    products = await withTenant(db, tenantId, (tx) =>
      listStorefrontProducts(tx, { ids: s.products, member, limit: s.products.length }),
    );
    link = null;
  } else if (s.source === "kategorie") {
    const cat = (await shopCategories(tenantId, member)).find((c) => c.id === s.category);
    if (!cat) return null;
    products = await withTenant(db, tenantId, (tx) =>
      listStorefrontProducts(tx, { categoryId: cat.id, member, limit: s.count }),
    );
    link = { href: `${base}/kategorie/${cat.slug}`, label: `Alle aus ${cat.name}` };
  } else {
    products = await newestProducts(tenantId, member, s.count);
  }
  if (products.length === 0) return null;
  return (
    <Latest
      title={s.title}
      link={s.showLink ? link : null}
      products={products}
      layout={front.theme.homeLayout}
      base={base}
      eager={priority ? 2 : 0}
    />
  );
};
