CREATE TABLE "signups" (
	"email" text PRIMARY KEY NOT NULL,
	"machine" text,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "signups_token_unique" UNIQUE("token")
);
