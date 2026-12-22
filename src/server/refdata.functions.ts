import { createServerFn } from "@tanstack/react-start";
import { getDb } from "#/db/client.server";
import { listAbilities, listGames, listSpecies } from "./refdata.server";

export const getGamesFn = createServerFn().handler(() => listGames(getDb()));

export const getAbilitiesFn = createServerFn().handler(() =>
	listAbilities(getDb()),
);

export const getSpeciesFn = createServerFn().handler(() =>
	listSpecies(getDb()),
);
