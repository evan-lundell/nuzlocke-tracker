import { describe, expect, it } from "vitest";
import { testDb } from "#/test/db";
import {
	addGameBattle,
	listGameLocations,
	setLocationHidden,
	setLocationOrder,
} from "./admin.server";
import {
	addCustomLocation,
	compareLocations,
	evolvePokemon,
	exportEncounters,
	listCaught,
	listRunLocations,
	resolveRuleType,
	saveEncounter,
	setBattleCompleted,
	setPokemonForm,
	setPokemonState,
	setPokemonTraits,
} from "./encounters.server";
import { listAbilities } from "./refdata.server";
import { createRun, deleteRun, listRuns } from "./runs.server";

const FIRERED = 10;

function setup() {
	const db = testDb();
	const run = createRun(db, { name: "Test", gameId: FIRERED, rules: "" });
	return { db, runId: run.id };
}

const names = (db: ReturnType<typeof testDb>, runId: number) =>
	listRunLocations(db, runId).map((l) => l.locationName);

describe("location ordering", () => {
	it("sorts numbers naturally in the alphabetical fallback", () => {
		const loc = (locationName: string, sortOrder: number | null = null) => ({
			locationName,
			sortOrder,
		});
		const sorted = [
			loc("Route 10"),
			loc("Route 2"),
			loc("Starter", -1),
			loc("route 1"),
			loc("Pallet Town", 3),
		]
			.sort(compareLocations)
			.map((l) => l.locationName);
		expect(sorted).toEqual([
			"Starter",
			"Pallet Town",
			"route 1",
			"Route 2",
			"Route 10",
		]);
	});

	it("falls back to case-insensitive alphabetical", () => {
		const { db, runId } = setup();
		expect(names(db, runId)).toEqual([
			"Starter",
			"berry Forest",
			"Route 1",
			"Route 2",
			"Viridian Forest",
		]);
	});

	it("puts ordered locations first, then the rest alphabetically", () => {
		const { db, runId } = setup();
		const ids = new Map(
			listGameLocations(db, FIRERED).map((l) => [l.locationName, l.id]),
		);
		setLocationOrder(db, {
			gameId: FIRERED,
			orderedIds: [ids.get("Viridian Forest") ?? 0, ids.get("Route 1") ?? 0],
		});
		expect(names(db, runId)).toEqual([
			"Starter",
			"Viridian Forest",
			"Route 1",
			"berry Forest",
			"Route 2",
		]);
	});

	it("gives every game a Starter", () => {
		const db = testDb();
		const lg = createRun(db, { name: "LG", gameId: 11, rules: "" });
		expect(names(db, lg.id)[0]).toBe("Starter");
	});

	it("includes custom locations only for their run", () => {
		const { db, runId } = setup();
		const other = createRun(db, { name: "Other", gameId: FIRERED, rules: "" });
		addCustomLocation(db, { runId, name: "Gift Eevee", sortOrder: -1 });
		expect(names(db, runId).slice(0, 2)).toEqual(["Starter", "Gift Eevee"]);
		expect(names(db, other.id)).not.toContain("Gift Eevee");
	});

	it("only lists locations for the run's game", () => {
		const db = testDb();
		const run = createRun(db, { name: "LG", gameId: 11, rules: "" });
		expect(names(db, run.id)).toEqual(["Starter", "Route 1", "Route 2"]);
	});
});

