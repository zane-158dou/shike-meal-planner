CREATE TABLE `weekly_compute_usage` (
	`account_id` text NOT NULL,
	`request_id` text NOT NULL,
	`slot_count` integer NOT NULL,
	`started_at` integer NOT NULL,
	`lease_until` integer NOT NULL,
	`finished_at` integer,
	`status` text NOT NULL,
	`report_digest` text,
	PRIMARY KEY(`account_id`, `request_id`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "weekly_slot_count" CHECK("weekly_compute_usage"."slot_count" BETWEEN 7 AND 21),
	CONSTRAINT "weekly_compute_state" CHECK(("weekly_compute_usage"."finished_at" IS NULL AND "weekly_compute_usage"."status"='running') OR ("weekly_compute_usage"."finished_at" IS NOT NULL AND "weekly_compute_usage"."status" IN ('ok','failed','cancelled','timeout')))
);
--> statement-breakpoint
CREATE INDEX `weekly_account_time` ON `weekly_compute_usage` (`account_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `weekly_account_receipt` ON `weekly_compute_usage` (`account_id`,`report_digest`);--> statement-breakpoint
CREATE INDEX `weekly_live_leases` ON `weekly_compute_usage` (`status`,`lease_until`);