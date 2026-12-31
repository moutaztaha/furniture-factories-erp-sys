-- Add version column to order_attachments and item_attachments if not exists
ALTER TABLE "order_attachments" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "item_attachments" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
