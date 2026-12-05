CREATE TABLE `weight_records` (
	`account_id` text NOT NULL,
	`date` text NOT NULL,
	`value` real NOT NULL,
	`unit` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`revision` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `date`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "weight_bounds" CHECK("weight_records"."value">0 AND "weight_records"."value"<=1500),
	CONSTRAINT "weight_unit" CHECK("weight_records"."unit" IN ('kg','lb')),
	CONSTRAINT "weight_note" CHECK(length("weight_records"."note")<=200)
);
--> statement-breakpoint
CREATE INDEX meal_versions_insights_start ON meal_versions(account_id,json_extract(snapshot,'$.data.startDate'));