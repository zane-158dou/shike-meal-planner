CREATE TABLE `payment_events` (
	`provider` text NOT NULL,
	`event_id` text NOT NULL,
	`order_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`provider`, `event_id`),
	FOREIGN KEY (`order_id`) REFERENCES `payment_orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `payment_order_events` ON `payment_events` (`order_id`);--> statement-breakpoint
CREATE TABLE `payment_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider` text NOT NULL,
	`product_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`transaction_id` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "payment_amount" CHECK("payment_orders"."amount_minor" > 0),
	CONSTRAINT "payment_state" CHECK("payment_orders"."status" in ('created','pending','paid','failed','cancelled','expired','refunded'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_provider_transaction` ON `payment_orders` (`provider`,`transaction_id`);--> statement-breakpoint
CREATE INDEX `payment_account_orders` ON `payment_orders` (`account_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`account_id` text PRIMARY KEY NOT NULL,
	`tier` text NOT NULL,
	`status` text NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`source_order_id` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "subscription_window" CHECK("subscriptions"."ends_at" > "subscriptions"."starts_at"),
	CONSTRAINT "subscription_state" CHECK("subscriptions"."status" in ('free','trialing','active','expired','cancelled'))
);
--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `subscription_tier` text;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `quota_period` text;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `provider` text;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `billing_status` text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `reserved_tokens` integer;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `reserved_cost_e8` integer;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `lease_until` integer;--> statement-breakpoint
CREATE INDEX `ai_usage_account_period` ON `ai_usage` (`account_id`,`quota_period`,`billing_status`);--> statement-breakpoint
CREATE INDEX `ai_usage_leases` ON `ai_usage` (`billing_status`,`lease_until`);