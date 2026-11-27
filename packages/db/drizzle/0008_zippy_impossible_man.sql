CREATE TABLE `client_members` (
	`client_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `client_members_pk` ON `client_members` (`client_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `client_members_user_idx` ON `client_members` (`user_id`);