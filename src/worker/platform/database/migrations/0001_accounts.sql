CREATE TABLE `bank` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`pluggy_item_id` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`status` text DEFAULT 'ok' NOT NULL,
	`synced_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bank_userId_pluggyItemId_idx` ON `bank` (`user_id`,`pluggy_item_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `bank_id_userId_idx` ON `bank` (`id`,`user_id`);--> statement-breakpoint
CREATE TABLE `bank_account` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`bank_id` text NOT NULL,
	`pluggy_account_id` text NOT NULL,
	`type` text NOT NULL,
	`original_name` text NOT NULL,
	`display_name` text,
	`last_digits` text,
	`sync_enabled` integer DEFAULT false NOT NULL,
	`reviewed_at` integer,
	`missing_since` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`bank_id`,`user_id`) REFERENCES `bank`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bank_account_userId_pluggyAccountId_idx` ON `bank_account` (`user_id`,`pluggy_account_id`);--> statement-breakpoint
CREATE INDEX `bank_account_bankId_idx` ON `bank_account` (`bank_id`);