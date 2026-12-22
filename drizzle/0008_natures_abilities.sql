ALTER TABLE `encounters` ADD `ability_slot` integer;--> statement-breakpoint
ALTER TABLE `encounters` ADD `nature` text;--> statement-breakpoint
ALTER TABLE `species` ADD `abilities` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `species_forms` ADD `abilities` text DEFAULT '[]' NOT NULL;