describe("encounters", () => {
	const locationId = (
		db: ReturnType<typeof testDb>,
		runId: number,
		name: string,
	) => {
		const loc = listRunLocations(db, runId).find(
			(l) => l.locationName === name,
		);
		if (!loc) throw new Error(`no location ${name}`);
		return loc.locationId;
	};

	it("puts new catches in the box and keeps one encounter per location", () => {
		const { db, runId } = setup();
		const route1 = locationId(db, runId, "Route 1");
		saveEncounter(db, {
			runId,
			locationId: route1,
			speciesId: 16,
			nickname: "Birb",
			outcome: "caught",
		});
		saveEncounter(db, {
			runId,
			locationId: route1,
			speciesId: 19,
			nickname: "Rat",
			outcome: "caught",
		});
		const caught = listCaught(db, runId);
		expect(caught).toHaveLength(1);
		expect(caught[0]).toMatchObject({
			speciesName: "Rattata",
			nickname: "Rat",
			state: "box",
		});
	});

	it("clears state when the outcome is not caught", () => {
		const { db, runId } = setup();
		const route1 = locationId(db, runId, "Route 1");
		const base = { runId, locationId: route1, speciesId: 16, nickname: "" };
		saveEncounter(db, { ...base, outcome: "caught" });
		saveEncounter(db, { ...base, outcome: "failed" });
		const row = listRunLocations(db, runId).find(
			(l) => l.locationId === route1,
		);
		expect(row).toMatchObject({ outcome: "failed", state: null });
		expect(listCaught(db, runId)).toHaveLength(0);
	});

	it("rejects locations from another game", () => {
		const db = testDb();
		const lg = createRun(db, { name: "LG", gameId: 11, rules: "" });
		const fr = createRun(db, { name: "FR", gameId: FIRERED, rules: "" });
		const forest = locationId(db, fr.id, "Viridian Forest");
		expect(() =>
			saveEncounter(db, {
				runId: lg.id,
				locationId: forest,
				speciesId: 1,
				nickname: "",
				outcome: "caught",
			}),
		).toThrow(/not part of this run/);
	});

	it("caps the party at 6 and records cause of death", () => {
		const { db, runId } = setup();
		const ids = Array.from({ length: 7 }, (_, i) => {
			const loc = addCustomLocation(db, {
				runId,
				name: `Spot ${i}`,
				sortOrder: null,
			});
			saveEncounter(db, {
				runId,
				locationId: loc.id,
				speciesId: 19,
				nickname: `R${i}`,
				outcome: "caught",
			});
			return listCaught(db, runId).at(-1)?.id ?? 0;
		});

		for (const id of ids.slice(0, 6)) {
			setPokemonState(db, {
				encounterId: id,
				state: "party",
				causeOfDeath: "",
			});
		}
		expect(() =>
			setPokemonState(db, {
				encounterId: ids[6],
				state: "party",
				causeOfDeath: "",
			}),
		).toThrow(/Party is full/);

		setPokemonState(db, {
			encounterId: ids[0],
			state: "dead",
			causeOfDeath: "Crit from Brock's Onix",
		});
		setPokemonState(db, {
			encounterId: ids[6],
			state: "party",
			causeOfDeath: "",
		});

		const dead = listCaught(db, runId).find((c) => c.id === ids[0]);
		expect(dead).toMatchObject({
			state: "dead",
			causeOfDeath: "Crit from Brock's Onix",
		});
		expect(listRuns(db)[0]).toMatchObject({ party: 6, box: 0, dead: 1 });
	});

	it("stores the chosen rule type for dual-type catches", () => {
		const { db, runId } = setup();
		const route1 = locationId(db, runId, "Route 1");
		const base = { runId, locationId: route1, nickname: "" };
		saveEncounter(db, {
			...base,
			speciesId: 16,
			outcome: "caught",
			ruleType: "flying",
		});
		expect(listCaught(db, runId)[0]).toMatchObject({ ruleType: "flying" });

		// switching to a species without that type drops the choice
		saveEncounter(db, {
			...base,
			speciesId: 1,
			outcome: "caught",
			ruleType: "flying",
		});
		expect(listCaught(db, runId)[0]).toMatchObject({ ruleType: null });

		// single-type species pick their own type
		saveEncounter(db, { ...base, speciesId: 19, outcome: "caught" });
		expect(listCaught(db, runId)[0]).toMatchObject({ ruleType: "normal" });
	});
});

