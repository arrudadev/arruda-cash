CREATE TABLE `transaction_correction` (
	`transaction_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`category_id` text,
	`ignored_reason` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`transaction_id`,`user_id`) REFERENCES `bank_transaction`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`,`user_id`) REFERENCES `category`(`id`,`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "transaction_correction_category_or_reason_check" CHECK(("transaction_correction"."category_id" IS NULL) <> ("transaction_correction"."ignored_reason" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `transaction_correction_userId_categoryId_idx` ON `transaction_correction` (`user_id`,`category_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `bank_transaction_id_userId_idx` ON `bank_transaction` (`id`,`user_id`);