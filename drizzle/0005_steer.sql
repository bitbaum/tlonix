CREATE TABLE "computer_wishes" (
	"id" text PRIMARY KEY NOT NULL,
	"computer_id" text NOT NULL,
	"what" text NOT NULL,
	"value" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"taken_at" timestamp with time zone,
	"answer" text
);
--> statement-breakpoint
ALTER TABLE "computers" ADD COLUMN "allows" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "computers" ADD COLUMN "listening_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "computer_wishes" ADD CONSTRAINT "computer_wishes_computer_id_computers_id_fk" FOREIGN KEY ("computer_id") REFERENCES "public"."computers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "computer_wishes_computer_idx" ON "computer_wishes" USING btree ("computer_id","asked_at");