-- Admin-managed film categories.
-- IF NOT EXISTS: the server also creates this table at start-up.
CREATE TABLE IF NOT EXISTS "FilmCategory" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "keywords" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FilmCategory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FilmCategory_name_key" ON "FilmCategory"("name");

INSERT INTO "FilmCategory" ("name", "keywords", "sortOrder") VALUES
    ('Hausa', 'hausa', 1),
    ('India Fassara', 'india,indian', 2),
    ('American', 'american,america', 3),
    ('Series', 'series', 4)
ON CONFLICT ("name") DO NOTHING;
