-- Scaling hot-spot indexes (2026-12-29 audit). Idempotent.
CREATE INDEX IF NOT EXISTS seller_invoice_items_invoice_idx ON seller_invoice_items ("invoiceId");
CREATE INDEX IF NOT EXISTS seller_sale_items_sale_idx ON seller_sale_items ("saleId");
CREATE INDEX IF NOT EXISTS seller_sale_items_product_idx ON seller_sale_items ("productId");
CREATE INDEX IF NOT EXISTS seller_stock_moves_owner_product_idx ON seller_stock_moves ("ownerId", "productId");
CREATE INDEX IF NOT EXISTS seller_sales_invoice_idx ON seller_sales ("invoiceId");
CREATE INDEX IF NOT EXISTS seller_reminders_invoice_idx ON seller_reminders_log ("invoiceId");
CREATE INDEX IF NOT EXISTS seller_feedback_owner_idx ON seller_feedback ("ownerId");
CREATE INDEX IF NOT EXISTS seller_users_created_idx ON seller_users ("createdAt");
CREATE INDEX IF NOT EXISTS seller_users_last_seen_idx ON seller_users ("lastSeenAt");
CREATE TABLE IF NOT EXISTS seller_schema_meta (id INTEGER PRIMARY KEY, version INTEGER NOT NULL);
