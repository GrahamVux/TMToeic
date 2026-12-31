CREATE TABLE IF NOT EXISTS "site_theme_presets" (
  "id" text PRIMARY KEY NOT NULL,
  "label" text NOT NULL,
  "image_data" bytea NOT NULL,
  "image_mime" text DEFAULT 'image/webp' NOT NULL,
  "image_version" text NOT NULL,
  "theme_primary" text NOT NULL,
  "theme_primary_soft" text NOT NULL,
  "theme_paper" text NOT NULL,
  "theme_button" text NOT NULL,
  "scrim_pct" integer DEFAULT 72 NOT NULL,
  "preferred_mode" text DEFAULT 'light' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_theme_presets" ENABLE ROW LEVEL SECURITY;
