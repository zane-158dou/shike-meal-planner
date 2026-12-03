CREATE TABLE `map_api_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`provider` text NOT NULL,
	`api_method` text NOT NULL,
	`sku` text NOT NULL,
	`day` text NOT NULL,
	`month` text NOT NULL,
	`minute` integer NOT NULL,
	`principal` text NOT NULL,
	`guest_network` text,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	`lease_until` integer NOT NULL,
	`status` text NOT NULL,
	`billing_status` text NOT NULL,
	`latency_ms` integer,
	`request_count` integer NOT NULL,
	`estimated_cost_micros` integer NOT NULL,
	`currency` text NOT NULL,
	`pricing_version` text NOT NULL,
	`error_code` text,
	CONSTRAINT "map_usage_state" CHECK(("map_api_usage"."billing_status" = 'reserved' AND "map_api_usage"."status" = 'pending' AND "map_api_usage"."request_count" = 0) OR ("map_api_usage"."billing_status" = 'released' AND "map_api_usage"."status" = 'unsent' AND "map_api_usage"."request_count" = 0) OR ("map_api_usage"."billing_status" = 'exposed' AND "map_api_usage"."status" IN ('unknown','ok','failed') AND "map_api_usage"."request_count" = 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `map_api_usage_request_id_unique` ON `map_api_usage` (`request_id`);--> statement-breakpoint
CREATE INDEX `map_usage_day_method` ON `map_api_usage` (`day`,`api_method`);--> statement-breakpoint
CREATE INDEX `map_usage_minute` ON `map_api_usage` (`minute`);--> statement-breakpoint
CREATE INDEX `map_usage_principal` ON `map_api_usage` (`principal`,`day`);--> statement-breakpoint
CREATE INDEX `map_usage_network` ON `map_api_usage` (`guest_network`,`day`);