import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Db } from "#/db/client.server";
import {
	abilities as abilitiesTable,
	battleCompletions,
	type EncounterOutcome,
	encounters,
	games,
	type LocationKind,
	locations,
	type PokemonState,
	runs,
	species,
	speciesForms,
} from "#/db/schema";
import {
	type AbilityChoice,
	abilitiesForGame,
	abilityInSlot,
	hasAbilities,
} from "#/lib/abilities";
import { methodsForGame } from "#/lib/evolution-methods";
import { CHANGEABLE_FORM_SPECIES, formSuffix } from "#/lib/forms";
import { hasNatures, NATURES } from "#/lib/natures";
import { hasShinies } from "#/lib/shiny";
import { getRun } from "./runs.server";

export const PARTY_SIZE = 6;

const naturalCollator = new Intl.Collator("en", {
	numeric: true,
	sensitivity: "base",
});

/**
 * Default ordering for location lists: rows with a sortOrder first (ascending),
 * then the rest in natural alphabetical order ("Route 2" before "Route 10").
 * Done in JS because SQLite has no natural-sort collation.
 */
export function compareLocations(
	a: { sortOrder: number | null; locationName: string },
	b: { sortOrder: number | null; locationName: string },
) {
	if (
		a.sortOrder !== null &&
		b.sortOrder !== null &&
		a.sortOrder !== b.sortOrder
	) {
		return a.sortOrder - b.sortOrder;
	}
	if ((a.sortOrder === null) !== (b.sortOrder === null)) {
		return a.sortOrder === null ? 1 : -1;
	}
	return naturalCollator.compare(a.locationName, b.locationName);
}

/** Seeded locations for the run's game plus the run's own custom locations. */
const runLocationsWhere = (runId: number, gameId: number) =>
	or(
		and(eq(locations.gameId, gameId), isNull(locations.runId)),
		eq(locations.runId, runId),
	);

function requireRun(db: Db, runId: number) {
	const run = db
		.select({ id: runs.id, gameId: runs.gameId })
		.from(runs)
		.where(eq(runs.id, runId))
		.get();
	if (!run) throw new Error("Run not found");
	return run;
}

function requireRunLocation(
	db: Db,
	runId: number,
	locationId: number,
	kind: LocationKind = "location",
) {
	const run = requireRun(db, runId);
	const location = db
		.select({ id: locations.id })
		.from(locations)
		.where(
			and(
				eq(locations.id, locationId),
				eq(locations.kind, kind),
				runLocationsWhere(runId, run.gameId),
			),
		)
		.get();
	if (!location) {
		throw new Error(
			`${kind === "battle" ? "Battle" : "Location"} is not part of this run`,
		);
	}
}

/** The game a run is played in. */
function requireRunGame(db: Db, runId: number) {
	const game = db
		.select({
			generation: games.generation,
			versionGroup: games.versionGroup,
			versionGroupOrder: games.versionGroupOrder,
			regions: games.regions,
		})
		.from(runs)
		.innerJoin(games, eq(games.id, runs.gameId))
		.where(eq(runs.id, runId))
		.get();
	if (!game) throw new Error("Run not found");
	return game;
}

export function listRunLocations(db: Db, runId: number) {
	const run = requireRun(db, runId);
	return db
		.select({
			locationId: locations.id,
			locationName: locations.name,
			sortOrder: locations.sortOrder,
			kind: locations.kind,
			levelCap: locations.levelCap,
			completedAt: battleCompletions.completedAt,
			isCustom: sql<boolean>`${locations.runId} is not null`.mapWith(Boolean),
			encounterId: encounters.id,
			speciesId: encounters.speciesId,
			formId: encounters.formId,
			shiny: encounters.shiny,
			speciesName: species.name,
			speciesTypes: species.types,
			formName: speciesForms.name,
			formTypes: speciesForms.types,
			nickname: encounters.nickname,
			outcome: encounters.outcome,
			state: encounters.state,
			ruleType: encounters.ruleType,
		})
		.from(locations)
		.leftJoin(
			encounters,
			and(eq(encounters.locationId, locations.id), eq(encounters.runId, runId)),
		)
		.leftJoin(species, eq(species.id, encounters.speciesId))
		.leftJoin(speciesForms, eq(speciesForms.id, encounters.formId))
		.leftJoin(
			battleCompletions,
			and(
				eq(battleCompletions.locationId, locations.id),
				eq(battleCompletions.runId, runId),
			),
		)
		.where(
			and(
				runLocationsWhere(runId, run.gameId),
				// hidden rows stay visible in runs that already logged or completed them
				or(
					eq(locations.hidden, false),
					isNotNull(encounters.id),
					isNotNull(battleCompletions.runId),
				),
			),
		)
		.all()
		.map(({ formName, formTypes, ...row }) => ({
			...row,
			// the form's name and types stand in for the species'
			speciesName: formName ?? row.speciesName,
			speciesTypes: formTypes ?? row.speciesTypes,
		}))
		.sort(compareLocations);
}

