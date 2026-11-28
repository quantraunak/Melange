/**
 * The one list of creative categories (32_who_can_join.sql checks these ids).
 * "I make", "I'm looking for" and "Skills I want to build" all use it, and
 * so do project roles, so what people say about themselves lines up with
 * what projects ask for. Keep the ids in sync with mobile/src/lib/categories.ts.
 */
export const CATEGORIES = [
  { id: "film", label: "Film and video", short: "Film", hint: "directing, filming, editing, animation" },
  { id: "photo", label: "Photo", short: "Photo", hint: "photography, photo editing" },
  { id: "writing", label: "Writing", short: "Writing", hint: "poetry, scripts, songs, articles" },
  { id: "art", label: "Art and illustration", short: "Art", hint: "drawing, painting, digital art" },
  { id: "design", label: "Design", short: "Design", hint: "graphic, web and app, fashion, sets" },
  { id: "music", label: "Music and audio", short: "Music", hint: "singing, producing, DJing, sound" },
  { id: "acting", label: "Acting and performance", short: "Acting", hint: "theater, comedy, voice" },
  { id: "dance", label: "Dance", short: "Dance", hint: "" },
  { id: "modeling", label: "Modeling", short: "Modeling", hint: "" },
  { id: "styling", label: "Styling and beauty", short: "Styling", hint: "outfits, hair, makeup, costumes" },
  { id: "marketing", label: "Marketing and social media", short: "Marketing", hint: "content, branding, PR" },
  { id: "entrepreneurship", label: "Entrepreneurship", short: "Entrepreneurship", hint: "startups, small business" },
  { id: "other", label: "Other", short: "Other", hint: "type a few words" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];

const BY_ID = new Map<string, (typeof CATEGORIES)[number]>(CATEGORIES.map((c) => [c.id, c]));

export function isCategory(id: string): id is CategoryId {
  return BY_ID.has(id);
}

/** Who someone who makes X usually needs. A suggestion they can change. */
export const SUGGESTED_SEEKS: Partial<Record<CategoryId, CategoryId[]>> = {
  photo: ["modeling", "styling", "design"],
  modeling: ["photo", "film", "styling"],
  film: ["acting", "music", "writing"],
  acting: ["film", "writing", "photo"],
  writing: ["art", "film", "design"],
  music: ["film", "art", "dance"],
  entrepreneurship: ["design", "marketing", "photo"],
};

export function suggestSeeks(makes: string[]): CategoryId[] {
  const out: CategoryId[] = [];
  for (const m of makes) {
    for (const s of SUGGESTED_SEEKS[m as CategoryId] ?? []) {
      if (!makes.includes(s) && !out.includes(s)) out.push(s);
    }
  }
  return out;
}

/** "Photo · Styling", with Other shown as what they typed. */
export function shortList(ids: string[] | null | undefined, other?: string | null, sep = " · "): string {
  return (ids ?? [])
    .map((id) => (id === "other" ? other?.trim() || "Other" : BY_ID.get(id)?.short ?? id))
    .filter(Boolean)
    .join(sep);
}

/** "Modeling and Design", "Film, Music and Writing". */
export function andList(ids: string[] | null | undefined, other?: string | null): string {
  const words = shortList(ids, other, "|").split("|").filter(Boolean);
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export function categoryLabel(id: string, other?: string | null): string {
  if (id === "other") return other?.trim() || "Other";
  return BY_ID.get(id)?.label ?? id;
}

/** What profiles.role (read by older builds and a few lists) should say. */
export function roleFromMakes(makes: string[], other?: string | null): string {
  return shortList(makes.slice(0, 2), other) || "other";
}

/** Older posts and profiles name a specific role; this is its category. */
const ROLE_TO_CATEGORY: Record<string, CategoryId> = {
  photographer: "photo",
  "photo editor": "photo",
  model: "modeling",
  stylist: "styling",
  mua: "styling",
  hair: "styling",
  "makeup artist": "styling",
  "costume designer": "styling",
  videographer: "film",
  director: "film",
  dp: "film",
  editor: "film",
  animator: "film",
  producer: "film",
  actor: "acting",
  musician: "music",
  singer: "music",
  rapper: "music",
  dj: "music",
  dancer: "dance",
  choreographer: "dance",
  designer: "design",
  "set designer": "design",
  illustrator: "art",
  painter: "art",
  writer: "writing",
  poet: "writing",
};

/** A category id, an old role name, or a category's label or short name, as a category. */
export function toCategory(value: string): CategoryId {
  const v = value.trim().toLowerCase();
  if (isCategory(v)) return v;
  const byName = CATEGORIES.find((c) => c.label.toLowerCase() === v || c.short.toLowerCase() === v);
  if (byName) return byName.id;
  return ROLE_TO_CATEGORY[v] ?? "other";
}
