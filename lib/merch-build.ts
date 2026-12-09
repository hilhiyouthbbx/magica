// "Design your own" merch: the buyer picks a logo, a garment (hoodie / long sleeve / short sleeve),
// a garment color and a size. Colors and sizes come from the blank-garment inventory rows, so this file
// works out each row's garment type and color from its label. Shared by the store and the checkout.

export type BuildType = "hoodie" | "long" | "short";

export const BUILD_TYPES: { key: BuildType; label: string }[] = [
  { key: "hoodie", label: "Hoodie" },
  { key: "long",   label: "Long Sleeve" },
  { key: "short",  label: "Short Sleeve" },
];

export interface BuildLogo { id: string; name: string; imageUrl: string; hidden?: boolean; scale?: number /* size on the shirt, 1 = normal */ }
export interface BuildSettings { enabled: boolean; hoodiePrice: number; longPrice: number; shortPrice: number; logos: BuildLogo[] }

export const DEFAULT_BUILD: BuildSettings = { enabled: true, hoodiePrice: 30, longPrice: 25, shortPrice: 20, logos: [] };

export function rowType(label: string): BuildType | null {
  if (/hood/i.test(label)) return "hoodie";
  if (/long/i.test(label)) return "long";
  if (/short|tee|t-?shirt/i.test(label)) return "short";
  return null;
}

/** "Royal Blue - Long Sleeve Shirt" -> "Royal Blue", "White Hoodies" -> "White". */
export function rowColor(label: string): string {
  const c = label
    .replace(/hoodies?|long[\s-]*sleeves?|short[\s-]*sleeves?|t-?shirts?|tees?|shirts?/gi, " ")
    .replace(/[-\u2013\u2014]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return c || label;
}

const HEX: [RegExp, string][] = [
  [/heather\s*blue/i, "#6b8ec2"], [/royal/i, "#1f45b8"], [/navy/i, "#14233f"], [/light\s*(gr[ae]y)/i, "#cfd3d8"],
  [/dark\s*(gr[ae]y)|charcoal/i, "#454b55"], [/gr[ae]y|ash|heather/i, "#9aa0a8"], [/blue/i, "#2d5fd1"],
  [/white/i, "#f6f7f9"], [/black/i, "#15181d"], [/red/i, "#d42a2a"], [/maroon|cardinal/i, "#7d1d2b"],
  [/green/i, "#1f7a4a"], [/gold|yellow/i, "#e9b52b"], [/orange/i, "#e8741f"], [/purple/i, "#5b3a9b"], [/pink/i, "#e58bb0"],
];
export function colorHex(name: string): string {
  for (const [re, hex] of HEX) if (re.test(name)) return hex;
  return "#9aa0a8";
}

export function buildPrice(b: BuildSettings, t: BuildType): number {
  return t === "hoodie" ? b.hoodiePrice : t === "long" ? b.longPrice : b.shortPrice;
}

export const buildProductId = (logoId: string, t: BuildType) => `build:${logoId}:${t}`;
export function parseBuildId(id: string): { logoId: string; type: BuildType } | null {
  const m = /^build:(.+):(hoodie|long|short)$/.exec(id);
  return m ? { logoId: m[1], type: m[2] as BuildType } : null;
}
