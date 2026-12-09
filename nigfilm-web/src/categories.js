// Film categories shown as chips on the home screen.
// The live list comes from the server (/api/categories), managed by the
// admin under Profile → Categories. These defaults are used until it loads,
// or if the server is unreachable / not yet updated.

export const DEFAULT_CATEGORIES = [
  { id: "hausa", name: "Hausa", keywords: "hausa" },
  { id: "india", name: "India Fassara", keywords: "india,indian" },
  { id: "american", name: "American", keywords: "american,america" },
  { id: "series", name: "Series", keywords: "series" },
];

export function normalizeCategories(list) {
  if (!Array.isArray(list)) return null;
  const clean = list
    .filter((item) => item && typeof item.name === "string" && item.name.trim())
    .map((item) => ({
      id: item.id ?? item.name,
      name: item.name.trim(),
      keywords: String(item.keywords || ""),
    }));
  return clean;
}

// A film is in a category when its category text equals the category name
// or contains one of the category's keywords.
export function filmMatchesCategory(film, category) {
  if (!category) return true;
  const value = String(film?.category || "").trim().toLowerCase();
  if (!value) return false;
  if (value === category.name.trim().toLowerCase()) return true;
  return String(category.keywords || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .some((keyword) => value.includes(keyword));
}

// Picks an icon for a category name, so admin-created categories get a sensible icon.
export function categoryIconName(name = "") {
  const value = String(name).toLowerCase();
  if (value === "all") return "flame";
  if (value.includes("series")) return "tv";
  if (value.includes("hausa")) return "clapper";
  if (value.includes("india") || value.includes("fassara")) return "languages";
  if (value.includes("america") || value.includes("english") || value.includes("hollywood")) return "globe";
  return "film";
}
