CREATE TABLE `species_forms` (
	`id` integer PRIMARY KEY NOT NULL,
	`species_id` integer NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`form_name` text NOT NULL,
	`types` text NOT NULL,
	`hp` integer,
	`attack` integer,
	`defense` integer,
	`special_attack` integer,
	`special_defense` integer,
	`speed` integer,
	FOREIGN KEY (`species_id`) REFERENCES `species`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `species_forms_slug_unique` ON `species_forms` (`slug`);--> statement-breakpoint
CREATE INDEX `species_forms_species_idx` ON `species_forms` (`species_id`);--> statement-breakpoint
ALTER TABLE `encounters` ADD `form_id` integer REFERENCES species_forms(id);