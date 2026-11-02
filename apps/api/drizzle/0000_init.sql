CREATE TYPE "public"."store" AS ENUM('ANDROID', 'IOS');--> statement-breakpoint
CREATE TABLE "app_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"field" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"description" text NOT NULL,
	"icon_url" text,
	"screenshots" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"version" text,
	"rating" double precision,
	"rating_count" integer,
	"installs" text,
	"min_installs" bigint,
	"price" double precision,
	"genre" text,
	"release_notes" text,
	"store_updated_at" timestamp with time zone,
	"content_hash" text NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "apps" (
	"id" text PRIMARY KEY NOT NULL,
	"store" "store" NOT NULL,
	"store_id" text NOT NULL,
	"bundle_id" text,
	"country" text DEFAULT 'ca' NOT NULL,
	"name" text NOT NULL,
	"developer" text,
	"icon_url" text,
	"is_own" boolean DEFAULT false NOT NULL,
	"competitor_of_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keyword_metrics" (
	"id" text PRIMARY KEY NOT NULL,
	"keyword_id" text NOT NULL,
	"popularity" integer NOT NULL,
	"difficulty" integer NOT NULL,
	"result_count" integer NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "keywords" (
	"id" text PRIMARY KEY NOT NULL,
	"term" text NOT NULL,
	"store" "store" NOT NULL,
	"country" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rank_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"keyword_id" text NOT NULL,
	"rank" integer,
	"depth" integer NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scraper_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"store" "store" NOT NULL,
	"operation" text NOT NULL,
	"ok" boolean NOT NULL,
	"suspicious" boolean DEFAULT false NOT NULL,
	"duration_ms" integer NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracked_keywords" (
	"app_id" text NOT NULL,
	"keyword_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tracked_keywords_app_id_keyword_id_pk" PRIMARY KEY("app_id","keyword_id")
);
--> statement-breakpoint
ALTER TABLE "app_changes" ADD CONSTRAINT "app_changes_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_snapshots" ADD CONSTRAINT "app_snapshots_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_competitor_of_id_apps_id_fk" FOREIGN KEY ("competitor_of_id") REFERENCES "public"."apps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "keyword_metrics" ADD CONSTRAINT "keyword_metrics_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_snapshots" ADD CONSTRAINT "rank_snapshots_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_snapshots" ADD CONSTRAINT "rank_snapshots_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_keywords" ADD CONSTRAINT "tracked_keywords_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracked_keywords" ADD CONSTRAINT "tracked_keywords_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_changes_app_detected_idx" ON "app_changes" USING btree ("app_id","detected_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "app_changes_detected_idx" ON "app_changes" USING btree ("detected_at");--> statement-breakpoint
CREATE INDEX "app_snapshots_app_captured_idx" ON "app_snapshots" USING btree ("app_id","captured_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "apps_store_store_id_country_uq" ON "apps" USING btree ("store","store_id","country");--> statement-breakpoint
CREATE INDEX "keyword_metrics_kw_captured_idx" ON "keyword_metrics" USING btree ("keyword_id","captured_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "keywords_term_store_country_uq" ON "keywords" USING btree ("term","store","country");--> statement-breakpoint
CREATE INDEX "rank_snapshots_app_kw_checked_idx" ON "rank_snapshots" USING btree ("app_id","keyword_id","checked_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "rank_snapshots_kw_checked_idx" ON "rank_snapshots" USING btree ("keyword_id","checked_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "scraper_calls_store_op_created_idx" ON "scraper_calls" USING btree ("store","operation","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "scraper_calls_created_idx" ON "scraper_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "tracked_keywords_keyword_idx" ON "tracked_keywords" USING btree ("keyword_id");