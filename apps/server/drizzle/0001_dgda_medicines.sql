ALTER TABLE "generics" ADD COLUMN "components" jsonb;--> statement-breakpoint
ALTER TABLE "medicines" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "medicines" ADD COLUMN "dar_number" text;--> statement-breakpoint
ALTER TABLE "medicines" ADD COLUMN "generic_text" text;--> statement-breakpoint
CREATE UNIQUE INDEX "medicines_code_uq" ON "medicines" USING btree ("code");