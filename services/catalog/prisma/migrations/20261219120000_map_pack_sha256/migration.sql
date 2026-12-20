-- rdm-spec C-14: pack_sha256, the whole pack's hash, which names its build and refuses a duplicate.
-- Existing rows are backfilled from their stored hashes: one line per object, `<path under the
-- build's prefix> <sha256>\n`, sorted by path (bytes). A style's stored hash is of its final text,
-- not the token form a new build hashes, so a rebuild of an existing pack registers anew; its
-- objects land under a new build id, and the old paths stay valid.
ALTER TABLE "map_packs" ADD COLUMN "pack_sha256" CHAR(64);

UPDATE "map_packs" AS mp
SET "pack_sha256" = encode(sha256(convert_to(lines.text, 'UTF8')), 'hex')
FROM (
  SELECT o.id,
         string_agg(substr(o.path, length(o.prefix) + 1) || ' ' || o.sha || E'\n', ''
                    ORDER BY substr(o.path, length(o.prefix) + 1) COLLATE "C") AS text
  FROM (
    SELECT m.id, substring(m.pmtiles_object_path FROM '^(maps/[^/]+/[^/]+/)') AS prefix,
           x.path, x.sha
    FROM "map_packs" AS m
    CROSS JOIN LATERAL (
      SELECT m.pmtiles_object_path AS path, m.pmtiles_sha256::text AS sha
      UNION ALL
      SELECT m.assets -> 'style' ->> 'path', m.assets -> 'style' ->> 'sha256'
      UNION ALL
      SELECT m.assets -> 'styleDark' ->> 'path', m.assets -> 'styleDark' ->> 'sha256'
      WHERE m.assets ? 'styleDark'
      UNION ALL
      SELECT f ->> 'path', f ->> 'sha256'
      FROM jsonb_array_elements(COALESCE(m.assets -> 'files', '[]'::jsonb)) AS f
    ) AS x
  ) AS o
  GROUP BY o.id
) AS lines
WHERE lines.id = mp.id;

ALTER TABLE "map_packs" ALTER COLUMN "pack_sha256" SET NOT NULL;
