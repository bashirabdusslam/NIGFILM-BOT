// ======================================================
// NIGFILM FILM CATEGORIES (admin managed)
// ======================================================
// Categories shown as chips on the web/app home screen.
// A film belongs to a category when its `category` text equals the
// category name, or contains one of the category's keywords
// (so older films saved as "Indian" still show under "India Fassara").

const DEFAULT_CATEGORIES = [
  { name: "Hausa", keywords: "hausa" },
  { name: "India Fassara", keywords: "india,indian" },
  { name: "American", keywords: "american,america" },
  { name: "Series", keywords: "series" },
];

const MAX_NAME = 40;
const MAX_KEYWORDS = 200;

function cleanName(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function cleanKeywords(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .filter((item, index, list) => list.indexOf(item) === index)
    .join(",");
}

function publicCategory(row) {
  return {
    id: row.id,
    name: row.name,
    keywords: row.keywords,
    sortOrder: row.sortOrder,
  };
}

export function registerCategories({ app, prisma, requireAdmin }) {
  const table = prisma.filmCategory;
  let ready = null;

  // The table is created here as well as in the Prisma migration, so the
  // feature works even if the host does not run `prisma migrate deploy`.
  const ensureTable = () => {
    ready ||= (async () => {
      const existing = await prisma.$queryRawUnsafe(
        `SELECT to_regclass('public."FilmCategory"') IS NOT NULL AS "exists"`
      );
      const existed = Boolean(existing?.[0]?.exists);

      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "FilmCategory" (
        "id" SERIAL NOT NULL,
        "name" TEXT NOT NULL,
        "keywords" TEXT NOT NULL DEFAULT '',
        "sortOrder" INTEGER NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "FilmCategory_pkey" PRIMARY KEY ("id")
      )`);
      await prisma.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS "FilmCategory_name_key" ON "FilmCategory"("name")`
      );

      // Seed the original four categories only the first time.
      if (!existed && (await table.count()) === 0) {
        await table.createMany({
          data: DEFAULT_CATEGORIES.map((item, index) => ({
            ...item,
            sortOrder: index + 1,
          })),
          skipDuplicates: true,
        });
      }
    })().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  };

  const list = async () => {
    await ensureTable();
    return table.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  };

  const route = (handler) => async (req, res) => {
    try {
      return await handler(req, res);
    } catch (error) {
      if (error?.code === "P2002") {
        return res.status(409).json({ success: false, message: "Akwai category mai wannan suna." });
      }
      if (error?.code === "P2025") {
        return res.status(404).json({ success: false, message: "Ba a samu category ba." });
      }
      console.error("CATEGORIES ERROR:", error?.code || error?.name);
      return res.status(500).json({ success: false, message: "An samu matsala wajen categories." });
    }
  };

  const validName = (name, res) => {
    if (!name || name.length > MAX_NAME) {
      res.status(400).json({ success: false, message: `Sunan category ya kasance haruffa 1-${MAX_NAME}.` });
      return false;
    }
    if (name.toLowerCase() === "all") {
      res.status(400).json({ success: false, message: "Ba za a yi amfani da sunan \"All\" ba." });
      return false;
    }
    return true;
  };

  // Public list for every user.
  app.get("/api/categories", route(async (req, res) => {
    res.set("Cache-Control", "public, max-age=60");
    const rows = await list();
    return res.json({ success: true, categories: rows.map(publicCategory) });
  }));

  // Admin list with how many films use each exact name.
  app.get("/api/admin/categories", requireAdmin, route(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const [rows, counts] = await Promise.all([
      list(),
      prisma.film.groupBy({ by: ["category"], _count: { _all: true } }),
    ]);
    const byName = new Map();
    for (const item of counts) {
      const key = String(item.category || "").trim().toLowerCase();
      byName.set(key, (byName.get(key) || 0) + item._count._all);
    }
    return res.json({
      success: true,
      categories: rows.map((row) => ({
        ...publicCategory(row),
        filmCount: byName.get(row.name.toLowerCase()) || 0,
      })),
    });
  }));

  app.post("/api/admin/categories", requireAdmin, route(async (req, res) => {
    await ensureTable();
    const name = cleanName(req.body?.name);
    if (!validName(name, res)) return undefined;
    const keywords = cleanKeywords(req.body?.keywords).slice(0, MAX_KEYWORDS);
    const last = await table.findFirst({ orderBy: { sortOrder: "desc" } });
    const created = await table.create({
      data: { name, keywords, sortOrder: (last?.sortOrder || 0) + 1 },
    });
    return res.status(201).json({ success: true, category: publicCategory(created) });
  }));

  // Reorder: body { ids: [3, 1, 2, ...] }.
  app.put("/api/admin/categories/order", requireAdmin, route(async (req, res) => {
    await ensureTable();
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
    if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      return res.status(400).json({ success: false, message: "Jerin categories bai dace ba." });
    }
    await prisma.$transaction(
      ids.map((id, index) => table.update({ where: { id }, data: { sortOrder: index + 1 } }))
    );
    const rows = await list();
    return res.json({ success: true, categories: rows.map(publicCategory) });
  }));

  // Rename / change keywords. With renameFilms=true, films saved under the
  // old name are moved to the new name too.
  app.put("/api/admin/categories/:id", requireAdmin, route(async (req, res) => {
    await ensureTable();
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Category ID bai dace ba." });
    }
    const current = await table.findUnique({ where: { id } });
    if (!current) return res.status(404).json({ success: false, message: "Ba a samu category ba." });

    const data = {};
    if (req.body?.name !== undefined) {
      const name = cleanName(req.body.name);
      if (!validName(name, res)) return undefined;
      data.name = name;
    }
    if (req.body?.keywords !== undefined) {
      data.keywords = cleanKeywords(req.body.keywords).slice(0, MAX_KEYWORDS);
    }

    let movedFilms = 0;
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.filmCategory.update({ where: { id }, data });
      if (req.body?.renameFilms === true && data.name && data.name !== current.name) {
        const result = await tx.film.updateMany({
          where: { category: { equals: current.name, mode: "insensitive" } },
          data: { category: data.name },
        });
        movedFilms = result.count;
      }
      return row;
    });
    return res.json({ success: true, category: publicCategory(updated), movedFilms });
  }));

  // Deleting a category only removes the chip; films keep their category
  // text and still appear under "All" and in search.
  app.delete("/api/admin/categories/:id", requireAdmin, route(async (req, res) => {
    await ensureTable();
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Category ID bai dace ba." });
    }
    await table.delete({ where: { id } });
    return res.json({ success: true });
  }));

  // Prepare the table at start-up; failures are retried on the next request.
  ensureTable().catch((error) => {
    console.error("CATEGORIES TABLE SETUP ERROR:", error?.code || error?.name);
  });
}
