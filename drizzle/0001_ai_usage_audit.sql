ALTER TABLE `ai_usage` ADD `plan_id` text;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `operation` text;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `provider_model` text;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `latency_ms` integer;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `estimated_cost_cny_e8` integer;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `pricing_version` text;--> statement-breakpoint
CREATE INDEX `ai_usage_plan_idx` ON `ai_usage` (`plan_id`);