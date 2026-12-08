/*
 * Alle Abschnitte, die es gibt. Neuer Abschnitt: Beschreibung anlegen, hier eintragen und in der
 * Storefront einen Renderer ergänzen (RENDERERS ist über SectionType vollständig typisiert –
 * fehlt einer, schlägt der Typcheck fehl).
 */

import { categoriesSection, heroSection, latestSection, textSection, uspsSection } from "./core.js";

export const SECTION_TYPES = {
  hero: heroSection,
  usps: uspsSection,
  categories: categoriesSection,
  latest: latestSection,
  text: textSection,
} as const;

export type SectionType = keyof typeof SECTION_TYPES;
