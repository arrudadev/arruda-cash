ALTER TABLE `bank_transaction` ADD `own_month` text;--> statement-breakpoint
ALTER TABLE `bank_transaction` ADD `month` text GENERATED ALWAYS AS (coalesce(own_month, substr(date, 1, 7))) VIRTUAL;--> statement-breakpoint
CREATE INDEX `bank_transaction_userId_month_idx` ON `bank_transaction` (`user_id`,`month`);