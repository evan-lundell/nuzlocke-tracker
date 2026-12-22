import type { SpeciesAbility } from "#/db/schema";

// Abilities arrived in gen 3, hidden ones in gen 5
const FIRST_ABILITY_GENERATION = 3;
const FIRST_HIDDEN_ABILITY_GENERATION = 5;

// Later games that dropped abilities
const NO_ABILITY_GAMES = new Set([
	"lets-go-pikachu-lets-go-eevee",
	"legends-arceus",
	"legends-za",
]);

export type AbilityOption = Pick<SpeciesAbility, "slot" | "name" | "hidden">;

/** One of the Pokémon's own slots, or any ability by name (randomizers). */
export type AbilityChoice = { slot: number } | { name: string };

export const hasAbilities = (game: {
	generation: number;
	versionGroup: string;
}) =>
	game.generation >= FIRST_ABILITY_GENERATION &&
	!NO_ABILITY_GAMES.has(game.versionGroup);

/** The abilities a species (or form) can have in a game, in slot order. */
export function abilitiesForGame(
	abilities: SpeciesAbility[],
	game: { generation: number; versionGroup: string },
): AbilityOption[] {
	if (!hasAbilities(game)) return [];
	const { generation } = game;
	return abilities
		.filter(
			(a) =>
				generation >= (a.minGeneration ?? 0) &&
				generation <= (a.maxGeneration ?? Number.POSITIVE_INFINITY) &&
				(!a.hidden || generation >= FIRST_HIDDEN_ABILITY_GENERATION),
		)
		.sort((a, b) => a.slot - b.slot)
		.map(({ slot, name, hidden }) => ({ slot, name, hidden }));
}

/**
 * The ability in a slot. Like in the games, a Pokémon whose species has nothing
 * in its slot (e.g. after evolving) gets the first ability instead.
 */
export function abilityInSlot(options: AbilityOption[], slot: number | null) {
	if (slot === null) return null;
	return options.find((a) => a.slot === slot) ?? options[0] ?? null;
}
