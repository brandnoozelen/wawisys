/*
 * Abschnitte und Blöcke (Phase W): Beschreibung ohne React. Admin (Formular), Shop (Darstellung),
 * MCP und die Prüfung beim Speichern lesen dieselbe Beschreibung. Ein Abschnitt, der hier nicht
 * steht, kann weder gewählt noch gezeigt werden.
 */

import type { Fields } from "./fields.js";

export interface BlockDef<S extends Fields = Fields> {
  label: string;
  settings: S;
}

export interface SectionDef<
  T extends string = string,
  S extends Fields = Fields,
  B extends Record<string, BlockDef> = Record<string, BlockDef>,
> {
  /** Schlüssel im Code, englisch, kebab-case */
  type: T;
  /** Name im Editor */
  label: string;
  /** Gruppe in der Auswahl „Abschnitt hinzufügen“ */
  group: SectionGroup;
  description: string;
  settings: S;
  blocks: B;
  /** Höchstzahl Blöcke (0 = keine Blöcke) */
  maxBlocks: number;
  /** Volle Breite statt im Inhaltsbereich */
  wide: boolean;
  /** Kann Bilder zeigen – der erste solche Abschnitt einer Seite lädt sie sofort (LCP) */
  media: boolean;
  /** Blöcke, mit denen der Abschnitt beim Hinzufügen startet */
  presetBlocks?: { type: string; settings?: Record<string, unknown> }[];
}

export const SECTION_GROUPS = {
  banner: "Banner",
  produkte: "Produkte",
  inhalt: "Text und Bild",
  vertrauen: "Vertrauen",
} as const;
export type SectionGroup = keyof typeof SECTION_GROUPS;

export const defineSection = <
  T extends string,
  S extends Fields,
  B extends Record<string, BlockDef> = Record<never, BlockDef>,
>(
  def: Omit<SectionDef<T, S, B>, "blocks" | "maxBlocks" | "presetBlocks"> & {
    blocks?: B;
    maxBlocks?: number;
    presetBlocks?: { type: keyof B & string; settings?: Record<string, unknown> }[];
  },
): SectionDef<T, S, B> => ({
  ...def,
  blocks: def.blocks ?? ({} as B),
  maxBlocks: def.blocks ? (def.maxBlocks ?? 50) : 0,
});

export const defineBlock = <S extends Fields>(def: BlockDef<S>): BlockDef<S> => def;
