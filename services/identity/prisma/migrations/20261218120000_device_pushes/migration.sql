-- The two pushes identity sends (ADR 0068): a device's UI language, the packs it holds, and where
-- each area stood at its last pack-update push.
ALTER TABLE "devices" ADD COLUMN "ui_locale" VARCHAR(16);

CREATE TABLE "device_packs" (
    "device_id" UUID NOT NULL,
    "area_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_packs_pkey" PRIMARY KEY ("device_id","area_id")
);

CREATE INDEX "device_packs_area_id_idx" ON "device_packs"("area_id");

ALTER TABLE "device_packs" ADD CONSTRAINT "device_packs_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "area_pack_pushes" (
    "area_id" UUID NOT NULL,
    "map_pack_version" INTEGER,
    "content_version" BIGINT NOT NULL,
    "pushed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "area_pack_pushes_pkey" PRIMARY KEY ("area_id")
);
