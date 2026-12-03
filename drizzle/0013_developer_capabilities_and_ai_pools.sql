CREATE TABLE `admin_audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_ref` text NOT NULL,
	`action` text NOT NULL,
	`target_ref` text NOT NULL,
	`reason` text NOT NULL,
	`before_state` text NOT NULL,
	`after_state` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `admin_audit_by_time` ON `admin_audit_logs` (`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `account_capability_grants` (
	`account_id` text NOT NULL,
	`capability` text NOT NULL,
	`starts_at` integer NOT NULL,
	`expires_at` integer,
	`revoked_at` integer,
	PRIMARY KEY(`account_id`, `capability`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "grant_kind" CHECK("account_capability_grants"."capability" IN ('developer_access','plus_testing_access')),
	CONSTRAINT "grant_window" CHECK("account_capability_grants"."expires_at" IS NULL OR "account_capability_grants"."expires_at">"account_capability_grants"."starts_at")
);
--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `usage_pool` text DEFAULT 'consumer' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `entitlement_source` text DEFAULT 'subscription' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_usage` ADD `quota_exempt` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `ai_usage_day_pool` ON `ai_usage` (`day`,`usage_pool`);