-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryLandmark" TEXT,
ADD COLUMN     "deliveryZoneName" TEXT,
ADD COLUMN     "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Order_customerId_idempotencyKey_key" ON "Order"("customerId", "idempotencyKey");

