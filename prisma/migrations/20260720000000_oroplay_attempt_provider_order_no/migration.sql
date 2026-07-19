ALTER TABLE "oroplay_transfer_attempts"
ADD COLUMN "providerOrderNo" VARCHAR(69);

CREATE UNIQUE INDEX "oroplay_attempt_provider_order_no_key"
ON "oroplay_transfer_attempts"("providerOrderNo");

CREATE OR REPLACE FUNCTION reject_oroplay_attempt_identity_mutation()
RETURNS trigger AS $$
BEGIN
  IF OLD."providerOrderNo" IS NOT NULL
     AND NEW."providerOrderNo" IS DISTINCT FROM OLD."providerOrderNo" THEN
    RAISE EXCEPTION 'oroplay attempt provider identity is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "oroplay_attempt_identity_immutable"
BEFORE UPDATE OF "providerOrderNo" ON "oroplay_transfer_attempts"
FOR EACH ROW EXECUTE FUNCTION reject_oroplay_attempt_identity_mutation();
