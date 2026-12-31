import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

// --- Reference data (seeded from data/pokedata on startup) ---

export const games = sqliteTable("games", {
	id: integer("id").primaryKey(), // PokeAPI version id
	slug: text("slug").notNull().unique(),
	name: text("name").notNull(),
	generation: integer("generation").notNull(),
	versionGroup: text("version_group").notNull(),
	// PokeAPI version-group order, for picking the evolution methods that
	// apply to a game (methods change between games, e.g. Leafeon)
	versionGroupOrder: integer("version_group_order").notNull().default(0),
	// regions the game is set in, e.g. ["kanto", "johto"] for HeartGold
	regions: text("regions", { mode: "json" })
		.$type<string[]>()
		.notNull()
		.default([]),
});

/**
 * One way to evolve into a species from its evolvesFromId, as of a version
 * group. Only conditions that apply are set. Slugs are PokeAPI's.
 */
export type EvolutionMethod = {
	versionGroup: string | null;
	// "Sun/Moon"
	versionGroupName: string | null;
	// 0 when PokeAPI gives no version group (applies to every game)
	versionGroupOrder: number;
	generation: number | null;
	trigger: string;
	minLevel?: number;
	item?: string;
	heldItem?: string;
	knownMove?: string;
	knownMoveType?: string;
	location?: string;
	// the region `location` is in
	locationRegion?: string;
	// only works while in this region (Alolan Raichu)
	region?: string;
	timeOfDay?: string;
	gender?: "female" | "male";
	minHappiness?: number;
	minAffection?: number;
	minBeauty?: number;
	// 1 = Attack > Defense, -1 = Attack < Defense, 0 = equal
	relativePhysicalStats?: number;
	partySpecies?: string;
	partyType?: string;
	tradeSpecies?: string;
	needsOverworldRain?: boolean;
	turnUpsideDown?: boolean;
	usedMove?: string;
	minMoveCount?: number;
	minSteps?: number;
	minDamageTaken?: number;
};

/** Every ability in the main series, for runs with randomized abilities. */
export const abilities = sqliteTable("abilities", {
	id: integer("id").primaryKey(), // PokeAPI ability id
	name: text("name").notNull(),
});

/** One ability slot of a species or form, for the generations it applies to. */
export type SpeciesAbility = {
	// 1 or 2, or 3 for the hidden ability
	slot: number;
	name: string;
	hidden: boolean;
	// only set when the slot changed between generations (Gengar lost Levitate)
	minGeneration?: number;
	maxGeneration?: number;
};

export const species = sqliteTable("species", {
	id: integer("id").primaryKey(), // national dex number
	slug: text("slug").notNull().unique(),
	name: text("name").notNull(),
	types: text("types", { mode: "json" }).$type<string[]>().notNull(),
	// the species this one evolves from; null for base forms
	evolvesFromId: integer("evolves_from_id"),
	// how to evolve into this species, across games; empty for base forms
	evolutionMethods: text("evolution_methods", { mode: "json" })
		.$type<EvolutionMethod[]>()
		.notNull()
		.default([]),
	// abilities of the default form, across games
	abilities: text("abilities", { mode: "json" })
		.$type<SpeciesAbility[]>()
		.notNull()
		.default([]),
	// base stats of the default form, as of the latest games
	hp: integer("hp"),
	attack: integer("attack"),
	defense: integer("defense"),
	specialAttack: integer("special_attack"),
	specialDefense: integer("special_defense"),
	speed: integer("speed"),
});

/**
 * A species' alternate forms that differ in types or base stats (Heat Rotom,
 * Alolan Rattata, Bug Arceus). The default form is the species row itself.
 */
export const speciesForms = sqliteTable(
	"species_forms",
	{
		id: integer("id").primaryKey(), // PokeAPI pokemon-form id, above every species id
		speciesId: integer("species_id")
			.notNull()
			.references(() => species.id),
		slug: text("slug").notNull().unique(),
		// "Heat Rotom"
		name: text("name").notNull(),
		// "Heat Rotom", "Alolan Form", "Sky Forme"
		formName: text("form_name").notNull(),
		types: text("types", { mode: "json" }).$type<string[]>().notNull(),
		abilities: text("abilities", { mode: "json" })
			.$type<SpeciesAbility[]>()
			.notNull()
			.default([]),
		hp: integer("hp"),
		attack: integer("attack"),
		defense: integer("defense"),
		specialAttack: integer("special_attack"),
		specialDefense: integer("special_defense"),
		speed: integer("speed"),
	},
	(t) => [index("species_forms_species_idx").on(t.speciesId)],
);

export const locationKinds = ["location", "battle"] as const;
export type LocationKind = (typeof locationKinds)[number];

