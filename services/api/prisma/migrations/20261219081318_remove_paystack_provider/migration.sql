-- Card payments use Monnify only (no Paystack). Bank transfers stay POS.
-- AlterEnum
BEGIN;
CREATE TYPE "PaymentProvider_new" AS ENUM ('MONNIFY', 'POS');
ALTER TABLE "Payment" ALTER COLUMN "provider" TYPE "PaymentProvider_new" USING ("provider"::text::"PaymentProvider_new");
ALTER TYPE "PaymentProvider" RENAME TO "PaymentProvider_old";
ALTER TYPE "PaymentProvider_new" RENAME TO "PaymentProvider";
DROP TYPE "public"."PaymentProvider_old";
COMMIT;

