-- CreateIndex
CREATE UNIQUE INDEX "delivery_offer_order_id_driver_id_cycle_key" ON "delivery_offer"("order_id", "driver_id", "cycle");

-- CreateIndex
CREATE UNIQUE INDEX "driver_plate_number_key" ON "driver"("plate_number");

-- CreateIndex
CREATE INDEX "driver_location_order_id_recorded_at_idx" ON "driver_location"("order_id", "recorded_at");

