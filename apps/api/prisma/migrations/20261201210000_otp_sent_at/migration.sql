-- The resend cooldown runs from when the code was sent; a wrong guess bumps updated_at, so it can't use that
ALTER TABLE "otp_codes" ADD COLUMN "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
