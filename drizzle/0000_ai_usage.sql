CREATE TABLE `ai_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`day` text NOT NULL,
	`started_at` text NOT NULL,
	`model` text NOT NULL,
	`status` text NOT NULL,
	`provider_id` text,
	`input_tokens` integer,
	`cache_hit_tokens` integer,
	`cache_miss_tokens` integer,
	`output_tokens` integer,
	`reasoning_tokens` integer,
	`total_tokens` integer,
	`off_peak_cny_e8` integer,
	`peak_cny_e8` integer
);
--> statement-breakpoint
CREATE INDEX `ai_usage_day_idx` ON `ai_usage` (`day`);