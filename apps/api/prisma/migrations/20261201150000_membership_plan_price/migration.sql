-- The plan's price when a membership began, so upgrade credit doesn't move when the plan is repriced
ALTER TABLE "user_memberships" ADD COLUMN "plan_price" DECIMAL(10,2);

-- A first purchase paid the plan price; an upgrade paid only the difference, so the plan's current price is the best known
UPDATE "user_memberships" m
SET "plan_price" = CASE WHEN m."previous_membership_id" IS NULL THEN m."price_paid" ELSE p."price" END
FROM "membership_plans" p
WHERE p."id" = m."plan_id";

ALTER TABLE "user_memberships" ALTER COLUMN "plan_price" SET NOT NULL;
