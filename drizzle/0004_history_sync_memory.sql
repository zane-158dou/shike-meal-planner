CREATE TABLE `account_imports` (
	`account_id` text NOT NULL,
	`digest` text NOT NULL,
	`status` text NOT NULL,
	`archive` text,
	`created_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `digest`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `cloud_favorites` (
	`account_id` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`payload` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `id`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `favorites_order` ON `cloud_favorites` (`account_id`,`updated_at`,`id`);--> statement-breakpoint
CREATE TABLE `food_memory` (
	`account_id` text NOT NULL,
	`ingredient` text NOT NULL,
	`positive` integer DEFAULT 0 NOT NULL,
	`negative` integer DEFAULT 0 NOT NULL,
	`swaps` integer DEFAULT 0 NOT NULL,
	`confirmed` text,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `ingredient`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `meal_history` (
	`account_id` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`method` text NOT NULL,
	`mode` text NOT NULL,
	`version` integer NOT NULL,
	`starred` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `id`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `meal_history_order` ON `meal_history` (`account_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `meal_versions` (
	`account_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`version` integer NOT NULL,
	`snapshot` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `plan_id`, `version`),
	FOREIGN KEY (`account_id`,`plan_id`) REFERENCES `meal_history`(`account_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `account_memory_settings` (
	`account_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `account_id` text REFERENCES auth_accounts(id) ON DELETE SET NULL;