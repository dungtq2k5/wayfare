-- rdm-spec C-12: a confirm claims its upload before making the variants, so a retry while the
-- first is still running answers 409 UPLOAD_IN_PROGRESS instead of doing the work twice. A claim
-- older than the variant step's deadline may be taken again.
ALTER TABLE "pending_uploads" ADD COLUMN "confirm_claimed_at" TIMESTAMPTZ(3);
