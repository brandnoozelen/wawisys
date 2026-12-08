import { z } from "zod";
import {
  resolveTemplate,
  templateImages,
  TEMPLATE_LIMITS,
  type Place,
  type SectionInstance,
} from "@wawisys/db/sections";

/*
 * Eingabe des Seiten-Editors (Phase W) prüfen: Form mit Zod, Inhalt mit der Registry
 * (resolveTemplate). Bilder nur aus dem Theme-Ordner der eigenen Firma – ein Pfad aus fremdem
 * Speicher würde sonst über den eigenen Shop ausgeliefert.
 */

/** Feste Vorlagen im Editor; Ort bestimmt, welche Abschnitte dort stehen dürfen */
export const FIXED_TARGETS = ["home", "header", "footer", "product", "category"] as const;
export type FixedTarget = (typeof FIXED_TARGETS)[number];
export const TARGET_PLACE: Record<FixedTarget, Place> = {
  home: "main",
  header: "header",
  footer: "footer",
  product: "main",
  category: "main",
};

export const pageSaveSchema = z.object({
  /** Vorlage (Startseite, Gruppen, Seitentypen) oder die ID einer Inhaltsseite (Landingpage) */
  target: z.union([z.enum(FIXED_TARGETS), z.uuid()]),
  sections: z
    .array(z.unknown())
    .max(TEMPLATE_LIMITS.sections, `Höchstens ${TEMPLATE_LIMITS.sections} Abschnitte je Seite.`),
  /** Stand des Entwurfs, den der Editor kennt („“ = es gab keinen) */
  stamp: z.string().max(40),
});

export type PageSaveInput = z.infer<typeof pageSaveSchema>;

export function checkTemplate(
  raw: unknown[],
  imageDir: string,
  place: Place = "main",
): { ok: true; sections: SectionInstance[] } | { ok: false; error: string } {
  const sections = resolveTemplate(raw, place) ?? [];
  const foreign = templateImages(sections).find((i) => !i.basePath.startsWith(`${imageDir}/`));
  if (foreign) return { ok: false, error: "Bilder bitte über „Bild wählen“ einfügen." };
  return { ok: true, sections };
}

/** Stand aus dem Editor → Datum für die Konfliktprüfung (null = es gab keinen Entwurf) */
export function stampDate(stamp: string): Date | null {
  const date = new Date(stamp);
  return stamp && !Number.isNaN(date.getTime()) ? date : null;
}
