CREATE TABLE "activity_days" (
	"user_id" text NOT NULL,
	"day" text NOT NULL,
	"verses_read" integer DEFAULT 0 NOT NULL,
	"japa" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "activity_days_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "activity_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "journey_progress" (
	"user_id" text NOT NULL,
	"journey_id" text NOT NULL,
	"days_done" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journey_progress_user_id_journey_id_pk" PRIMARY KEY("user_id","journey_id")
);
--> statement-breakpoint
ALTER TABLE "journey_progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "journeys" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"icon" text NOT NULL,
	"color" text NOT NULL,
	"is_plus" boolean DEFAULT false NOT NULL,
	"days" jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "journeys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reflections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"verse_id" text,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reflections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sandhya" (
	"user_id" text NOT NULL,
	"day" text NOT NULL,
	"slot" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sandhya_user_id_day_slot_pk" PRIMARY KEY("user_id","day","slot")
);
--> statement-breakpoint
ALTER TABLE "sandhya" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "saved_verses" (
	"user_id" text NOT NULL,
	"verse_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_verses_user_id_verse_id_pk" PRIMARY KEY("user_id","verse_id")
);
--> statement-breakpoint
ALTER TABLE "saved_verses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text,
	"password_hash" text,
	"is_guest" boolean DEFAULT true NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"mood" text DEFAULT 'cinta' NOT NULL,
	"deity" text DEFAULT 'shiva' NOT NULL,
	"goal" integer DEFAULT 7 NOT NULL,
	"show_translit" boolean DEFAULT true NOT NULL,
	"sanskrit_size" integer DEFAULT 30 NOT NULL,
	"daily_limit" integer DEFAULT 0 NOT NULL,
	"sandhya_ask" boolean DEFAULT true NOT NULL,
	"feed_filter" text DEFAULT 'foryou' NOT NULL,
	"onboarded" boolean DEFAULT false NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"japa_count" integer DEFAULT 0 NOT NULL,
	"plan" text DEFAULT 'free' NOT NULL,
	"plus_until" timestamp with time zone,
	"trial_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "verse_views" (
	"user_id" text NOT NULL,
	"verse_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verse_views_user_id_verse_id_pk" PRIMARY KEY("user_id","verse_id")
);
--> statement-breakpoint
ALTER TABLE "verse_views" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "verses" (
	"id" text PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"sanskrit" text NOT NULL,
	"translit" text NOT NULL,
	"english" text NOT NULL,
	"source" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"moods" jsonb NOT NULL,
	"words" jsonb,
	"is_name" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "verses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "activity_days" ADD CONSTRAINT "activity_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journey_progress" ADD CONSTRAINT "journey_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journey_progress" ADD CONSTRAINT "journey_progress_journey_id_journeys_id_fk" FOREIGN KEY ("journey_id") REFERENCES "public"."journeys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reflections" ADD CONSTRAINT "reflections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reflections" ADD CONSTRAINT "reflections_verse_id_verses_id_fk" FOREIGN KEY ("verse_id") REFERENCES "public"."verses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sandhya" ADD CONSTRAINT "sandhya_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_verses" ADD CONSTRAINT "saved_verses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_verses" ADD CONSTRAINT "saved_verses_verse_id_verses_id_fk" FOREIGN KEY ("verse_id") REFERENCES "public"."verses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verse_views" ADD CONSTRAINT "verse_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verse_views" ADD CONSTRAINT "verse_views_verse_id_verses_id_fk" FOREIGN KEY ("verse_id") REFERENCES "public"."verses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reflections_user_idx" ON "reflections" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verses_category_idx" ON "verses" USING btree ("category");