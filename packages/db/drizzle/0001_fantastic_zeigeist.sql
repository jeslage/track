ALTER TABLE `projects` ADD `number` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Backfill (hand-written): clients without a code get their first two letters, numbered on clashes.
-- A temp table snapshots who needs a code, because the UPDATE changes the very column it counts on.
CREATE TEMP TABLE `_nocode` AS SELECT `id`, UPPER(SUBSTR(REPLACE(`name`, ' ', ''), 1, 2)) AS `prefix` FROM `clients` WHERE `code` IS NULL OR `code` = '';--> statement-breakpoint
UPDATE `clients` SET `code` = (
  SELECT n.`prefix` || (
    CASE WHEN (SELECT COUNT(*) FROM `_nocode` o WHERE o.`prefix` = n.`prefix` AND o.`id` < n.`id`) = 0 THEN ''
    ELSE CAST((SELECT COUNT(*) FROM `_nocode` o WHERE o.`prefix` = n.`prefix` AND o.`id` < n.`id`) + 1 AS TEXT) END
  ) FROM `_nocode` n WHERE n.`id` = `clients`.`id`
) WHERE `id` IN (SELECT `id` FROM `_nocode`);--> statement-breakpoint
DROP TABLE `_nocode`;--> statement-breakpoint
-- Backfill (hand-written): number existing projects per client in creation order.
UPDATE `projects` SET `number` = (
  SELECT COUNT(*) FROM `projects` p2
  WHERE p2.`client_id` IS `projects`.`client_id`
    AND (p2.`created_at` < `projects`.`created_at` OR (p2.`created_at` = `projects`.`created_at` AND p2.`id` <= `projects`.`id`))
);--> statement-breakpoint
CREATE UNIQUE INDEX `projects_client_number` ON `projects` (`client_id`,`number`);
