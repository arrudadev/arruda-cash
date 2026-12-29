CREATE TABLE `commitment` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`due_day` integer,
	`start_month` text NOT NULL,
	`end_month` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "commitment_amountCents_check" CHECK("commitment"."amount_cents" > 0),
	CONSTRAINT "commitment_dueDay_check" CHECK("commitment"."due_day" BETWEEN 1 AND 31),
	CONSTRAINT "commitment_endMonth_check" CHECK("commitment"."end_month" >= "commitment"."start_month")
);
--> statement-breakpoint
CREATE INDEX `commitment_userId_startMonth_idx` ON `commitment` (`user_id`,`start_month`);