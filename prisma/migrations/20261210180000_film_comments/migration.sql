-- Film comments. IF NOT EXISTS: the server also creates this table at start-up.
CREATE TABLE IF NOT EXISTS "NfFilmComment" (
    "id" SERIAL NOT NULL,
    "filmId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "authorName" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NfFilmComment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "NfFilmComment_filmId_id_idx" ON "NfFilmComment"("filmId", "id");
CREATE INDEX IF NOT EXISTS "NfFilmComment_userId_idx" ON "NfFilmComment"("userId");
ALTER TABLE "NfFilmComment" ADD COLUMN IF NOT EXISTS "parentId" INTEGER;
ALTER TABLE "NfFilmComment" ADD COLUMN IF NOT EXISTS "replyToName" TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS "NfFilmComment_parentId_idx" ON "NfFilmComment"("parentId");
