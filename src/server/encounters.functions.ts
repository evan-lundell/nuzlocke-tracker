import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getDb } from "#/db/client.server";
import { encounterOutcomes, pokemonStates } from "#/db/schema";
import {
	addCustomLocation,
	clearEncounter,
	deleteCustomLocation,
	evolvePokemon,
	exportEncounters,
	listCaught,
	listRunLocations,
	saveEncounter,
	setBattleCompleted,
	setPokemonForm,
	setPokemonState,
	setPokemonTraits,
} from "./encounters.server";

const id = z.number().int();
const runLocation = z.object({ runId: id, locationId: id });

export const getRunLocationsFn = createServerFn()
	.validator(z.object({ runId: id }))
	.handler(({ data }) => listRunLocations(getDb(), data.runId));

export const getCaughtFn = createServerFn()
	.validator(z.object({ runId: id }))
	.handler(({ data }) => listCaught(getDb(), data.runId));

export const exportEncountersFn = createServerFn()
	.validator(z.object({ runId: id }))
	.handler(({ data }) => exportEncounters(getDb(), data.runId));

export const saveEncounterFn = createServerFn({ method: "POST" })
	.validator(
		runLocation.extend({
			speciesId: id.nullable(),
			formId: id.nullable(),
			nickname: z.string().trim().max(40),
			outcome: z.enum(encounterOutcomes),
			ruleType: z.string().nullable(),
		}),
	)
	.handler(({ data }) => saveEncounter(getDb(), data));

export const clearEncounterFn = createServerFn({ method: "POST" })
	.validator(runLocation)
	.handler(({ data }) => clearEncounter(getDb(), data));

export const setBattleCompletedFn = createServerFn({ method: "POST" })
	.validator(runLocation.extend({ completed: z.boolean() }))
	.handler(({ data }) => setBattleCompleted(getDb(), data));

export const addCustomLocationFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			runId: id,
			name: z.string().trim().min(1, "Name is required").max(100),
			sortOrder: id.nullable(),
		}),
	)
	.handler(({ data }) => addCustomLocation(getDb(), data));

export const deleteCustomLocationFn = createServerFn({ method: "POST" })
	.validator(runLocation)
	.handler(({ data }) => deleteCustomLocation(getDb(), data));

export const setPokemonStateFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			encounterId: id,
			state: z.enum(pokemonStates),
			causeOfDeath: z.string().trim().max(200),
		}),
	)
	.handler(({ data }) => setPokemonState(getDb(), data));

export const evolvePokemonFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			encounterId: id,
			speciesId: id,
			formId: id.nullable(),
			ruleType: z.string().nullable(),
		}),
	)
	.handler(({ data }) => evolvePokemon(getDb(), data));

export const setPokemonFormFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			encounterId: id,
			formId: id.nullable(),
			ruleType: z.string().nullable(),
		}),
	)
	.handler(({ data }) => setPokemonForm(getDb(), data));

export const setPokemonTraitsFn = createServerFn({ method: "POST" })
	.validator(
		z.object({
			encounterId: id,
			ability: z
				.union([z.object({ slot: id }), z.object({ name: z.string() })])
				.nullable()
				.optional(),
			nature: z.string().nullable().optional(),
			shiny: z.boolean().optional(),
		}),
	)
	.handler(({ data }) => setPokemonTraits(getDb(), data));