/** Every alternate form of these species, by species id. */
function formsBySpecies(db: Db, speciesIds: number[]) {
	const byId = new Map<number, (typeof speciesForms.$inferSelect)[]>();
	if (speciesIds.length === 0) return byId;
	const rows = db
		.select()
		.from(speciesForms)
		.where(inArray(speciesForms.speciesId, speciesIds))
		.orderBy(speciesForms.id)
		.all();
	for (const f of rows) {
		byId.set(f.speciesId, [...(byId.get(f.speciesId) ?? []), f]);
	}
	return byId;
}

export function listCaught(db: Db, runId: number) {
	const game = requireRunGame(db, runId);
	const rows = db
		.select({
			id: encounters.id,
			speciesId: encounters.speciesId,
			formId: encounters.formId,
			formSlug: speciesForms.slug,
			speciesName: species.name,
			speciesSlug: species.slug,
			types: species.types,
			speciesAbilities: species.abilities,
			formAbilities: speciesForms.abilities,
			abilitySlot: encounters.abilitySlot,
			customAbility: encounters.customAbility,
			nature: encounters.nature,
			shiny: encounters.shiny,
			hp: species.hp,
			attack: species.attack,
			defense: species.defense,
			specialAttack: species.specialAttack,
			specialDefense: species.specialDefense,
			speed: species.speed,
			ruleType: encounters.ruleType,
			nickname: encounters.nickname,
			state: encounters.state,
			causeOfDeath: encounters.causeOfDeath,
			locationName: locations.name,
		})
		.from(encounters)
		.innerJoin(locations, eq(locations.id, encounters.locationId))
		.leftJoin(species, eq(species.id, encounters.speciesId))
		.leftJoin(speciesForms, eq(speciesForms.id, encounters.formId))
		.where(and(eq(encounters.runId, runId), eq(encounters.outcome, "caught")))
		.orderBy(encounters.createdAt, encounters.id)
		.all();

	// What each caught species can evolve into (several for e.g. Eevee)
	const speciesIds = [
		...new Set(rows.flatMap((c) => (c.speciesId ? [c.speciesId] : []))),
	];
	const evolutions = speciesIds.length
		? db
				.select({
					id: species.id,
					slug: species.slug,
					name: species.name,
					types: species.types,
					evolvesFromId: species.evolvesFromId,
					evolutionMethods: species.evolutionMethods,
				})
				.from(species)
				.where(inArray(species.evolvesFromId, speciesIds))
				.orderBy(species.id)
				.all()
		: [];
	const forms = formsBySpecies(db, [
		...speciesIds,
		...evolutions.map((e) => e.id),
	]);

	return rows.map(({ customAbility, abilitySlot, ...row }) => {
		const { formSlug, speciesAbilities, formAbilities, ...c } = row;
		const abilities = abilitiesForGame(
			formAbilities ?? speciesAbilities ?? [],
			game,
		);
		const ability = abilityInSlot(abilities, abilitySlot);
		const form = forms.get(c.speciesId ?? -1)?.find((f) => f.id === c.formId);
		const suffix = formSuffix(c.speciesSlug ?? "", formSlug);
		const changeable = CHANGEABLE_FORM_SPECIES.has(c.speciesSlug ?? "");
		return {
			...c,
			// the form's name, types and stats stand in for the species'
			...(form && {
				speciesName: form.name,
				types: form.types,
				hp: form.hp,
				attack: form.attack,
				defense: form.defense,
				specialAttack: form.specialAttack,
				specialDefense: form.specialDefense,
				speed: form.speed,
			}),
			// what it can normally have in this game
			abilities,
			ability: customAbility ?? ability?.name ?? null,
			hasAbility: hasAbilities(game),
			hasNature: hasNatures(game.generation),
			hasShiny: hasShinies(game.generation),
			// forms it can switch between outside battle, default first; empty
			// when its form is fixed
			forms:
				changeable && c.speciesId !== null
					? [
							{ id: null, name: c.speciesName ?? "", types: c.types ?? [] },
							...(forms.get(c.speciesId) ?? []).map((f) => ({
								id: f.id,
								name: f.name,
								types: f.types,
							})),
						]
					: [],
			// one entry per form it can evolve into (Raichu and Alolan Raichu)
			evolutions: evolutions
				.filter((e) => e.evolvesFromId === c.speciesId)
				.flatMap(({ evolvesFromId: _, evolutionMethods, slug, ...e }) => {
					// methods is empty when this game has no way to evolve it
					const how = methodsForGame(evolutionMethods, game);
					// a changeable form (Silvally's) is picked after evolving
					const targetForms = CHANGEABLE_FORM_SPECIES.has(slug)
						? []
						: (forms.get(e.id) ?? []);
					return [
						{ ...e, formId: null as number | null, formSlug: null },
						...targetForms.map((f) => ({
							...e,
							formId: f.id as number | null,
							formSlug: f.slug,
							name: f.name,
							types: f.types,
						})),
					].map(({ formSlug: targetSlug, ...option }) => ({
						...option,
						...how,
						// the same kind of form as now (Alolan stays Alolan)
						suggested: formSuffix(slug, targetSlug) === suffix,
					}));
				}),
		};
	});
}

