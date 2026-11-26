CREATE TABLE `sync_seq` (
	`id` integer PRIMARY KEY NOT NULL,
	`value` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
DROP INDEX `clients_name_unique`;--> statement-breakpoint
ALTER TABLE `clients` ADD `org_id` text;--> statement-breakpoint
ALTER TABLE `clients` ADD `server_seq` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `clients_org_name` ON `clients` (case when "org_id" is null then '' else "org_id" end,`name`);--> statement-breakpoint
CREATE INDEX `clients_server_seq_idx` ON `clients` (`server_seq`);--> statement-breakpoint
DROP INDEX `entries_one_running`;--> statement-breakpoint
ALTER TABLE `entries` ADD `user_id` text;--> statement-breakpoint
ALTER TABLE `entries` ADD `org_id` text;--> statement-breakpoint
ALTER TABLE `entries` ADD `server_seq` integer;--> statement-breakpoint
CREATE INDEX `entries_server_seq_idx` ON `entries` (`server_seq`);--> statement-breakpoint
CREATE UNIQUE INDEX `entries_one_running` ON `entries` (case when "user_id" is null then '' else "user_id" end) WHERE "entries"."ended_at" IS NULL AND "entries"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `org_id` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `server_seq` integer;--> statement-breakpoint
CREATE INDEX `projects_server_seq_idx` ON `projects` (`server_seq`);--> statement-breakpoint
-- Seed (hand-written): the one row of the change counter. Unused in a local-only install.
INSERT INTO `sync_seq` (`id`, `value`) VALUES (1, 0);