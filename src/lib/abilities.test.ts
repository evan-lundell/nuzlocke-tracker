import { describe, expect, it } from "vitest";
import { abilitiesForGame, abilityInSlot } from "./abilities";

const gengar = [
	{ slot: 1, name: "Levitate", hidden: false, maxGeneration: 6 },
	{ slot: 1, name: "Cursed Body", hidden: false, minGeneration: 7 },
];
const pidgey = [
	{ slot: 1, name: "Keen Eye", hidden: false },
	{ slot: 2, name: "Tangled Feet", hidden: false, minGeneration: 4 },
	{ slot: 3, name: "Big Pecks", hidden: true },
];
const names = (
	abilities: typeof pidgey,
	generation: number,
	versionGroup = "any",
) =>
	abilitiesForGame(abilities, { generation, versionGroup }).map((a) => a.name);

describe("abilitiesForGame", () => {
	it("follows changes between generations", () => {
		expect(names(gengar, 6)).toEqual(["Levitate"]);
		expect(names(gengar, 7)).toEqual(["Cursed Body"]);
		expect(names(pidgey, 3)).toEqual(["Keen Eye"]);
		expect(names(pidgey, 4)).toEqual(["Keen Eye", "Tangled Feet"]);
		expect(names(pidgey, 5)).toEqual(["Keen Eye", "Tangled Feet", "Big Pecks"]);
	});

	it("is empty for games without abilities", () => {
		expect(names(pidgey, 2)).toEqual([]);
		expect(names(pidgey, 8, "legends-arceus")).toEqual([]);
	});
});

describe("abilityInSlot", () => {
	const options = [{ slot: 1, name: "Keen Eye", hidden: false }];
	it("falls back to the first ability when the slot is empty", () => {
		expect(abilityInSlot(options, 2)?.name).toBe("Keen Eye");
		expect(abilityInSlot(options, null)).toBeNull();
		expect(abilityInSlot([], 1)).toBeNull();
	});
});
