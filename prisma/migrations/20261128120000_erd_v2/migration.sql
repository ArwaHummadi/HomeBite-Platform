-- ERD v2 (2026-11-26 and 2026-11-28): one migration that keeps and converts the existing data.
--   1. delivery trips removed
--   2. first_name + last_name instead of full_name (four account tables)
--   3. admin_id names (refund, wallet_transaction, platform_setting)
--   4. payment status "failed"
--   5. refund without order_id / purchase_id
--   6. rating = one row per side (rated_side), linked to the order only
--   7. featured subscription requires a payment
--   8. new columns driver.logged_out_at and meal.daily_quantity

-- 4. payment status failed (nothing in this migration uses the new value)
ALTER TYPE "PaymentStatus" ADD VALUE 'failed';

-- 1. trips
ALTER TABLE "order" DROP CONSTRAINT "order_trip_id_fkey";
ALTER TABLE "order" DROP COLUMN "trip_id";
DROP TABLE "delivery_trip";
DROP TYPE "TripStatus";
DELETE FROM "platform_setting" WHERE "setting_key" IN ('max_orders_per_trip', 'trip_distance_range_km');

-- 2. names. First word = first name, the rest = last name. A single word is used for both.
ALTER TABLE "customer" ADD COLUMN "first_name" TEXT, ADD COLUMN "last_name" TEXT;
ALTER TABLE "admin" ADD COLUMN "first_name" TEXT, ADD COLUMN "last_name" TEXT;
ALTER TABLE "home_cook" ADD COLUMN "first_name" TEXT, ADD COLUMN "last_name" TEXT;
ALTER TABLE "driver" ADD COLUMN "first_name" TEXT, ADD COLUMN "last_name" TEXT;

UPDATE "customer" SET
  "first_name" = split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1),
  "last_name" = COALESCE(NULLIF(btrim(substr(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), length(split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1)) + 1)), ''), split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1));
UPDATE "admin" SET
  "first_name" = split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1),
  "last_name" = COALESCE(NULLIF(btrim(substr(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), length(split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1)) + 1)), ''), split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1));
UPDATE "home_cook" SET
  "first_name" = split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1),
  "last_name" = COALESCE(NULLIF(btrim(substr(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), length(split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1)) + 1)), ''), split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1));
UPDATE "driver" SET
  "first_name" = split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1),
  "last_name" = COALESCE(NULLIF(btrim(substr(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), length(split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1)) + 1)), ''), split_part(btrim(regexp_replace("full_name", '\s+', ' ', 'g')), ' ', 1));

ALTER TABLE "customer" ALTER COLUMN "first_name" SET NOT NULL, ALTER COLUMN "last_name" SET NOT NULL, DROP COLUMN "full_name";
ALTER TABLE "admin" ALTER COLUMN "first_name" SET NOT NULL, ALTER COLUMN "last_name" SET NOT NULL, DROP COLUMN "full_name";
ALTER TABLE "home_cook" ALTER COLUMN "first_name" SET NOT NULL, ALTER COLUMN "last_name" SET NOT NULL, DROP COLUMN "full_name";
ALTER TABLE "driver" ALTER COLUMN "first_name" SET NOT NULL, ALTER COLUMN "last_name" SET NOT NULL, DROP COLUMN "full_name";

-- 3. admin_id names (rename keeps the data and the foreign keys)
ALTER TABLE "refund" RENAME COLUMN "approved_by" TO "admin_id";
ALTER TABLE "refund" RENAME CONSTRAINT "refund_approved_by_fkey" TO "refund_admin_id_fkey";
ALTER TABLE "wallet_transaction" RENAME COLUMN "created_by" TO "admin_id";
ALTER TABLE "wallet_transaction" RENAME CONSTRAINT "wallet_transaction_created_by_fkey" TO "wallet_transaction_admin_id_fkey";
ALTER TABLE "platform_setting" RENAME COLUMN "updated_by" TO "admin_id";
ALTER TABLE "platform_setting" RENAME CONSTRAINT "platform_setting_updated_by_fkey" TO "platform_setting_admin_id_fkey";

-- 5. refund: the order and the package purchase are known from the payment (and the order item)
ALTER TABLE "refund" DROP CONSTRAINT "refund_order_id_fkey";
ALTER TABLE "refund" DROP CONSTRAINT "refund_purchase_id_fkey";
ALTER TABLE "refund" DROP COLUMN "order_id", DROP COLUMN "purchase_id";

-- 6. rating: one row per side
CREATE TYPE "RatedSide" AS ENUM ('cook', 'driver');
ALTER TABLE "rating" ADD COLUMN "rated_side" "RatedSide";
UPDATE "rating" SET "rated_side" = CASE WHEN "cook_id" IS NOT NULL THEN 'cook'::"RatedSide" ELSE 'driver'::"RatedSide" END;
ALTER TABLE "rating" ALTER COLUMN "rated_side" SET NOT NULL;
DROP INDEX "rating_order_id_cook_id_key";
DROP INDEX "rating_order_id_driver_id_key";
ALTER TABLE "rating" DROP CONSTRAINT "rating_customer_id_fkey";
ALTER TABLE "rating" DROP CONSTRAINT "rating_cook_id_fkey";
ALTER TABLE "rating" DROP CONSTRAINT "rating_driver_id_fkey";
ALTER TABLE "rating" DROP COLUMN "customer_id", DROP COLUMN "cook_id", DROP COLUMN "driver_id";
CREATE UNIQUE INDEX "rating_order_id_rated_side_key" ON "rating"("order_id", "rated_side");

-- 7. featured subscription always has its payment. Rows without one (free ads made by an
-- administrator) get a cash payment of 0, marked paid, so the rule holds.
DO $$
DECLARE r RECORD; pid INTEGER;
BEGIN
  FOR r IN SELECT "featured_id", "created_at" FROM "featured_subscription" WHERE "payment_id" IS NULL LOOP
    INSERT INTO "payment" ("amount", "method", "status", "paid_at", "created_at")
    VALUES (0, 'cash', 'paid', r."created_at", r."created_at") RETURNING "payment_id" INTO pid;
    UPDATE "featured_subscription" SET "payment_id" = pid WHERE "featured_id" = r."featured_id";
  END LOOP;
END $$;
ALTER TABLE "featured_subscription" DROP CONSTRAINT "featured_subscription_payment_id_fkey";
ALTER TABLE "featured_subscription" ALTER COLUMN "payment_id" SET NOT NULL;
ALTER TABLE "featured_subscription" ADD CONSTRAINT "featured_subscription_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payment"("payment_id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "featured_subscription_payment_id_key" ON "featured_subscription"("payment_id");

-- 8. new columns
ALTER TABLE "driver" ADD COLUMN "logged_out_at" TIMESTAMP(3);
ALTER TABLE "meal" ADD COLUMN "daily_quantity" INTEGER;
