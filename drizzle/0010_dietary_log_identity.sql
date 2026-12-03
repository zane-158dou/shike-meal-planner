CREATE TABLE `dietary_log_tombstones` (
	`account_id` text NOT NULL,
	`id` text NOT NULL,
	PRIMARY KEY(`account_id`, `id`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `__new_dietary_logs` (
	`account_id` text NOT NULL,
	`id` text NOT NULL,
	`log_date` text NOT NULL,
	`meal` text NOT NULL,
	`version` integer NOT NULL,
	`payload` text NOT NULL,
	`result` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `id`),
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- 0009 had no id. Assign a UUID to every row without rewriting saved nutrition.
-- Preserve rowids as well, since account export cursors use them for pagination.
INSERT INTO __new_dietary_logs(rowid,account_id,id,log_date,meal,version,payload,result,updated_at)
SELECT rowid,account_id,
  lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||
    '-'||substr('89ab',1+(random() & 3),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
  log_date,meal,version,payload,result,updated_at FROM dietary_logs;
--> statement-breakpoint
DROP TABLE `dietary_logs`;--> statement-breakpoint
ALTER TABLE `__new_dietary_logs` RENAME TO `dietary_logs`;--> statement-breakpoint
CREATE UNIQUE INDEX `dietary_logs_main_slot` ON `dietary_logs` (`account_id`,`log_date`,`meal`) WHERE "dietary_logs"."meal" <> '加餐';--> statement-breakpoint
CREATE INDEX `dietary_logs_by_date` ON `dietary_logs` (`account_id`,`log_date`);