CREATE TABLE `abilities` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `encounters` ADD `custom_ability` text;