describe("evolution", () => {
	function catchOne(speciesId: number, ruleType: string | null = null) {
		const { db, runId } = setup();
		const loc = addCustomLocation(db, { runId, name: "Spot", sortOrder: null });
		saveEncounter(db, {
			runId,
			locationId: loc.id,
			speciesId,
			nickname: "",
			outcome: "caught",
			ruleType,
		});
		const mon = listCaught(db, runId)[0];
		return { db, runId, mon };
	}

	it("lists every evolution option", () => {
		const { mon } = catchOne(133);
		expect(mon.evolutions.map((e) => e.name)).toEqual(["Vaporeon", "Jolteon"]);
		expect(catchOne(1).mon.evolutions).toEqual([]);
	});

	it("includes base stats, the slug, and how to evolve in the run's game", () => {
		const { mon } = catchOne(133);
		expect(mon).toMatchObject({
			speciesSlug: "eevee",
			hp: 55,
			attack: 55,
			defense: 50,
			specialAttack: 45,
			specialDefense: 65,
			speed: 55,
		});
		const [vaporeon, jolteon] = mon.evolutions;
		expect(vaporeon).toMatchObject({
			methods: [{ trigger: "use-item", item: "water-stone" }],
			varies: false,
		});
		expect(jolteon).toMatchObject({ methods: [], varies: false });
	});

	it("keeps the rule type by default and lets a dual type switch", () => {
		const { db, runId, mon } = catchOne(129);
		expect(mon.ruleType).toBe("water");
		evolvePokemon(db, { encounterId: mon.id, speciesId: 130, ruleType: null });
		expect(listCaught(db, runId)[0]).toMatchObject({
			speciesName: "Gyarados",
			ruleType: "water",
		});

		const again = catchOne(129);
		evolvePokemon(again.db, {
			encounterId: again.mon.id,
			speciesId: 130,
			ruleType: "flying",
		});
		expect(listCaught(again.db, again.runId)[0].ruleType).toBe("flying");
	});

	it("takes the new type when evolving into a single type", () => {
		const { db, runId, mon } = catchOne(133);
		evolvePokemon(db, { encounterId: mon.id, speciesId: 135, ruleType: null });
		expect(listCaught(db, runId)[0]).toMatchObject({
			speciesName: "Jolteon",
			ruleType: "electric",
		});
	});

	it("rejects species that aren't an evolution, and dead Pokémon", () => {
		const { db, mon } = catchOne(16, "flying");
		expect(() =>
			evolvePokemon(db, {
				encounterId: mon.id,
				speciesId: 130,
				ruleType: null,
			}),
		).toThrow(/isn't an evolution/);
		setPokemonState(db, {
			encounterId: mon.id,
			state: "dead",
			causeOfDeath: "",
		});
		expect(() =>
			evolvePokemon(db, { encounterId: mon.id, speciesId: 17, ruleType: null }),
		).toThrow(/Only living/);
	});
});

describe("forms", () => {
	const ROTOM = 479;
	const HEAT_ROTOM = 10058;
	const WASH_ROTOM = 10059;
	const ALOLAN_RATTATA = 10193;
	const ALOLAN_RATICATE = 10194;

	function catchForm(
		speciesId: number,
		formId: number | null,
		ruleType: string | null = null,
	) {
		const { db, runId } = setup();
		const loc = addCustomLocation(db, { runId, name: "Spot", sortOrder: null });
		saveEncounter(db, {
			runId,
			locationId: loc.id,
			speciesId,
			formId,
			nickname: "",
			outcome: "caught",
			ruleType,
		});
		const mon = () => listCaught(db, runId)[0];
		return { db, runId, locationId: loc.id, mon };
	}

	it("shows a form's name, types and stats in place of the species'", () => {
		const { db, runId, mon } = catchForm(ROTOM, HEAT_ROTOM, "fire");
		expect(mon()).toMatchObject({
			speciesId: ROTOM,
			formId: HEAT_ROTOM,
			speciesName: "Heat Rotom",
			speciesSlug: "rotom",
			types: ["electric", "fire"],
			ruleType: "fire",
			attack: 65,
		});
		expect(listRunLocations(db, runId).find((l) => l.formId)).toMatchObject({
			speciesName: "Heat Rotom",
			speciesTypes: ["electric", "fire"],
		});
		expect(exportEncounters(db, runId).encounters[0]).toMatchObject({
			speciesName: "Heat Rotom",
			types: ["electric", "fire"],
		});
	});

	it("rejects a form of another species", () => {
		expect(() => catchForm(16, HEAT_ROTOM)).toThrow(/forms/);
	});

	it("drops the form when the species is cleared", () => {
		const { db, runId, locationId } = catchForm(19, ALOLAN_RATTATA);
		saveEncounter(db, {
			runId,
			locationId,
			speciesId: null,
			formId: ALOLAN_RATTATA,
			nickname: "",
			outcome: "failed",
		});
		expect(listRunLocations(db, runId).find((l) => l.encounterId)?.formId).toBe(
			null,
		);
	});

	it("offers form changes only for species that can change form", () => {
		expect(catchForm(ROTOM, null, "ghost").mon().forms).toEqual([
			{ id: null, name: "Rotom", types: ["electric", "ghost"] },
			{ id: HEAT_ROTOM, name: "Heat Rotom", types: ["electric", "fire"] },
			{ id: WASH_ROTOM, name: "Wash Rotom", types: ["electric", "water"] },
		]);
		expect(catchForm(19, ALOLAN_RATTATA).mon().forms).toEqual([]);
	});

	it("changes form, keeping the rule type when the new form has it", () => {
		const { db, mon } = catchForm(ROTOM, null, "electric");
		setPokemonForm(db, {
			encounterId: mon().id,
			formId: WASH_ROTOM,
			ruleType: null,
		});
		expect(mon()).toMatchObject({
			formId: WASH_ROTOM,
			types: ["electric", "water"],
			ruleType: "electric",
		});

		// ghost isn't a Wash Rotom type, so a new one has to be picked
		const ghost = catchForm(ROTOM, null, "ghost");
		setPokemonForm(ghost.db, {
			encounterId: ghost.mon().id,
			formId: HEAT_ROTOM,
			ruleType: null,
		});
		expect(ghost.mon().ruleType).toBe(null);

		setPokemonForm(db, { encounterId: mon().id, formId: null, ruleType: null });
		expect(mon()).toMatchObject({ formId: null, speciesName: "Rotom" });
		expect(() =>
			setPokemonForm(db, {
				encounterId: mon().id,
				formId: ALOLAN_RATTATA,
				ruleType: null,
			}),
		).toThrow(/forms/);
	});

	it("lists each evolution form, suggesting the same kind of form", () => {
		const alolan = catchForm(19, ALOLAN_RATTATA, "dark").mon();
		expect(
			alolan.evolutions.map((e) => [e.name, e.formId, e.suggested]),
		).toEqual([
			["Raticate", null, false],
			["Alolan Raticate", ALOLAN_RATICATE, true],
		]);
		const kanto = catchForm(19, null).mon();
		expect(kanto.evolutions.map((e) => [e.name, e.suggested])).toEqual([
			["Raticate", true],
			["Alolan Raticate", false],
		]);
	});

	it("evolves into a form", () => {
		const { db, mon } = catchForm(19, ALOLAN_RATTATA, "dark");
		evolvePokemon(db, {
			encounterId: mon().id,
			speciesId: 20,
			formId: ALOLAN_RATICATE,
			ruleType: null,
		});
		expect(mon()).toMatchObject({
			speciesName: "Alolan Raticate",
			formId: ALOLAN_RATICATE,
			ruleType: "dark",
		});
		expect(() =>
			evolvePokemon(db, {
				encounterId: mon().id,
				speciesId: 20,
				formId: ALOLAN_RATTATA,
				ruleType: null,
			}),
		).toThrow();
	});
});

describe("resolveRuleType", () => {
	it("only applies to caught Pokémon", () => {
		expect(resolveRuleType(null, ["normal"], "normal")).toBeNull();
	});

	it("auto-picks for single types and validates dual types", () => {
		expect(resolveRuleType("box", ["normal"], null)).toBe("normal");
		expect(resolveRuleType("party", ["grass", "poison"], "poison")).toBe(
			"poison",
		);
		expect(resolveRuleType("party", ["grass", "poison"], "fire")).toBeNull();
		expect(resolveRuleType("dead", ["grass", "poison"], null)).toBeNull();
	});
});

describe("setPokemonTraits", () => {
	const catchRattata = () => {
		const { db, runId } = setup();
		const locationId =
			listRunLocations(db, runId).find((l) => l.locationName === "Route 1")
				?.locationId ?? 0;
		const save = (changes: Partial<Parameters<typeof saveEncounter>[1]> = {}) =>
			saveEncounter(db, {
				runId,
				locationId,
				speciesId: 19,
				nickname: "",
				outcome: "caught",
				...changes,
			});
		save();
		const mon = () => listCaught(db, runId)[0];
		return { db, runId, save, mon };
	};

	it("records each trait on its own and keeps them when re-saving", () => {
		const { db, runId, save, mon } = catchRattata();
		expect(mon()).toMatchObject({ ability: null, nature: null });
		const encounterId = mon().id;
		setPokemonTraits(db, { encounterId, ability: { slot: 2 } });
		setPokemonTraits(db, { encounterId, nature: "Jolly" });
		save({ nickname: "Rat" });
		expect(mon()).toMatchObject({
			nickname: "Rat",
			ability: "Guts",
			nature: "Jolly",
		});
		expect(exportEncounters(db, runId).encounters[0]).toMatchObject({
			ability: "Guts",
			nature: "Jolly",
		});

		setPokemonTraits(db, { encounterId, ability: null });
		expect(mon()).toMatchObject({ ability: null, nature: "Jolly" });
	});

	it("carries the ability slot through evolution", () => {
		const { db, mon } = catchRattata();
		const encounterId = mon().id;
		setPokemonTraits(db, {
			encounterId,
			ability: { slot: 2 },
			nature: "Jolly",
		});
		evolvePokemon(db, { encounterId, speciesId: 20, ruleType: null });
		expect(mon()).toMatchObject({ ability: "Hustle", nature: "Jolly" });
	});

	it("clears what no longer applies when the encounter changes", () => {
		const { db, save, mon } = catchRattata();
		const traits = { ability: { slot: 2 }, nature: "Jolly" };
		setPokemonTraits(db, { encounterId: mon().id, ...traits });
		save({ formId: 10193 });
		expect(mon()).toMatchObject({ ability: null, nature: "Jolly" });

		save();
		setPokemonTraits(db, { encounterId: mon().id, ...traits });
		save({ outcome: "failed" });
		save();
		expect(mon()).toMatchObject({ ability: null, nature: null });
	});

	it("records any ability, keeping it through evolution", () => {
		const { db, runId, save, mon } = catchRattata();
		const encounterId = mon().id;
		const wonderGuard = { ability: { name: "Wonder Guard" } };
		setPokemonTraits(db, { encounterId, ability: { slot: 2 } });
		setPokemonTraits(db, { encounterId, ...wonderGuard });
		setPokemonTraits(db, { encounterId, nature: "Jolly" });
		save({ nickname: "Rat" });
		evolvePokemon(db, { encounterId, speciesId: 20, ruleType: null });
		expect(mon()).toMatchObject({ ability: "Wonder Guard", nature: "Jolly" });
		expect(exportEncounters(db, runId).encounters[0].ability).toBe(
			"Wonder Guard",
		);

		// a normal ability replaces it, and clearing leaves neither behind
		setPokemonTraits(db, { encounterId, ability: { slot: 1 } });
		expect(mon().ability).toBe("Intimidate");
		setPokemonTraits(db, { encounterId, ...wonderGuard });
		setPokemonTraits(db, { encounterId, ability: null });
		expect(mon().ability).toBeNull();

		setPokemonTraits(db, { encounterId, ...wonderGuard });
		save({ speciesId: 16 });
		expect(mon().ability).toBeNull();
		expect(() =>
			setPokemonTraits(db, { encounterId, ability: { name: "Nope" } }),
		).toThrow("Unknown ability");
	});

	it("stays shiny through re-saving and evolution, until it's not a catch", () => {
		const { db, runId, save, mon } = catchRattata();
		const encounterId = mon().id;
		expect(mon().shiny).toBe(false);
		setPokemonTraits(db, { encounterId, shiny: true });
		setPokemonTraits(db, { encounterId, nature: "Jolly" });
		save({ nickname: "Rat" });
		evolvePokemon(db, { encounterId, speciesId: 20, ruleType: null });
		expect(mon()).toMatchObject({ shiny: true, nature: "Jolly" });
		expect(exportEncounters(db, runId).encounters[0].shiny).toBe(true);
		expect(
			listRunLocations(db, runId).find((l) => l.encounterId === encounterId)
				?.shiny,
		).toBe(true);

		setPokemonTraits(db, { encounterId, shiny: false });
		expect(mon()).toMatchObject({ shiny: false, nature: "Jolly" });

		setPokemonTraits(db, { encounterId, shiny: true });
		save({ outcome: "failed" });
		save();
		expect(mon().shiny).toBe(false);
	});

	it("lists each ability name once", () => {
		expect(listAbilities(testDb())).toEqual(["As One", "Guts", "Wonder Guard"]);
	});

	it("uses the form's abilities", () => {
		const { save, mon } = catchRattata();
		save({ formId: 10193 });
		expect(mon().abilities.map((a) => a.name)).toEqual(["Gluttony"]);
	});

	it("rejects abilities not in this game, unknown natures and non-catches", () => {
		const { db, runId, save, mon } = catchRattata();
		save({ speciesId: 16 });
		const encounterId = mon().id;
		// Tangled Feet arrived in gen 4; FireRed is gen 3
		expect(() =>
			setPokemonTraits(db, { encounterId, ability: { slot: 2 } }),
		).toThrow(/ability/);
		expect(() =>
			setPokemonTraits(db, { encounterId, nature: "Grumpy" }),
		).toThrow("Unknown nature");
		save({ outcome: "failed" });
		expect(listCaught(db, runId)).toEqual([]);
		expect(() =>
			setPokemonTraits(db, { encounterId, nature: "Jolly" }),
		).toThrow(/Only caught/);
	});
});

describe("exportEncounters", () => {
	const locationId = (
		db: ReturnType<typeof testDb>,
		runId: number,
		name: string,
	) =>
		listRunLocations(db, runId).find((l) => l.locationName === name)
			?.locationId ?? 0;

	it("exports only logged encounters, in location order", () => {
		const { db, runId } = setup();
		saveEncounter(db, {
			runId,
			locationId: locationId(db, runId, "Route 2"),
			speciesId: null,
			nickname: "",
			outcome: "missed",
		});
		saveEncounter(db, {
			runId,
			locationId: locationId(db, runId, "Route 1"),
			speciesId: 16,
			nickname: "Birdie",
			outcome: "caught",
			ruleType: "flying",
		});

		const { run, encounters } = exportEncounters(db, runId);

		expect(run).toEqual({ name: "Test", game: "FireRed", status: "active" });
		expect(encounters).toEqual([
			{
				location: "Route 1",
				speciesName: "Pidgey",
				types: ["normal", "flying"],
				ability: null,
				nature: null,
				shiny: false,
				nickname: "Birdie",
				outcome: "caught",
				state: "box",
				ruleType: "flying",
				causeOfDeath: "",
				loggedAt: expect.any(Date),
			},
			{
				location: "Route 2",
				speciesName: null,
				types: null,
				ability: null,
				nature: null,
				shiny: false,
				nickname: "",
				outcome: "missed",
				state: null,
				ruleType: null,
				causeOfDeath: "",
				loggedAt: expect.any(Date),
			},
		]);
	});

	it("leaves out other runs' encounters", () => {
		const { db, runId } = setup();
		const other = createRun(db, { name: "Other", gameId: FIRERED, rules: "" });
		saveEncounter(db, {
			runId: other.id,
			locationId: locationId(db, other.id, "Route 1"),
			speciesId: 19,
			nickname: "",
			outcome: "caught",
		});

		expect(exportEncounters(db, runId).encounters).toEqual([]);
	});

	it("throws for an unknown run", () => {
		const { db } = setup();
		expect(() => exportEncounters(db, 999)).toThrow("Run not found");
	});
});

describe("battles", () => {
	const LEAFGREEN = 11;
	const setupBattle = () => {
		const { db, runId } = setup();
		const { id } = addGameBattle(db, {
			gameId: FIRERED,
			name: "Brock",
			levelCap: 14,
		});
		const battle = (r = runId) =>
			listRunLocations(db, r).find((l) => l.locationId === id);
		return { db, runId, id, battle };
	};

	it("toggles completion for one run only", () => {
		const { db, runId, id, battle } = setupBattle();
		const other = createRun(db, { name: "Other", gameId: FIRERED, rules: "" });
		expect(battle()?.completedAt).toBeNull();

		setBattleCompleted(db, { runId, locationId: id, completed: true });
		setBattleCompleted(db, { runId, locationId: id, completed: true });
		expect(battle()?.completedAt).toBeInstanceOf(Date);
		expect(battle(other.id)?.completedAt).toBeNull();

		setBattleCompleted(db, { runId, locationId: id, completed: false });
		expect(battle()?.completedAt).toBeNull();
	});

	it("rejects completing a location or another game's battle", () => {
		const { db, runId } = setupBattle();
		const route = listRunLocations(db, runId).find(
			(l) => l.locationName === "Route 1",
		);
		const elsewhere = addGameBattle(db, {
			gameId: LEAFGREEN,
			name: "Misty",
			levelCap: 21,
		});
		for (const locationId of [route?.locationId ?? 0, elsewhere.id]) {
			expect(() =>
				setBattleCompleted(db, { runId, locationId, completed: true }),
			).toThrow(/Battle is not part of this run/);
		}
	});

	it("rejects saving an encounter on a battle", () => {
		const { db, runId, id } = setupBattle();
		expect(() =>
			saveEncounter(db, {
				runId,
				locationId: id,
				speciesId: null,
				nickname: "",
				outcome: "missed",
			}),
		).toThrow(/Location is not part of this run/);
	});

	it("keeps a hidden battle visible only in runs that completed it", () => {
		const { db, runId, id, battle } = setupBattle();
		const other = createRun(db, { name: "Other", gameId: FIRERED, rules: "" });
		setBattleCompleted(db, { runId, locationId: id, completed: true });
		setLocationHidden(db, { locationId: id, hidden: true });
		expect(battle()).toBeDefined();
		expect(battle(other.id)).toBeUndefined();
	});

	it("exports battles in game order without changing encounters", () => {
		const { db, runId, id } = setupBattle();
		const misty = addGameBattle(db, {
			gameId: FIRERED,
			name: "Misty",
			levelCap: null,
		});
		const route = listRunLocations(db, runId).find(
			(l) => l.locationName === "Route 1",
		);
		setLocationOrder(db, { gameId: FIRERED, orderedIds: [misty.id, id] });
		setBattleCompleted(db, { runId, locationId: id, completed: true });
		saveEncounter(db, {
			runId,
			locationId: route?.locationId ?? 0,
			speciesId: null,
			nickname: "",
			outcome: "missed",
		});

		const { battles, encounters } = exportEncounters(db, runId);
		expect(battles).toEqual([
			{ name: "Misty", levelCap: null, completedAt: null },
			{ name: "Brock", levelCap: 14, completedAt: expect.any(Date) },
		]);
		expect(encounters.map((e) => e.location)).toEqual(["Route 1"]);
	});

	it("deletes completions along with the run", () => {
		const { db, runId, id } = setupBattle();
		setBattleCompleted(db, { runId, locationId: id, completed: true });
		deleteRun(db, runId);
		const row = listGameLocations(db, FIRERED).find((l) => l.id === id);
		expect(row?.completionCount).toBe(0);
	});
});
