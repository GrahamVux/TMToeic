CREATE TABLE IF NOT EXISTS "user_pet_inventory" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "item_id" text NOT NULL,
  "quantity" integer NOT NULL DEFAULT 0,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "item_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_pets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "species_id" text NOT NULL,
  "nickname" text,
  "level" integer NOT NULL DEFAULT 1,
  "xp" integer NOT NULL DEFAULT 0,
  "stage" integer NOT NULL DEFAULT 1,
  "is_active" boolean NOT NULL DEFAULT false,
  "equipped_skin_id" text NOT NULL DEFAULT 'none',
  "hatched_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_pets_user_species_uq" ON "user_pets" ("user_id", "species_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_pets_one_active_uq" ON "user_pets" ("user_id") WHERE "is_active" = true;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_pet_incubators" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "slot_index" integer NOT NULL,
  "egg_id" text NOT NULL,
  "required_points" integer NOT NULL,
  "started_at" timestamp with time zone NOT NULL DEFAULT now(),
  "bonus_points" integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_pet_incubators_slot_uq" ON "user_pet_incubators" ("user_id", "slot_index");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_pet_skins" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "skin_id" text NOT NULL,
  "unlocked_at" timestamp with time zone NOT NULL DEFAULT now(),
  "expires_at" timestamp with time zone,
  PRIMARY KEY ("user_id", "skin_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_pet_quest_claims" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "quest_id" text NOT NULL,
  "cycle_key" text NOT NULL,
  "claimed_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "quest_id", "cycle_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_pet_shop_purchases" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "item_id" text NOT NULL,
  "week_key" text NOT NULL,
  "quantity" integer NOT NULL DEFAULT 0,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "item_id", "week_key")
);
