-- Film comments. IF NOT EXISTS: the server also creates this table at start-up.
CREATE TABLE IF NOT EXISTS "FilmComment" (
    "id" SERIAL NOT NULL,
    "filmId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "authorName" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FilmComment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "FilmComment_filmId_id_idx" ON "FilmComment"("filmId", "id");
CREATE INDEX IF NOT EXISTS "FilmComment_userId_idx" ON "FilmComment"("userId");
