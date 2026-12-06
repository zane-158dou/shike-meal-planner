CREATE TABLE `account_locales` (
	`account_id` text PRIMARY KEY NOT NULL,
	`locale` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "account_locale_supported" CHECK("account_locales"."locale" IN ('en','zh-CN'))
);
