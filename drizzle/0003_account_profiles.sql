CREATE TABLE `account_profiles` (
	`account_id` text PRIMARY KEY NOT NULL,
	`nickname` text DEFAULT '' NOT NULL,
	`dietary` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `nutrition_snapshots` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`account_id` text NOT NULL,
	`created_at` text NOT NULL,
	`formula_version` text NOT NULL,
	`input` text NOT NULL,
	`result` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `nutrition_snapshots_id_unique` ON `nutrition_snapshots` (`id`);--> statement-breakpoint
CREATE INDEX `nutrition_history_idx` ON `nutrition_snapshots` (`account_id`,`seq`);