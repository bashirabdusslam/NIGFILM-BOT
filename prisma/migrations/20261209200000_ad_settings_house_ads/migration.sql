-- Admin ad settings + house ads ("My Ads").
-- IF NOT EXISTS: the server also creates these tables at start-up.
CREATE TABLE IF NOT EXISTS "AdSettings" (
    "id" INTEGER NOT NULL,
    "admobEnabled" BOOLEAN,
    "intervalMinutes" INTEGER,
    "sourceMode" TEXT,
    "updatedBy" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HouseAd" (
    "id" SERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "videoUrl" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "buttonLabel" TEXT NOT NULL DEFAULT '',
    "targetUrl" TEXT NOT NULL DEFAULT '',
    "minSeconds" INTEGER NOT NULL DEFAULT 15,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HouseAd_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "HouseAd_enabled_idx" ON "HouseAd"("enabled");
