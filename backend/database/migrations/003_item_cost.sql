-- Snapshot unit cost onto invoice items at sale time so item-level profit
-- stays correct even when a product's cost_price changes later.
USE clinic_db;

ALTER TABLE invoice_items
  ADD COLUMN unit_cost DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER unit_price;

-- Backfill existing product lines from the current product cost (best available).
UPDATE invoice_items ii
JOIN products p ON p.id = ii.product_id
SET ii.unit_cost = p.cost_price
WHERE ii.item_type = 'product';
