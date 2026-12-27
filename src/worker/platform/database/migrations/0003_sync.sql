CREATE TABLE `account_sync` (
	`account_id` text NOT NULL,
	`user_id` text NOT NULL,
	`run_id` text NOT NULL,
	`status` text NOT NULL,
	`pluggy_account_id` text NOT NULL,
	`type` text NOT NULL,
	`read_from` text NOT NULL,
	`last_read_at` integer,
	PRIMARY KEY(`account_id`, `user_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`,`user_id`) REFERENCES `bank_account`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_sync_userId_runId_idx` ON `account_sync` (`user_id`,`run_id`);--> statement-breakpoint
CREATE TABLE `sync_run` (
	`user_id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`stage` text NOT NULL,
	`started_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
