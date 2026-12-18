CREATE TYPE "public"."channel" AS ENUM('email', 'sms');--> statement-breakpoint
CREATE TYPE "public"."sequence_status" AS ENUM('active', 'archived');--> statement-breakpoint
CREATE TABLE "sequence_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"channel" "channel" NOT NULL,
	"delay_minutes" integer NOT NULL,
	"subject" text,
	"body" text NOT NULL,
	CONSTRAINT "sequence_steps_delay_non_negative" CHECK ("sequence_steps"."delay_minutes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sequences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"status" "sequence_status" DEFAULT 'active' NOT NULL,
	"send_days" smallint[] NOT NULL,
	"send_start_minute" smallint NOT NULL,
	"send_end_minute" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sequences_send_window_valid" CHECK ("sequences"."send_start_minute" >= 0 and "sequences"."send_end_minute" <= 1440 and "sequences"."send_start_minute" < "sequences"."send_end_minute")
);
--> statement-breakpoint
ALTER TABLE "sequence_steps" ADD CONSTRAINT "sequence_steps_sequence_id_sequences_id_fk" FOREIGN KEY ("sequence_id") REFERENCES "public"."sequences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sequence_steps_position_key" ON "sequence_steps" USING btree ("sequence_id","position");