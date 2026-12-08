/*
 * Abschnitte mit Artikeln (Phase W, W3): Auswahl über die Felder product(s) und category.
 */

import { THEME_LIMITS } from "../theme-limits.js";
import { category, products, range, select, text, toggle } from "./fields.js";
import { defineSection } from "./registry.js";

export const PRODUCT_SOURCES = {
  neu: "Neueste Artikel",
  kategorie: "Aus einer Kategorie",
  auswahl: "Eigene Auswahl",
} as const;

export const MAX_PICKED_PRODUCTS = 24;

export const productGridSection = defineSection({
  type: "product-grid",
  label: "Artikel-Auswahl",
  group: "produkte",
  description: "Artikel als Raster: die neuesten, aus einer Kategorie oder von Hand gewählt.",
  wide: false,
  media: true,
  settings: {
    title: text({
      label: "Überschrift",
      max: THEME_LIMITS.textTitle,
      default: "Unsere Empfehlungen",
    }),
    source: select({ label: "Welche Artikel", options: PRODUCT_SOURCES, default: "neu" }),
    category: category({ label: "Kategorie", help: "Bei „Aus einer Kategorie“" }),
    products: products({
      label: "Artikel",
      max: MAX_PICKED_PRODUCTS,
      help: "Bei „Eigene Auswahl“, in dieser Reihenfolge",
    }),
    count: range({ label: "Anzahl Artikel", min: 2, max: MAX_PICKED_PRODUCTS, default: 8 }),
    showLink: toggle({ label: "Link „Alle ansehen“", default: true }),
  },
});
