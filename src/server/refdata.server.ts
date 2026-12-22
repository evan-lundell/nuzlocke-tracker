import { asc } from "drizzle-orm";
import type { Db } from "#/db/client.server";
import { abilities, games, species, speciesForms } from "#/db/schema";

export function listGames(db: Db) {
	return db.select().from(games).orderBy(asc(games.id)).all();
}

/** Every ability's name, alphabetically (a few share a name, e.g. As One). */
export function listAbilities(db: Db) {
	return db
		.selectDistinct({ name: abilities.name })
		.from(abilities)
		.orderBy(asc(abilities.name))
		.all()
		.map((a) => a.name);
}

/** Every species, each with its alternate forms (empty for most). */
export function listSpecies(db: Db) {
	const forms = db
		.select({
			id: speciesForms.id,
			speciesId: speciesForms.speciesId,
			name: speciesForms.name,
			types: speciesForms.types,
		})
		.from(speciesForms)
		.orderBy(asc(speciesForms.id))
		.all();
	return db
		.select({
			id: species.id,
			name: species.name,
			types: species.types,
			evolvesFromId: species.evolvesFromId,
		})
		.from(species)
		.orderBy(asc(species.id))
		.all()
		.map((s) => ({
			...s,
			forms: forms
				.filter((f) => f.speciesId === s.id)
				.map(({ speciesId: _, ...f }) => f),
		}));
}
