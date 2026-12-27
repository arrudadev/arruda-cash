CREATE TABLE `bank_transaction` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`account_id` text NOT NULL,
	`pluggy_transaction_id` text NOT NULL,
	`date` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`amount_cents` integer NOT NULL,
	`description` text NOT NULL,
	`search_text` text NOT NULL,
	`installment_number` integer,
	`installment_total` integer,
	`first_seen_run_id` text NOT NULL,
	`last_seen_run_id` text NOT NULL,
	`last_seen_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`missing_since` integer,
	`kept_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`,`user_id`) REFERENCES `bank_account`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bank_transaction_userId_pluggyTransactionId_idx` ON `bank_transaction` (`user_id`,`pluggy_transaction_id`);--> statement-breakpoint
CREATE INDEX `bank_transaction_userId_date_idx` ON `bank_transaction` (`user_id`,`date`);--> statement-breakpoint
CREATE UNIQUE INDEX `bank_account_id_userId_idx` ON `bank_account` (`id`,`user_id`);