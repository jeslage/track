ALTER TABLE `clients` ADD `currency` text;--> statement-breakpoint
ALTER TABLE `clients` ADD `rate_cents` integer;--> statement-breakpoint
ALTER TABLE `projects` ADD `rate_cents` integer;--> statement-breakpoint
ALTER TABLE `projects` ADD `billable` integer DEFAULT true NOT NULL;