CREATE TABLE "member_outcomes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_by" text NOT NULL,
	"company_id" uuid,
	"request_id" uuid NOT NULL,
	"title" text NOT NULL,
	"brief" text DEFAULT '' NOT NULL,
	"actions" jsonb NOT NULL,
	"assumptions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_outcomes_status" CHECK ("member_outcomes"."status" IN ('saved','in_progress','completed')),
	CONSTRAINT "member_outcomes_version" CHECK ("member_outcomes"."version" >= 1),
	CONSTRAINT "member_outcomes_actions" CHECK (jsonb_typeof("member_outcomes"."actions") = 'array' AND jsonb_array_length("member_outcomes"."actions") BETWEEN 1 AND 3)
);
--> statement-breakpoint
ALTER TABLE "member_outcomes" ADD CONSTRAINT "member_outcomes_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_outcomes" ADD CONSTRAINT "member_outcomes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_outcomes_creator_request" ON "member_outcomes" USING btree ("created_by","request_id");--> statement-breakpoint
CREATE INDEX "member_outcomes_creator_updated_idx" ON "member_outcomes" USING btree ("created_by","updated_at");--> statement-breakpoint
CREATE INDEX "member_outcomes_company_updated_idx" ON "member_outcomes" USING btree ("company_id","updated_at");