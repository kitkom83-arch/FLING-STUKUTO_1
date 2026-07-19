DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "oroplay_transfer_attempts" a
    JOIN "oroplay_transfer_orders" o ON o."id" = a."orderId"
    WHERE a."attemptNo" NOT BETWEEN 1 AND 100
       OR o."siteId" !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
       OR o."userId" !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
       OR o."operation" NOT IN ('deposit', 'withdraw')
       OR o."businessReference" !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
       OR o."amount" <= 0
       OR o."amount" > 9999999999999999.99
       OR o."currency" <> 'THB'
       OR o."approvalDigest" !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
  ) THEN
    RAISE EXCEPTION 'cannot derive canonical OroPlay attempt identity from invalid legacy data';
  END IF;
END;
$$;

CREATE TEMP TABLE "_oroplay_attempt_provider_order_no_backfill" ON COMMIT DROP AS
SELECT
  a."id",
  'oro4_' || encode(
    sha256(
      convert_to(
        'oro4-v1'
          || '|' || o."siteId"
          || '|' || o."userId"
          || '|' || o."operation"
          || '|' || o."businessReference"
          || '|' || to_char(o."amount", 'FM9999999999999990.00')
          || '|' || o."currency"
          || '|' || o."approvalDigest"
          || '|attempt:' || a."attemptNo"::text,
        'UTF8'
      )
    ),
    'hex'
  ) AS "providerOrderNo"
FROM "oroplay_transfer_attempts" a
JOIN "oroplay_transfer_orders" o ON o."id" = a."orderId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "_oroplay_attempt_provider_order_no_backfill"
    GROUP BY "providerOrderNo"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'canonical OroPlay attempt identity collision detected';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "oroplay_transfer_attempts" a
    JOIN "_oroplay_attempt_provider_order_no_backfill" b ON b."id" = a."id"
    WHERE a."providerOrderNo" IS NOT NULL
      AND a."providerOrderNo" IS DISTINCT FROM b."providerOrderNo"
  ) THEN
    RAISE EXCEPTION 'legacy OroPlay attempt identity differs from its canonical value';
  END IF;
END;
$$;

UPDATE "oroplay_transfer_attempts" a
SET "providerOrderNo" = b."providerOrderNo"
FROM "_oroplay_attempt_provider_order_no_backfill" b
WHERE a."id" = b."id"
  AND a."providerOrderNo" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "oroplay_attempt_provider_order_no_key"
ON "oroplay_transfer_attempts"("providerOrderNo");

ALTER TABLE "oroplay_transfer_attempts"
ALTER COLUMN "providerOrderNo" SET NOT NULL;
