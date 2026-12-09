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
  // Older servers send plain names (["Hausa", ...]); newer ones send objects.
  const clean = list
    .map((item) => (typeof item === "string" ? { name: item } : item))
    .filter((item) => item && typeof item.name === "string" && item.name.trim())
    .map((item) => ({
      id: item.id ?? item.name.trim(),
      name: item.name.trim(),
      keywords: String(item.keywords ?? item.name.trim().toLowerCase()),
    }));
  // An empty list would hide every chip, so keep the defaults instead.
  return clean.length ? clean : null;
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
  if (value === "all") return "grid";
  if (value.includes("series") || value.includes("season") || value.includes("episode")) return "tv";
  if (value.includes("india") || value.includes("fassara") || value.includes("bollywood")) return "languages";
  if (value.includes("america") || value.includes("english") || value.includes("hollywood")) return "globe";
  if (value.includes("drama") || value.includes("comedy") || value.includes("dariya")) return "drama";
  if (value.includes("new") || value.includes("sabo") || value.includes("trending") || value.includes("hot")) return "flame";
  if (value.includes("hausa") || value.includes("kannywood") || value.includes("mega")) return "clapper";
  return "film";
}
