CREATE TABLE `procurement_active` (
	`source` text PRIMARY KEY NOT NULL,
	`dataset_version` text NOT NULL,
	FOREIGN KEY (`dataset_version`) REFERENCES `procurement_datasets`(`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `procurement_datasets` (
	`version` text PRIMARY KEY NOT NULL,
	`imported_at` text NOT NULL,
	`report` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `procurement_premises` (
	`dataset_version` text NOT NULL,
	`source` text NOT NULL,
	`country_code` text NOT NULL,
	`source_premise_code` integer NOT NULL,
	`raw_fields` text NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`brand_id` text,
	`address` text,
	`raw_premise_type` text NOT NULL,
	`normalized_category` text NOT NULL,
	`eligible` integer NOT NULL,
	`state` text,
	`district` text,
	`postcode` text,
	`quality_flags` text NOT NULL,
	PRIMARY KEY(`dataset_version`, `source`, `country_code`, `source_premise_code`),
	FOREIGN KEY (`dataset_version`) REFERENCES `procurement_datasets`(`version`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_premise_region` ON `procurement_premises` (`dataset_version`,`country_code`,`state`,`district`);--> statement-breakpoint
CREATE INDEX `idx_premise_brand` ON `procurement_premises` (`dataset_version`,`country_code`,`brand_id`);--> statement-breakpoint
CREATE INDEX `idx_premise_category` ON `procurement_premises` (`dataset_version`,`country_code`,`normalized_category`);