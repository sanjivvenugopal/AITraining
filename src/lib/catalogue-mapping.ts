// Shared between the live catalogue sync (catalogue.ts) and the one-off
// snapshot importer (prisma/import-catalog.ts) so both map the source
// furniture data into this app's Product shape the same way.

export type SourceProduct = {
  item_id: string;
  product_name: string;
  price: number;
  category: string;
  colours?: string[] | null;
  width?: number | null;
  depth?: number | null;
  height?: number | null;
};

// The source has no picture field this app can use — this app deliberately
// shows an emoji + colour swatch instead of real photos (see the note in
// schema.prisma). Each source category maps to a stand-in style here.
export const CATEGORY_STYLE: Record<string, { emoji: string; accent: string }> = {
  "Bar furniture": { emoji: "🍸", accent: "from-amber-100 to-orange-200" },
  Beds: { emoji: "🛏️", accent: "from-indigo-100 to-violet-200" },
  "Bookcases & shelving units": {
    emoji: "📚",
    accent: "from-yellow-100 to-amber-200",
  },
  "Cabinets & cupboards": { emoji: "🗄️", accent: "from-sky-100 to-blue-200" },
  "Café furniture": { emoji: "☕", accent: "from-orange-100 to-amber-200" },
  Chairs: { emoji: "🪑", accent: "from-rose-100 to-rose-200" },
  "Chests of drawers & drawer units": {
    emoji: "🗃️",
    accent: "from-orange-100 to-red-200",
  },
  "Children's furniture": {
    emoji: "🧸",
    accent: "from-pink-100 to-fuchsia-200",
  },
  "Nursery furniture": { emoji: "🍼", accent: "from-blue-100 to-cyan-200" },
  "Outdoor furniture": { emoji: "🌳", accent: "from-lime-100 to-emerald-200" },
  "Room dividers": { emoji: "🖼️", accent: "from-slate-100 to-slate-300" },
  "Sideboards, buffets & console tables": {
    emoji: "🗄️",
    accent: "from-purple-100 to-fuchsia-200",
  },
  "Sofas & armchairs": { emoji: "🛋️", accent: "from-amber-100 to-rose-200" },
  "TV & media furniture": { emoji: "📺", accent: "from-slate-100 to-gray-300" },
  "Tables & desks": { emoji: "🍽️", accent: "from-emerald-100 to-teal-200" },
  Trolleys: { emoji: "🛒", accent: "from-teal-100 to-cyan-200" },
  Wardrobes: { emoji: "🚪", accent: "from-violet-100 to-purple-200" },
};
export const DEFAULT_STYLE = { emoji: "🪵", accent: "from-stone-100 to-stone-300" };

/** The source has no description field, so build a short one from what it does have. */
export function buildDescription(doc: SourceProduct): string {
  const bits: string[] = [];
  if (doc.colours?.length) {
    bits.push(`Available in ${doc.colours.join(" and ")}.`);
  }
  const dims = [
    doc.width ? `${doc.width}W` : null,
    doc.depth ? `${doc.depth}D` : null,
    doc.height ? `${doc.height}H` : null,
  ].filter((part): part is string => part !== null);
  if (dims.length) bits.push(`Approx. ${dims.join(" × ")} cm.`);
  return bits.length ? bits.join(" ") : `${doc.category} from the catalogue.`;
}

export function toProduct(doc: SourceProduct) {
  const style = CATEGORY_STYLE[doc.category] ?? DEFAULT_STYLE;
  return {
    id: doc.item_id,
    name: doc.product_name,
    description: buildDescription(doc),
    category: doc.category,
    // Source prices carry no currency code; they're reused as-is and shown
    // through this app's existing AUD formatter (src/lib/money.ts) rather
    // than converted, since exact currency accuracy isn't the point of a
    // demo catalogue.
    priceCents: Math.round(doc.price * 100),
    emoji: style.emoji,
    accent: style.accent,
    inStock: true,
  };
}
