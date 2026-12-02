CREATE TABLE `provider_erasure_queue` (
	`issuer` text NOT NULL,
	`subject` text NOT NULL,
	`requested_at` text NOT NULL,
	PRIMARY KEY(`issuer`, `subject`)
);
--> statement-breakpoint
CREATE TABLE `meal_tombstones` (
	`account_id` text NOT NULL,
	`id` text NOT NULL,
	`deleted_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `id`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
