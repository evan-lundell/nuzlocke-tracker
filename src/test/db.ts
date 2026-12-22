import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDb } from "#/db/client.server";
import { seedRefdata } from "#/db/seed-refdata.server";

export const fixture = {
	games: [
		{
			id: 10,
			slug: "firered",
			name: "FireRed",
			generation: 3,
			versionGroup: "firered-leafgreen",
			versionGroupOrder: 11,
			regions: ["kanto"],
		},
		{
			id: 11,
			slug: "leafgreen",
			name: "LeafGreen",
			generation: 3,
			versionGroup: "firered-leafgreen",
			versionGroupOrder: 11,
			regions: ["kanto"],
		},
	],
	species: [
		{ id: 1, slug: "bulbasaur", name: "Bulbasaur", types: ["grass", "poison"] },
		{
			id: 16,
			slug: "pidgey",
			name: "Pidgey",
			types: ["normal", "flying"],
			abilities: [
				{ slot: 1, name: "Keen Eye", hidden: false },
				{ slot: 2, name: "Tangled Feet", hidden: false, minGeneration: 4 },
				{ slot: 3, name: "Big Pecks", hidden: true, minGeneration: 5 },
			],
		},
		{
			id: 17,
			slug: "pidgeotto",
			name: "Pidgeotto",
			types: ["normal", "flying"],
			evolvesFromId: 16,
		},
		{
			id: 19,
			slug: "rattata",
			name: "Rattata",
			types: ["normal"],
			abilities: [
				{ slot: 1, name: "Run Away", hidden: false },
				{ slot: 2, name: "Guts", hidden: false },
			],
		},
		{
			id: 20,
			slug: "raticate",
			name: "Raticate",
			types: ["normal"],
			abilities: [
				{ slot: 1, name: "Intimidate", hidden: false },
				{ slot: 2, name: "Hustle", hidden: false },
			],
			evolvesFromId: 19,
		},
		{ id: 129, slug: "magikarp", name: "Magikarp", types: ["water"] },
		{
			id: 130,
			slug: "gyarados",
			name: "Gyarados",
			types: ["water", "flying"],
			evolvesFromId: 129,
		},
		{
			id: 133,
			slug: "eevee",
			name: "Eevee",
			types: ["normal"],
			hp: 55,
			attack: 55,
			defense: 50,
			specialAttack: 45,
			specialDefense: 65,
			speed: 55,
		},
		{
			id: 134,
			slug: "vaporeon",
			name: "Vaporeon",
			types: ["water"],
			evolvesFromId: 133,
			evolutionMethods: [
				{
					versionGroup: "red-blue",
					versionGroupName: "Red/Blue",
					versionGroupOrder: 3,
					generation: 1,
					trigger: "use-item",
					item: "water-stone",
				},
				// from a later game than FireRed, so it shouldn't show there
				{
					versionGroup: "sword-shield",
					versionGroupName: "Sword/Shield",
					versionGroupOrder: 22,
					generation: 8,
					trigger: "level-up",
					minLevel: 99,
				},
			],
		},
		{
			id: 135,
			slug: "jolteon",
			name: "Jolteon",
			types: ["electric"],
			evolvesFromId: 133,
		},
		{
			id: 479,
			slug: "rotom",
			name: "Rotom",
			types: ["electric", "ghost"],
			hp: 50,
			attack: 50,
			defense: 77,
			specialAttack: 95,
			specialDefense: 77,
			speed: 91,
		},
	],
	forms: [
		{
			id: 10058,
			speciesId: 479,
			slug: "rotom-heat",
			name: "Heat Rotom",
			formName: "Heat Rotom",
			types: ["electric", "fire"],
			hp: 50,
			attack: 65,
			defense: 107,
			specialAttack: 105,
			specialDefense: 107,
			speed: 86,
		},
		{
			id: 10059,
			speciesId: 479,
			slug: "rotom-wash",
			name: "Wash Rotom",
			formName: "Wash Rotom",
			types: ["electric", "water"],
		},
		{
			id: 10193,
			speciesId: 19,
			slug: "rattata-alola",
			name: "Alolan Rattata",
			formName: "Alolan Form",
			types: ["dark", "normal"],
			abilities: [{ slot: 1, name: "Gluttony", hidden: false }],
		},
		{
			id: 10194,
			speciesId: 20,
			slug: "raticate-alola",
			name: "Alolan Raticate",
			formName: "Alolan Form",
			types: ["dark", "normal"],
		},
	],
	abilities: [
		{ id: 62, name: "Guts" },
		{ id: 25, name: "Wonder Guard" },
		// two abilities share this name
		{ id: 266, name: "As One" },
		{ id: 267, name: "As One" },
	],
	locations: [
		{ slug: "kanto-route-1", name: "Route 1", games: ["firered", "leafgreen"] },
		{ slug: "kanto-route-2", name: "Route 2", games: ["firered", "leafgreen"] },
		{ slug: "viridian-forest", name: "Viridian Forest", games: ["firered"] },
		{ slug: "berry-forest", name: "berry Forest", games: ["firered"] },
	],
};

/** Writes the fixture to a temp pokedata dir. */
export function writePokedata() {
	const dir = mkdtempSync(path.join(tmpdir(), "pokedata-"));
	for (const [name, rows] of Object.entries(fixture)) {
		writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(rows));
	}
	return dir;
}

export function testDb() {
	const db = openDb(":memory:");
	seedRefdata(db, writePokedata());
	return db;
}
