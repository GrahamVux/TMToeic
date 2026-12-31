ALTER TABLE "assignments" ALTER COLUMN "exam_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN IF NOT EXISTS "assignment_kind" text NOT NULL DEFAULT 'EXAM';
--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN IF NOT EXISTS "vocab_game_config" jsonb;
--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN IF NOT EXISTS "reward_config" jsonb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "assignment_vocab_submissions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "assignment_id" uuid NOT NULL REFERENCES "assignments"("id") ON DELETE cascade,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "game_kind" text NOT NULL,
  "score" integer NOT NULL,
  "total_items" integer NOT NULL,
  "reward_granted" boolean DEFAULT false NOT NULL,
  "reward_points_awarded" integer DEFAULT 0 NOT NULL,
  "reward_food_id" text,
  "reward_food_qty" integer DEFAULT 0 NOT NULL,
  "completed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "assignment_vocab_submissions_uq" ON "assignment_vocab_submissions" ("assignment_id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assignment_vocab_submissions_user_idx" ON "assignment_vocab_submissions" ("user_id");
--> statement-breakpoint
ALTER TABLE "assignment_vocab_submissions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pet_quest_definitions" (
  "id" text PRIMARY KEY NOT NULL,
  "is_builtin" boolean DEFAULT false NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "cycle" text NOT NULL,
  "metric" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "target" integer DEFAULT 1 NOT NULL,
  "unit_label" text DEFAULT 'lượt' NOT NULL,
  "rewards" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "reward_pet_xp" integer DEFAULT 0 NOT NULL,
  "reward_points" integer DEFAULT 0 NOT NULL,
  "starts_at" timestamp with time zone,
  "ends_at" timestamp with time zone,
  "sort_order" integer DEFAULT 100 NOT NULL,
  "created_by" uuid REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pet_quest_definitions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO "pet_quest_definitions" (
  "id", "is_builtin", "enabled", "cycle", "metric", "title", "description", "target", "unit_label", "rewards", "reward_pet_xp", "reward_points", "sort_order"
) VALUES
  (
    'daily-cards', true, true, 'DAILY', 'FLASHCARDS',
    'Ôn 10 thẻ Flashcard hôm nay',
    'Ôn từ vựng qua Flashcard để nhận thức ăn cho Pet.',
    10, 'thẻ', '[{"itemId":"food-common","quantity":2}]'::jsonb, 0, 0, 10
  ),
  (
    'daily-study', true, true, 'DAILY', 'STUDY_SESSIONS',
    'Hoàn thành 1 bài luyện hoặc game từ vựng',
    'Nộp 1 bài luyện đề (có làm bài) hoặc hoàn thành 1 ván game từ vựng hôm nay.',
    1, 'lượt', '[{"itemId":"food-rare","quantity":1},{"itemId":"egg-common","quantity":1}]'::jsonb, 0, 0, 20
  ),
  (
    'weekly-assignment', true, true, 'WEEKLY', 'ASSIGNMENTS',
    'Hoàn thành 1 Bài tập Thầy giao trong tuần',
    'Nộp ít nhất 1 bài tập giáo viên giao trong tuần này.',
    1, 'bài', '[{"itemId":"egg-rare","quantity":1},{"itemId":"food-rare","quantity":2}]'::jsonb, 0, 0, 30
  ),
  (
    'weekly-practice', true, true, 'WEEKLY', 'CORRECT_ANSWERS',
    'Trả lời đúng 30 câu hỏi trong tuần',
    'Tích lũy 30 câu đúng qua các bài luyện đề & bài tập tuần này.',
    30, 'câu đúng', '[{"itemId":"evo-stone","quantity":1},{"itemId":"food-epic","quantity":1}]'::jsonb, 0, 0, 40
  ),
  (
    'weekly-streak', true, true, 'WEEKLY', 'STUDY_DAYS',
    'Học đều đặn 5 ngày trong tuần',
    'Có hoạt động học tập ít nhất 5 ngày khác nhau trong tuần này.',
    5, 'ngày', '[{"itemId":"egg-epic","quantity":1},{"itemId":"evo-stone","quantity":1}]'::jsonb, 0, 0, 50
  )
ON CONFLICT ("id") DO NOTHING;