/** A run's logged encounters and its battles in game order, for saving to a file. */
export function exportEncounters(db: Db, runId: number) {
	const run = getRun(db, runId);
	if (!run) throw new Error("Run not found");
	const game = requireRunGame(db, runId);
	const rows = db
		.select({
			locationName: locations.name,
			sortOrder: locations.sortOrder,
			speciesName: species.name,
			types: species.types,
			formName: speciesForms.name,
			formTypes: speciesForms.types,
			speciesAbilities: species.abilities,
			formAbilities: speciesForms.abilities,
			abilitySlot: encounters.abilitySlot,
			customAbility: encounters.customAbility,
			nature: encounters.nature,
			shiny: encounters.shiny,
			nickname: encounters.nickname,
			outcome: encounters.outcome,
			state: encounters.state,
			ruleType: encounters.ruleType,
			causeOfDeath: encounters.causeOfDeath,
			loggedAt: encounters.createdAt,
		})
		.from(encounters)
		.innerJoin(locations, eq(locations.id, encounters.locationId))
		.leftJoin(species, eq(species.id, encounters.speciesId))
		.leftJoin(speciesForms, eq(speciesForms.id, encounters.formId))
		.where(eq(encounters.runId, runId))
		.all()
		.sort(compareLocations);

	return {
		run: { name: run.name, game: run.gameName, status: run.status },
		encounters: rows.map(
			({
				locationName,
				sortOrder: _,
				formName,
				formTypes,
				speciesAbilities,
				formAbilities,
				abilitySlot,
				customAbility,
				...row
			}) => ({
				location: locationName,
				...row,
				speciesName: formName ?? row.speciesName,
				types: formTypes ?? row.types,
				ability:
					customAbility ??
					abilityInSlot(
						abilitiesForGame(formAbilities ?? speciesAbilities ?? [], game),
						abilitySlot,
					)?.name ??
					null,
			}),
		),
		battles: listRunLocations(db, runId)
			.filter((l) => l.kind === "battle")
			.map((l) => ({
				name: l.locationName,
				levelCap: l.levelCap,
				completedAt: l.completedAt,
			})),
	};
}

export function setBattleCompleted(
	db: Db,
	input: { runId: number; locationId: number; completed: boolean },
) {
	requireRunLocation(db, input.runId, input.locationId, "battle");
	const { runId, locationId } = input;
	if (input.completed) {
		db.insert(battleCompletions)
			.values({ runId, locationId })
			.onConflictDoNothing()
			.run();
	} else {
		db.delete(battleCompletions)
			.where(
				and(
					eq(battleCompletions.runId, runId),
					eq(battleCompletions.locationId, locationId),
				),
			)
			.run();
	}
	// useAction reads undefined as failure
	return { completed: input.completed };
}

export function saveEncounter(
	db: Db,
	input: {
		runId: number;
		locationId: number;
		speciesId: number | null;
		formId?: number | null;
		nickname: string;
		outcome: EncounterOutcome;
		ruleType?: string | null;
	},
) {
	requireRunLocation(db, input.runId, input.locationId);
	const formId = input.speciesId ? (input.formId ?? null) : null;
	const types = input.speciesId
		? speciesTypes(db, input.speciesId, formId)
		: undefined;
	const existing = db
		.select({
			state: encounters.state,
			speciesId: encounters.speciesId,
			formId: encounters.formId,
		})
		.from(encounters)
		.where(
			and(
				eq(encounters.runId, input.runId),
				eq(encounters.locationId, input.locationId),
			),
		)
		.get();

	// New catches land in the box; re-saving a catch keeps where it is now
	const state = input.outcome === "caught" ? (existing?.state ?? "box") : null;
	const keepAbility =
		state !== null &&
		existing?.speciesId === input.speciesId &&
		existing.formId === formId;
	const values = {
		...input,
		formId,
		ruleType: resolveRuleType(state, types ?? [], input.ruleType ?? null),
		state,
		causeOfDeath: state === "dead" ? undefined : "",
		// Set from the Team tab, so leave them alone (undefined) unless they no
		// longer apply: another species or form has its own abilities
		nature: state ? undefined : null,
		shiny: state ? undefined : false,
		abilitySlot: keepAbility ? undefined : null,
		customAbility: keepAbility ? undefined : null,
	};
	db.insert(encounters)
		.values(values)
		.onConflictDoUpdate({
			target: [encounters.runId, encounters.locationId],
			set: values,
		})
		.run();
}

