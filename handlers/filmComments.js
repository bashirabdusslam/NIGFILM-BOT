// ======================================================
// NIGFILM FILM COMMENTS (ra'ayoyin masu kallo)
// ======================================================
// Anyone can read a film's comments. Only a signed-in web/app user can
// post. A user can delete their own comment; an ADMIN can delete any.
// The table is created here (raw SQL) as well as in the Prisma migration,
// so it works even if the host does not run `prisma migrate deploy`.

import { queueCommentReplyPush } from "./pushNotifications.js";

const MAX_LEN = 500;
const PAGE = 20;

const cleanText = (value) =>
  String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_LEN);

const shortName = (fullName) => {
  const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Mai kallo";
  const first = parts[0].slice(0, 24);
  return parts[1] ? `${first} ${parts[1][0].toUpperCase()}.` : first;
};

export function registerFilmComments({ app, prisma, requireWebUser, notifyReply = queueCommentReplyPush }) {
  let ready = null;
  const ensureTable = () => {
    ready ||= (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "NfFilmComment" (
        "id" SERIAL NOT NULL,
        "filmId" INTEGER NOT NULL,
        "userId" INTEGER NOT NULL,
        "authorName" TEXT NOT NULL DEFAULT '',
        "body" TEXT NOT NULL,
        "parentId" INTEGER,
        "replyToName" TEXT NOT NULL DEFAULT '',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "NfFilmComment_pkey" PRIMARY KEY ("id")
      )`);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "NfFilmComment_filmId_id_idx" ON "NfFilmComment"("filmId", "id")`
      );
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "NfFilmComment_userId_idx" ON "NfFilmComment"("userId")`
      );
      await prisma.$executeRawUnsafe(`ALTER TABLE "NfFilmComment" ADD COLUMN IF NOT EXISTS "parentId" INTEGER`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "NfFilmComment" ADD COLUMN IF NOT EXISTS "replyToName" TEXT NOT NULL DEFAULT ''`);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "NfFilmComment_parentId_idx" ON "NfFilmComment"("parentId")`
      );
    })().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  };

  const route = (label, handler) => async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      return await handler(req, res);
    } catch (error) {
      console.error(`${label} ERROR:`, error?.code || error?.name, String(error?.meta?.message || error?.message || "").slice(-400));
      return res.status(500).json({ success: false, message: "An samu matsala wajen comments." });
    }
  };

  const positiveId = (value) => {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 && n <= 2147483647 ? n : null;
  };

  // Optional sign-in: lets the list mark the viewer's own comments.
  const optionalUser = (req, res, next) =>
    req.headers.authorization ? requireWebUser(req, res, next) : next();

  // Simple flood guard: one comment per user every 15 seconds.
  const lastPost = new Map();

  app.get("/api/films/:id/comments", optionalUser, route("FILM COMMENTS LIST", async (req, res) => {
    const filmId = positiveId(req.params.id);
    if (!filmId) return res.status(400).json({ success: false, message: "ID na film bai dace ba." });
    await ensureTable();
    const before = positiveId(req.query.before);
    // Top-level comments, newest first, one page at a time.
    const rows = before
      ? await prisma.$queryRaw`
          SELECT "id", "userId", "authorName", "body", "createdAt" FROM "NfFilmComment"
          WHERE "filmId" = ${filmId} AND "parentId" IS NULL AND "id" < ${before}
          ORDER BY "id" DESC LIMIT ${PAGE + 1}`
      : await prisma.$queryRaw`
          SELECT "id", "userId", "authorName", "body", "createdAt" FROM "NfFilmComment"
          WHERE "filmId" = ${filmId} AND "parentId" IS NULL
          ORDER BY "id" DESC LIMIT ${PAGE + 1}`;
    const page = rows.slice(0, PAGE);
    const ids = page.map((row) => row.id);
    // Replies for this page, oldest first (a conversation reads top-down).
    const replies = ids.length
      ? await prisma.$queryRawUnsafe(
          `SELECT "id", "userId", "authorName", "body", "parentId", "replyToName", "createdAt"
           FROM "NfFilmComment" WHERE "parentId" = ANY($1::int[]) ORDER BY "id" ASC LIMIT 1000`,
          ids
        )
      : [];
    const countRows = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS "count" FROM "NfFilmComment" WHERE "filmId" = ${filmId}`;
    const viewer = req.webUser;
    const isAdmin = viewer?.role === "ADMIN";
    const shape = (row) => ({
      id: row.id,
      authorName: row.authorName || "Mai kallo",
      body: row.body,
      replyToName: row.replyToName || "",
      createdAt: row.createdAt,
      mine: Boolean(viewer && viewer.id === row.userId),
      canDelete: Boolean(viewer && (isAdmin || viewer.id === row.userId)),
    });
    return res.json({
      success: true,
      total: Number(countRows?.[0]?.count || 0),
      hasMore: rows.length > PAGE,
      comments: page.map((row) => ({
        ...shape(row),
        replies: replies.filter((r) => r.parentId === row.id).map(shape),
      })),
    });
  }));

  app.post("/api/films/:id/comments", requireWebUser, route("FILM COMMENT POST", async (req, res) => {
    const filmId = positiveId(req.params.id);
    if (!filmId) return res.status(400).json({ success: false, message: "ID na film bai dace ba." });
    const body = cleanText(req.body?.body);
    if (body.length < 2) return res.status(400).json({ success: false, message: "Rubuta ra'ayinka tukuna." });
    const user = req.webUser;
    const now = Date.now();
    if (now - (lastPost.get(user.id) || 0) < 15_000) {
      return res.status(429).json({ success: false, message: "Ka jira 'yan daƙiƙu kafin ka sake turawa." });
    }
    const film = await prisma.film.findUnique({ where: { id: filmId }, select: { id: true } });
    if (!film) return res.status(404).json({ success: false, message: "Ba a sami film ɗin ba." });
    await ensureTable();
    if (lastPost.size > 10000) lastPost.clear();
    lastPost.set(user.id, now);
    // A reply always hangs under the top-level comment (one level deep);
    // replying to a reply keeps the thread and tags that person's name.
    let parentId = null;
    let replyToName = "";
    let replyToUserId = null;
    const replyTo = positiveId(req.body?.replyTo);
    if (replyTo) {
      const target = (await prisma.$queryRaw`
        SELECT "id", "parentId", "authorName", "userId" FROM "NfFilmComment"
        WHERE "id" = ${replyTo} AND "filmId" = ${filmId}`)[0];
      if (!target) return res.status(404).json({ success: false, message: "Comment ɗin da kake amsawa ya goge." });
      parentId = target.parentId || target.id;
      replyToName = target.authorName || "";
      replyToUserId = target.userId ?? null;
    }
    const authorName = shortName(user.fullName);
    const rows = await prisma.$queryRaw`
      INSERT INTO "NfFilmComment" ("filmId", "userId", "authorName", "body", "parentId", "replyToName")
      VALUES (${filmId}, ${user.id}, ${authorName}, ${body}, ${parentId}, ${replyToName})
      RETURNING "id", "authorName", "body", "parentId", "replyToName", "createdAt"`;
    const row = rows[0];
    if (replyToUserId && Number(replyToUserId) !== Number(user.id)) {
      // Fire-and-forget: a push problem never fails the comment.
      Promise.resolve()
        .then(() => notifyReply({ prisma, filmId, commentId: row.id, recipientUserId: replyToUserId,
          replierUserId: user.id, replierName: authorName, body }))
        .catch(() => {});
    }
    return res.json({
      success: true,
      comment: { ...row, mine: true, canDelete: true, replies: [] },
    });
  }));

  app.delete("/api/films/:id/comments/:commentId", requireWebUser, route("FILM COMMENT DELETE", async (req, res) => {
    const commentId = positiveId(req.params.commentId);
    if (!commentId) return res.status(400).json({ success: false, message: "ID na comment bai dace ba." });
    await ensureTable();
    const user = req.webUser;
    const deleted = user.role === "ADMIN"
      ? await prisma.$executeRaw`DELETE FROM "NfFilmComment" WHERE "id" = ${commentId}`
      : await prisma.$executeRaw`DELETE FROM "NfFilmComment" WHERE "id" = ${commentId} AND "userId" = ${user.id}`;
    if (!deleted) return res.status(404).json({ success: false, message: "Ba a sami comment ɗin ba." });
    await prisma.$executeRaw`DELETE FROM "NfFilmComment" WHERE "parentId" = ${commentId}`;
    return res.json({ success: true });
  }));
}