export const locations = sqliteTable(
	"locations",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		gameId: integer("game_id")
			.notNull()
			.references(() => games.id),
		// Game-level rows: PokeAPI slug, "starter", or "custom-*" for ones added
		// on the admin page. Null for per-run custom rows.
		slug: text("slug"),
		name: text("name").notNull(),
		// Battles share this table so they sit in the same order as locations
		kind: text("kind", { enum: locationKinds }).notNull().default("location"),
		// only used by battles; null = no cap
		levelCap: integer("level_cap"),
		// null = unordered (falls back to alphabetical after ordered rows)
		sortOrder: integer("sort_order"),
		// hidden from run encounter lists (unless the run logged an encounter there)
		hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
		// null = seeded for the game; set = custom location for one run
		runId: integer("run_id").references(() => runs.id, {
			onDelete: "cascade",
		}),
	},
	(t) => [
		uniqueIndex("locations_game_slug_idx").on(t.gameId, t.slug),
		index("locations_run_idx").on(t.runId),
	],
);

// --- User data ---

export const runStatuses = ["active", "completed", "failed"] as const;
export type RunStatus = (typeof runStatuses)[number];

export const runs = sqliteTable("runs", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	name: text("name").notNull(),
	gameId: integer("game_id")
		.notNull()
		.references(() => games.id),
	rules: text("rules").notNull().default(""),
	status: text("status", { enum: runStatuses }).notNull().default("active"),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

export const encounterOutcomes = [
	"caught",
	"failed",
	"missed",
	"skipped",
] as const;
export type EncounterOutcome = (typeof encounterOutcomes)[number];

export const pokemonStates = ["party", "box", "dead"] as const;
export type PokemonState = (typeof pokemonStates)[number];

export const encounters = sqliteTable(
	"encounters",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		runId: integer("run_id")
			.notNull()
			.references(() => runs.id, { onDelete: "cascade" }),
		locationId: integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "cascade" }),
		speciesId: integer("species_id").references(() => species.id),
		// null = the species' default form
		formId: integer("form_id").references(() => speciesForms.id),
		nickname: text("nickname").notNull().default(""),
		outcome: text("outcome", { enum: encounterOutcomes }).notNull(),
		// only set when outcome = caught
		state: text("state", { enum: pokemonStates }),
		// the one type that counts for the no-duplicate-types party rule; must be
		// one of the species' types, only set when outcome = caught
		ruleType: text("rule_type"),
		// The slot rather than the ability itself, so it carries over when the
		// Pokémon evolves, like in the games. Only set when outcome = caught.
		abilitySlot: integer("ability_slot"),
		// set instead of abilitySlot when the ability was picked from the full
		// list (randomized abilities); stays the same when evolving
		customAbility: text("custom_ability"),
		// a name from NATURES, only set when outcome = caught
		nature: text("nature"),
		// only true when outcome = caught
		shiny: integer("shiny", { mode: "boolean" }).notNull().default(false),
		causeOfDeath: text("cause_of_death").notNull().default(""),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [uniqueIndex("encounters_run_location_idx").on(t.runId, t.locationId)],
);

export const battleCompletions = sqliteTable(
	"battle_completions",
	{
		runId: integer("run_id")
			.notNull()
			.references(() => runs.id, { onDelete: "cascade" }),
		locationId: integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "cascade" }),
		completedAt: integer("completed_at", { mode: "timestamp" })
			.notNull()
			.default(sql`(unixepoch())`),
	},
	(t) => [primaryKey({ columns: [t.runId, t.locationId] })],
);

export type HallOfFameMember = {
	speciesId: number | null;
	// missing in entries saved before forms existed
	formId?: number | null;
	// missing in entries saved before shinies were tracked
	shiny?: boolean;
	// the form's name when it has one ("Heat Rotom")
	speciesName: string | null;
	nickname: string;
	types: string[];
	metAt: string;
};

// A frozen copy of the party at the moment the run was won, so later box/evolve
// changes don't rewrite history
export const hallOfFame = sqliteTable("hall_of_fame", {
	runId: integer("run_id")
		.primaryKey()
		.references(() => runs.id, { onDelete: "cascade" }),
	members: text("members", { mode: "json" })
		.$type<HallOfFameMember[]>()
		.notNull(),
	battlesWon: integer("battles_won").notNull().default(0),
	deaths: integer("deaths").notNull().default(0),
	inductedAt: integer("inducted_at", { mode: "timestamp" })
		.notNull()
		.default(sql`(unixepoch())`),
});

export type Game = typeof games.$inferSelect;
export type Species = typeof species.$inferSelect;
export type SpeciesForm = typeof speciesForms.$inferSelect;
export type Location = typeof locations.$inferSelect;
export type Run = typeof runs.$inferSelect;
export type Encounter = typeof encounters.$inferSelect;
