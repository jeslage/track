-- The project owner role is gone: leading a client is what lets someone create projects there. Existing ones become members.
UPDATE `member` SET `role` = 'member' WHERE `role` = 'project_owner';--> statement-breakpoint
UPDATE `invitation` SET `role` = 'member' WHERE `role` = 'project_owner';