/**
 * The types of a species, or of one of its forms (null = the default form).
 * Throws when the form isn't one of that species'.
 */
function speciesTypes(db: Db, speciesId: number, formId: number | null) {
	if (formId === null) {
		const row = db
			.select({ types: species.types })
			.from(species)
			.where(eq(species.id, speciesId))
			.get();
		if (!row) throw new Error("Unknown Pokémon");
		return row.types;
	}
	const form = db
		.select({ types: speciesForms.types })
		.from(speciesForms)
		.where(
			and(eq(speciesForms.id, formId), eq(speciesForms.speciesId, speciesId)),
		)
		.get();
	if (!form) throw new Error("That isn't one of this Pokémon's forms");
	return form.types;
}

/**
 * The type that counts for the no-duplicate-types rule. Only caught Pokémon
 * have one; single-type species get theirs automatically, and a choice that
 * isn't one of the species' types (e.g. after changing species) is dropped.
 */
export function resolveRuleType(
	state: PokemonState | null,
	types: string[],
	chosen: string | null,
) {
	if (!state) return null;
	if (types.length === 1) return types[0];
	return chosen && types.includes(chosen) ? chosen : null;
}

export function clearEncounter(
	db: Db,
	input: { runId: number; locationId: number },
) {
	db.delete(encounters)
		.where(
			and(
				eq(encounters.runId, input.runId),
				eq(encounters.locationId, input.locationId),
			),
		)
		.run();
}

export function addCustomLocation(
	db: Db,
	input: { runId: number; name: string; sortOrder: number | null },
) {
	const run = requireRun(db, input.runId);
	return db
		.insert(locations)
		.values({
			gameId: run.gameId,
			runId: run.id,
			name: input.name,
			sortOrder: input.sortOrder,
		})
		.returning({ id: locations.id })
		.get();
}

export function deleteCustomLocation(
	db: Db,
	input: { runId: number; locationId: number },
) {
	db.delete(locations)
		.where(
			and(eq(locations.id, input.locationId), eq(locations.runId, input.runId)),
		)
		.run();
}

export function setPokemonState(
	db: Db,
	input: { encounterId: number; state: PokemonState; causeOfDeath: string },
) {
	db.transaction((tx) => {
		const enc = tx
			.select({
				runId: encounters.runId,
				outcome: encounters.outcome,
				state: encounters.state,
			})
			.from(encounters)
			.where(eq(encounters.id, input.encounterId))
			.get();
		if (!enc) throw new Error("Encounter not found");
		if (enc.outcome !== "caught") {
			throw new Error("Only caught Pokémon can be moved");
		}

		if (input.state === "party" && enc.state !== "party") {
			const party = tx
				.select({ n: sql<number>`count(*)` })
				.from(encounters)
				.where(
					and(eq(encounters.runId, enc.runId), eq(encounters.state, "party")),
				)
				.get();
			if ((party?.n ?? 0) >= PARTY_SIZE) {
				throw new Error(`Party is full (max ${PARTY_SIZE})`);
			}
		}

		tx.update(encounters)
			.set({
				state: input.state,
				causeOfDeath: input.state === "dead" ? input.causeOfDeath : "",
			})
			.where(eq(encounters.id, input.encounterId))
			.run();
	});
}

/**
 * Evolves a caught Pokémon in place. The rule type carries over when the
 * evolution still has it; a dual-type evolution can switch to its other type.
 */
