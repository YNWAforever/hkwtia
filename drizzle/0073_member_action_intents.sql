CREATE TABLE "member_action_intents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"profile_id" text NOT NULL,
	"company_id" uuid,
	"kind" text NOT NULL,
	"target_id" text,
	"payload" jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	"source_version" integer,
	"origin" text NOT NULL,
	"conversation_id" uuid,
	"status" text NOT NULL,
	"failure_code" text,
	"expires_at" timestamp with time zone NOT NULL,
	"commit_request_id" uuid,
	"receipt" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_action_intents_kind" CHECK ("member_action_intents"."kind" IN ('supplement_response','support_request','save_outcome')),
	CONSTRAINT "member_action_intents_origin" CHECK ("member_action_intents"."origin" IN ('portal','concierge')),
	CONSTRAINT "member_action_intents_status" CHECK ("member_action_intents"."status" IN ('prepared','committing','committed','cancelled','failed')),
	CONSTRAINT "member_action_intents_claim" CHECK ("member_action_intents"."status" IN ('prepared','cancelled') OR "member_action_intents"."commit_request_id" IS NOT NULL),
	CONSTRAINT "member_action_intents_receipt" CHECK ("member_action_intents"."status" <> 'committed' OR "member_action_intents"."receipt" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "member_action_intents" ADD CONSTRAINT "member_action_intents_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_action_intents" ADD CONSTRAINT "member_action_intents_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_action_intents_commit_request" ON "member_action_intents" USING btree ("profile_id","commit_request_id");--> statement-breakpoint
CREATE INDEX "member_action_intents_profile_created_idx" ON "member_action_intents" USING btree ("profile_id","created_at");