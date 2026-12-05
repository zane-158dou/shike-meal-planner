ALTER TABLE `weekly_compute_usage` ADD `usage_pool` text DEFAULT 'plus' NOT NULL;--> statement-breakpoint
CREATE INDEX `weekly_attempt_time` ON `weekly_compute_usage` (`started_at`);--> statement-breakpoint
CREATE INDEX `weekly_pool_attempt_time` ON `weekly_compute_usage` (`usage_pool`,`started_at`);