export function evolvePokemon(
	db: Db,
	input: {
		encounterId: number;
		speciesId: number;
		formId?: number | null;
		ruleType: string | null;
	},
) {
	const enc = db
		.select({
			speciesId: encounters.speciesId,
			outcome: encounters.outcome,
			state: encounters.state,
			ruleType: encounters.ruleType,
		})
		.from(encounters)
		.where(eq(encounters.id, input.encounterId))
		.get();
	if (!enc) throw new Error("Encounter not found");
	if (enc.outcome !== "caught" || enc.state === "dead") {
		throw new Error("Only living caught Pokémon can evolve");
	}
	const target = db
		.select({ evolvesFromId: species.evolvesFromId })
		.from(species)
		.where(eq(species.id, input.speciesId))
		.get();
	if (
		!target ||
		enc.speciesId === null ||
		target.evolvesFromId !== enc.speciesId
	) {
		throw new Error("That isn't an evolution of this Pokémon");
	}
	const formId = input.formId ?? null;
	const types = speciesTypes(db, input.speciesId, formId);

	db.update(encounters)
		.set({
			speciesId: input.speciesId,
			formId,
			ruleType: resolveRuleType(
				enc.state,
				types,
				input.ruleType ?? enc.ruleType,
			),
		})
		.where(eq(encounters.id, input.encounterId))
		.run();
}

/**
 * Switches a caught Pokémon to another of its species' forms (null = the
 * default), e.g. Rotom into Heat Rotom. The rule type carries over when the
 * new form still has it.
 */
export function setPokemonForm(
	db: Db,
	input: {
		encounterId: number;
		formId: number | null;
		ruleType: string | null;
	},
) {
	const enc = db
		.select({
			speciesId: encounters.speciesId,
			outcome: encounters.outcome,
			state: encounters.state,
			ruleType: encounters.ruleType,
		})
		.from(encounters)
		.where(eq(encounters.id, input.encounterId))
		.get();
	if (!enc) throw new Error("Encounter not found");
	if (enc.outcome !== "caught" || enc.speciesId === null) {
		throw new Error("Only caught Pokémon can change form");
	}
	const types = speciesTypes(db, enc.speciesId, input.formId);

	db.update(encounters)
		.set({
			formId: input.formId,
			ruleType: resolveRuleType(
				enc.state,
				types,
				input.ruleType ?? enc.ruleType,
			),
		})
		.where(eq(encounters.id, input.encounterId))
		.run();
	// useAction reads undefined as failure
	return { formId: input.formId };
}

/**
 * Records a caught Pokémon's ability, nature and/or shininess. Fields left out are
 * unchanged; null clears one. An ability is one of the Pokémon's own slots, or
 * any ability by name for runs that randomize them.
 */
export function setPokemonTraits(
	db: Db,
	input: {
		encounterId: number;
		ability?: AbilityChoice | null;
		nature?: string | null;
		shiny?: boolean;
	},
) {
	const enc = db
		.select({
			runId: encounters.runId,
			outcome: encounters.outcome,
			speciesAbilities: species.abilities,
			formAbilities: speciesForms.abilities,
		})
		.from(encounters)
		.leftJoin(species, eq(species.id, encounters.speciesId))
		.leftJoin(speciesForms, eq(speciesForms.id, encounters.formId))
		.where(eq(encounters.id, input.encounterId))
		.get();
	if (!enc) throw new Error("Encounter not found");
	if (enc.outcome !== "caught") {
		throw new Error("Only caught Pokémon can have these details");
	}
	const { ability, nature, shiny } = input;
	const abilitySlot = ability && "slot" in ability ? ability.slot : null;
	const customAbility = ability && "name" in ability ? ability.name : null;
	const game = requireRunGame(db, enc.runId);
	if (ability && !hasAbilities(game)) {
		throw new Error("This game doesn't have abilities");
	}
	if (
		customAbility !== null &&
		!db
			.select({ id: abilitiesTable.id })
			.from(abilitiesTable)
			.where(eq(abilitiesTable.name, customAbility))
			.get()
	) {
		throw new Error("Unknown ability");
	}
	if (
		abilitySlot !== null &&
		!abilitiesForGame(
			enc.formAbilities ?? enc.speciesAbilities ?? [],
			game,
		).some((a) => a.slot === abilitySlot)
	) {
		throw new Error("This Pokémon can't have that ability in this game");
	}
	if (nature != null) {
		if (!hasNatures(game.generation)) {
			throw new Error("This game doesn't have natures");
		}
		if (!NATURES.some((n) => n.name === nature)) {
			throw new Error("Unknown nature");
		}
	}

	if (shiny && !hasShinies(game.generation)) {
		throw new Error("This game doesn't have shiny Pokémon");
	}

	if (ability !== undefined || nature !== undefined || shiny !== undefined) {
		db.update(encounters)
			.set({
				nature,
				shiny,
				...(ability !== undefined && { abilitySlot, customAbility }),
			})
			.where(eq(encounters.id, input.encounterId))
			.run();
	}
}
