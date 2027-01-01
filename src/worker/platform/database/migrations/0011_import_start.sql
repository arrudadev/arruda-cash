CREATE TABLE `import_start` (
	`user_id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
