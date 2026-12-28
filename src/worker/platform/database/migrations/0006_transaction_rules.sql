CREATE TABLE `transaction_rule` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`text` text NOT NULL,
	`match_text` text NOT NULL,
	`category_id` text,
	`ignored_reason` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`,`user_id`) REFERENCES `category`(`id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "transaction_rule_category_or_reason_check" CHECK(("transaction_rule"."category_id" IS NULL) <> ("transaction_rule"."ignored_reason" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transaction_rule_userId_matchText_idx` ON `transaction_rule` (`user_id`,`match_text`);--> statement-breakpoint
CREATE UNIQUE INDEX `transaction_rule_id_userId_idx` ON `transaction_rule` (`id`,`user_id`);--> statement-breakpoint
CREATE TABLE `__new_transaction_correction` (
	`transaction_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`category_id` text,
	`ignored_reason` text,
	`source` text DEFAULT 'user' NOT NULL,
	`rule_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`transaction_id`,`user_id`) REFERENCES `bank_transaction`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`,`user_id`) REFERENCES `category`(`id`,`user_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rule_id`,`user_id`) REFERENCES `transaction_rule`(`id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "transaction_correction_category_or_reason_check" CHECK(("category_id" IS NULL OR "ignored_reason" IS NULL) AND ("category_id" IS NOT NULL OR "ignored_reason" IS NOT NULL OR "source" = 'user'))
);
--> statement-breakpoint
INSERT INTO `__new_transaction_correction`("transaction_id", "user_id", "category_id", "ignored_reason", "created_at", "updated_at") SELECT "transaction_id", "user_id", "category_id", "ignored_reason", "created_at", "updated_at" FROM `transaction_correction`;--> statement-breakpoint
DROP TABLE `transaction_correction`;--> statement-breakpoint
ALTER TABLE `__new_transaction_correction` RENAME TO `transaction_correction`;--> statement-breakpoint
CREATE INDEX `transaction_correction_userId_categoryId_idx` ON `transaction_correction` (`user_id`,`category_id`);--> statement-breakpoint
CREATE INDEX `transaction_correction_userId_ruleId_idx` ON `transaction_correction` (`user_id`,`rule_id`);--> statement-breakpoint
ALTER TABLE `bank_transaction` ADD `match_text` text DEFAULT '' NOT NULL;--> statement-breakpoint
-- The rows that already exist, from `search_text`, which is already in lower case and without accents. In steps,
-- because one expression with all the marks overflows the parser of SQLite.
UPDATE `bank_transaction` SET `match_text` = replace(replace(replace(replace(replace(replace(replace(replace(search_text, '!', ' '), '"', ' '), '#', ' '), '$', ' '), '%', ' '), '&', ' '), '''', ' '), '(', ' ');--> statement-breakpoint
UPDATE `bank_transaction` SET `match_text` = replace(replace(replace(replace(replace(replace(replace(replace(match_text, ')', ' '), '*', ' '), '+', ' '), ',', ' '), '-', ' '), '.', ' '), '/', ' '), ':', ' ');--> statement-breakpoint
UPDATE `bank_transaction` SET `match_text` = replace(replace(replace(replace(replace(replace(replace(replace(match_text, ';', ' '), '<', ' '), '=', ' '), '>', ' '), '?', ' '), '@', ' '), '[', ' '), '\', ' ');--> statement-breakpoint
UPDATE `bank_transaction` SET `match_text` = replace(replace(replace(replace(replace(replace(replace(replace(match_text, ']', ' '), '^', ' '), '_', ' '), '`', ' '), '{', ' '), '|', ' '), '}', ' '), '~', ' ');--> statement-breakpoint
UPDATE `bank_transaction` SET `match_text` = replace(replace(replace(replace(replace(replace(replace(replace(match_text, char(9), ' '), char(10), ' '), char(13), ' '), char(160), ' '), char(183), ' '), char(8211), ' '), char(8212), ' '), char(8216), ' ');--> statement-breakpoint
UPDATE `bank_transaction` SET `match_text` = replace(replace(replace(replace(match_text, char(8217), ' '), char(8220), ' '), char(8221), ' '), char(8226), ' ');--> statement-breakpoint
UPDATE `bank_transaction` SET `match_text` = trim(replace(replace(replace(`match_text`, ' ', '<>'), '><', ''), '<>', ' '));
