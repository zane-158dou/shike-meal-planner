CREATE TABLE `auth_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`issuer` text NOT NULL,
	`subject` text NOT NULL,
	`email` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`membership` text DEFAULT 'free' NOT NULL,
	CONSTRAINT "auth_role" CHECK("auth_accounts"."role" in ('user','admin')),
	CONSTRAINT "auth_membership" CHECK("auth_accounts"."membership" in ('free','plus'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_identity_idx` ON `auth_accounts` (`issuer`,`subject`);--> statement-breakpoint
CREATE TABLE `auth_rate` (
	`bucket` text PRIMARY KEY NOT NULL,
	`hits` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `auth_rate_expiry_idx` ON `auth_rate` (`expires_at`);--> statement-breakpoint
CREATE TABLE `auth_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `auth_session_expiry_idx` ON `auth_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `auth_session_account_idx` ON `auth_sessions` (`account_id`);