/**
 * Pulls games, species (with base stats, abilities and evolution methods), their
 * alternate forms, sprites and
 * per-game locations from PokeAPI and writes
 * them to data/pokedata/*.json and public/sprites/. Run by hand when the data
 * needs refreshing; the output is committed so the app works offline.
 *
 *   pnpm pokedata:fetch
 *
 * Responses are cached in .cache/pokeapi so reruns are cheap.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { EvolutionMethod, SpeciesAbility } from "../src/db/schema";

const API = "https://pokeapi.co/api/v2";
const SPRITE_URL = (id: number) =>
	`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
const SHINY_SPRITE_URL = (id: number) =>
	`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/shiny/${id}.png`;

// Forms that only exist during battle (or as event gimmicks), which a run never
// keeps between fights. PokeAPI flags most as battle-only; these catch the rest
// (Minior's cores show once its shell breaks mid-battle).
const SKIPPED_FORM =
	/-(mega|primal|gmax|totem|eternamax|starter)(-|$)|^minior-(?!.*meteor)/;

const ROOT = path.resolve(import.meta.dirname, "..");
const CACHE_DIR = path.join(ROOT, ".cache/pokeapi");
const OUT_DIR = path.join(ROOT, "data/pokedata");
const SPRITE_DIR = path.join(ROOT, "public/sprites");
const SHINY_SPRITE_DIR = path.join(SPRITE_DIR, "shiny");
const CONCURRENCY = 12;

// Versions that aren't nuzlocke-able main-series games
const EXCLUDED_VERSIONS = new Set([
	"colosseum",
	"xd",
	"champions",
	"red-japan",
	"green-japan",
	"blue-japan",
]);

// DLC versions whose locations belong to the base game
const DLC_TO_BASE: Record<string, string> = {
	"the-isle-of-armor-sword": "sword",
	"the-crown-tundra-sword": "sword",
	"the-isle-of-armor-shield": "shield",
	"the-crown-tundra-shield": "shield",
	"the-teal-mask-scarlet": "scarlet",
	"the-indigo-disk-scarlet": "scarlet",
	"the-teal-mask-violet": "violet",
	"the-indigo-disk-violet": "violet",
	"mega-dimension": "legends-za",
};

// DLC version groups, whose evolution methods belong to the base game
const DLC_GROUP_TO_BASE: Record<string, string> = {
	"the-isle-of-armor": "sword-shield",
	"the-crown-tundra": "sword-shield",
	"the-teal-mask": "scarlet-violet",
	"the-indigo-disk": "scarlet-violet",
	"mega-dimension": "legends-za",
};

type NamedRef = { name: string; url: string };
type LocalizedName = { name: string; language: NamedRef };

// Shared between concurrent callers, so none reads a half-written cache file
const inFlight = new Map<string, Promise<unknown>>();

function getJson<T>(url: string): Promise<T> {
	const pending = inFlight.get(url);
	if (pending) return pending as Promise<T>;
	const request = loadJson<T>(url).finally(() => inFlight.delete(url));
	inFlight.set(url, request);
	return request;
}

async function loadJson<T>(url: string): Promise<T> {
	const key = createHash("sha1").update(url).digest("hex");
	const file = path.join(CACHE_DIR, `${key}.json`);
	if (existsSync(file)) return JSON.parse(await readFile(file, "utf8"));

	for (let attempt = 1; ; attempt++) {
		const res = await fetch(url);
		if (res.ok) {
			const text = await res.text();
			await writeFile(file, text);
			return JSON.parse(text);
		}
		if (attempt >= 4) throw new Error(`${res.status} fetching ${url}`);
		await new Promise((r) => setTimeout(r, 500 * attempt));
	}
}

async function mapLimit<T, R>(
	items: T[],
	fn: (item: T) => Promise<R>,
	label: string,
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	let done = 0;
	await Promise.all(
		Array.from({ length: CONCURRENCY }, async () => {
			while (next < items.length) {
				const i = next++;
				results[i] = await fn(items[i]);
				done++;
				if (done % 100 === 0 || done === items.length) {
					process.stdout.write(`\r  ${label}: ${done}/${items.length}`);
				}
			}
		}),
	);
	process.stdout.write("\n");
	return results;
}

const englishName = (names: LocalizedName[], fallback: string) =>
	names.find((n) => n.language.name === "en")?.name ?? fallback;

const idFromUrl = (url: string) => Number(url.split("/").filter(Boolean).pop());

async function fetchGames() {
	const list = await getJson<{ results: NamedRef[] }>(
		`${API}/version?limit=1000`,
	);
	const versions = list.results.filter(
		(v) => !EXCLUDED_VERSIONS.has(v.name) && !(v.name in DLC_TO_BASE),
	);
	const games = await mapLimit(
		versions,
		async (v) => {
			const version = await getJson<{
				id: number;
				name: string;
				names: LocalizedName[];
				version_group: NamedRef;
			}>(v.url);
			const group = await getJson<{
				generation: NamedRef;
				order: number;
				regions: NamedRef[];
			}>(version.version_group.url);
			return {
				id: version.id,
				slug: version.name,
				name: englishName(version.names, version.name),
				generation: idFromUrl(group.generation.url),
				versionGroup: version.version_group.name,
				versionGroupOrder: group.order,
				regions: group.regions.map((r) => r.name),
			};
		},
		"games",
	);
	return games.sort((a, b) => a.id - b.id);
}

type EvolutionDetail = {
	version_group: NamedRef | null;
	trigger: NamedRef;
	min_level: number | null;
	item: NamedRef | null;
	held_item: NamedRef | null;
	known_move: NamedRef | null;
	known_move_type: NamedRef | null;
	location: NamedRef | null;
	region: NamedRef | null;
	time_of_day: string;
	gender: number | null;
	min_happiness: number | null;
	min_affection: number | null;
	min_beauty: number | null;
	relative_physical_stats: number | null;
	party_species: NamedRef | null;
	party_type: NamedRef | null;
	trade_species: NamedRef | null;
	needs_overworld_rain: boolean;
	turn_upside_down: boolean;
	used_move: NamedRef | null;
	min_move_count: number | null;
	min_steps: number | null;
	min_damage_taken: number | null;
};

type ChainLink = {
	species: NamedRef;
	evolution_details: EvolutionDetail[];
	evolves_to: ChainLink[];
};

const STAT_KEYS: Record<string, string> = {
	hp: "hp",
	attack: "attack",
	defense: "defense",
	"special-attack": "specialAttack",
	"special-defense": "specialDefense",
	speed: "speed",
};

type GroupInfo = { order: number; generation: number; name: string };

type Stats = Record<
	"hp" | "attack" | "defense" | "specialAttack" | "specialDefense" | "speed",
	number
>;

type AbilitySlot = {
	slot: number;
	is_hidden: boolean;
	// null in past_abilities when the slot was empty back then
	ability: NamedRef | null;
};

type PokemonJson = {
	id: number;
	name: string;
	abilities: AbilitySlot[];
	// what differed up to and including a generation; only the changed slots
	past_abilities?: { generation: NamedRef; abilities: AbilitySlot[] }[];
	types: { slot: number; type: NamedRef }[];
	stats: { base_stat: number; stat: NamedRef }[];
	forms: NamedRef[];
};

type PokemonFormJson = {
	id: number;
	name: string;
	form_name: string;
	is_default: boolean;
	is_battle_only: boolean;
	is_mega: boolean;
	types: { slot: number; type: NamedRef }[];
	names: LocalizedName[];
	form_names: LocalizedName[];
	sprites: { front_default: string | null; front_shiny: string | null };
};

export type FormJson = {
	id: number; // PokeAPI pokemon-form id; above every species id
	speciesId: number;
	slug: string;
	// "Heat Rotom", "Alolan Rattata"
	name: string;
	// "Heat", "Alolan Form"
	formName: string;
	types: string[];
	abilities: SpeciesAbility[];
	sprite: string | null;
	shinySprite: string | null;
} & Stats;

const toStats = (pokemon: PokemonJson) =>
	Object.fromEntries(
		pokemon.stats.flatMap((st) =>
			st.stat.name in STAT_KEYS
				? [[STAT_KEYS[st.stat.name], st.base_stat]]
				: [],
		),
	) as Stats;

const toTypes = (types: { slot: number; type: NamedRef }[]) =>
	[...types].sort((a, b) => a.slot - b.slot).map((t) => t.type.name);

/** Each ability slot, split by generation where PokeAPI says it changed. */
async function toAbilities(pokemon: PokemonJson): Promise<SpeciesAbility[]> {
	const past = (pokemon.past_abilities ?? [])
		.map((p) => ({
			generation: idFromUrl(p.generation.url),
			abilities: p.abilities,
		}))
		.sort((a, b) => a.generation - b.generation);
	const slots = new Set(
		[...pokemon.abilities, ...past.flatMap((p) => p.abilities)].map(
			(a) => a.slot,
		),
	);
	const result: SpeciesAbility[] = [];
	for (const slot of [...slots].sort((a, b) => a - b)) {
		let minGeneration: number | undefined;
		const add = async (a: AbilitySlot | undefined, maxGeneration?: number) => {
			if (!a?.ability) return;
			const data = await getJson<{ names: LocalizedName[] }>(a.ability.url);
			result.push({
				slot,
				name: englishName(data.names, a.ability.name),
				hidden: a.is_hidden,
				...(minGeneration && { minGeneration }),
				...(maxGeneration && { maxGeneration }),
			});
		};
		for (const p of past) {
			const was = p.abilities.find((a) => a.slot === slot);
			if (!was) continue;
			await add(was, p.generation);
			minGeneration = p.generation + 1;
		}
		await add(pokemon.abilities.find((a) => a.slot === slot));
	}
	return result;
}

/**
 * A species' alternate forms that differ in types or base stats: regional
 * forms, Rotom's appliances, Arceus' plates and so on. Battle-only and purely
 * cosmetic forms (Unown letters, Pikachu's caps) are left out.
 */
async function fetchForms(
	speciesId: number,
	speciesName: string,
	varieties: { is_default: boolean; pokemon: NamedRef }[],
): Promise<FormJson[]> {
	const seen = new Set<string>();
	const forms: FormJson[] = [];
	// default variety first, so its default form claims its types and stats
	const ordered = [...varieties].sort(
		(a, b) => Number(b.is_default) - Number(a.is_default),
	);
	for (const v of ordered) {
		const pokemon = await getJson<PokemonJson>(v.pokemon.url);
		const stats = toStats(pokemon);
		const abilities = await toAbilities(pokemon);
		for (const ref of pokemon.forms) {
			const form = await getJson<PokemonFormJson>(ref.url);
			const types = toTypes(form.types.length ? form.types : pokemon.types);
			const key = JSON.stringify([types, stats]);
			if (seen.has(key)) continue;
			seen.add(key);
			if (v.is_default && form.is_default) continue;
			if (
				form.is_battle_only ||
				form.is_mega ||
				SKIPPED_FORM.test(form.name) ||
				// ??? Arceus, a leftover from the old Curse type
				types.includes("unknown")
			)
				continue;
			const formName = englishName(
				form.form_names,
				form.form_name
					.split("-")
					.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
					.join(" "),
			);
			forms.push({
				id: form.id,
				speciesId,
				slug: form.name,
				name: englishName(form.names, `${speciesName} (${formName})`),
				formName,
				types,
				abilities,
				sprite: form.sprites.front_default,
				shinySprite: form.sprites.front_shiny,
				...stats,
			});
		}
	}
	return forms;
}

async function toMethod(
	d: EvolutionDetail,
	groups: Map<string, GroupInfo>,
): Promise<EvolutionMethod> {
	const name = d.version_group?.name;
	const vg = name ? (DLC_GROUP_TO_BASE[name] ?? name) : null;
	const group = vg ? groups.get(vg) : undefined;
	const m: EvolutionMethod = {
		versionGroup: vg,
		versionGroupName: group?.name ?? null,
		versionGroupOrder: group?.order ?? 0,
		generation: group?.generation ?? null,
		trigger: d.trigger.name,
	};
	// Only keep the conditions that apply, so the JSON stays small
	const set = <K extends keyof EvolutionMethod>(
		key: K,
		value: EvolutionMethod[K] | null | undefined | false | "",
	) => {
		if (
			value !== null &&
			value !== undefined &&
			value !== false &&
			value !== ""
		)
			m[key] = value as EvolutionMethod[K];
	};
	set("minLevel", d.min_level);
	set("item", d.item?.name);
	set("heldItem", d.held_item?.name);
	set("knownMove", d.known_move?.name);
	set("knownMoveType", d.known_move_type?.name);
	set("location", d.location?.name);
	if (d.location) {
		const loc = await getJson<{ region: NamedRef | null }>(d.location.url);
		set("locationRegion", loc.region?.name);
	}
	set("region", d.region?.name);
	set("timeOfDay", d.time_of_day);
	set("gender", d.gender === 1 ? "female" : d.gender === 2 ? "male" : null);
	set("minHappiness", d.min_happiness);
	set("minAffection", d.min_affection);
	set("minBeauty", d.min_beauty);
	set("relativePhysicalStats", d.relative_physical_stats);
	set("partySpecies", d.party_species?.name);
	set("partyType", d.party_type?.name);
	set("tradeSpecies", d.trade_species?.name);
	set("needsOverworldRain", d.needs_overworld_rain);
	set("turnUpsideDown", d.turn_upside_down);
	set("usedMove", d.used_move?.name);
	set("minMoveCount", d.min_move_count);
	set("minSteps", d.min_steps);
	set("minDamageTaken", d.min_damage_taken);
	return m;
}

async function fetchSpecies() {
	const groups = await getJson<{ results: NamedRef[] }>(
		`${API}/version-group?limit=100`,
	);
	const groupInfo = new Map<string, GroupInfo>();
	await mapLimit(
		groups.results,
		async (g) => {
			const group = await getJson<{
				order: number;
				generation: NamedRef;
				versions: NamedRef[];
			}>(g.url);
			// "Sun/Moon", for labelling methods borrowed from another game
			const versions = await Promise.all(
				group.versions.map(async (v) => {
					const version = await getJson<{ names: LocalizedName[] }>(v.url);
					return englishName(version.names, v.name);
				}),
			);
			groupInfo.set(g.name, {
				order: group.order,
				generation: idFromUrl(group.generation.url),
				name: versions.join("/"),
			});
		},
		"version groups",
	);

	const list = await getJson<{ results: NamedRef[] }>(
		`${API}/pokemon-species?limit=2000`,
	);
	const species = await mapLimit(
		list.results,
		async (s) => {
			const data = await getJson<{
				id: number;
				name: string;
				names: LocalizedName[];
				evolves_from_species: NamedRef | null;
				evolution_chain: { url: string } | null;
				varieties: { is_default: boolean; pokemon: NamedRef }[];
			}>(s.url);
			const variety =
				data.varieties.find((v) => v.is_default) ?? data.varieties[0];
			const pokemon = await getJson<PokemonJson>(variety.pokemon.url);
			const name = englishName(data.names, data.name);
			return {
				id: data.id,
				slug: data.name,
				name,
				evolvesFromId: data.evolves_from_species
					? idFromUrl(data.evolves_from_species.url)
					: null,
				chainUrl: data.evolution_chain?.url ?? null,
				forms: await fetchForms(data.id, name, data.varieties),
				abilities: await toAbilities(pokemon),
				...toStats(pokemon),
			};
		},
		"species",
	);

	// Evolution methods live on the chains, keyed to the species they lead to
	const chainUrls = [
		...new Set(species.flatMap((s) => (s.chainUrl ? [s.chainUrl] : []))),
	];
	const methodsById = new Map<number, EvolutionMethod[]>();
	const chains = await mapLimit(
		chainUrls,
		(url) => getJson<{ chain: ChainLink }>(url),
		"evolution chains",
	);
	const walk = async (link: ChainLink) => {
		const methods = await Promise.all(
			link.evolution_details.map((d) => toMethod(d, groupInfo)),
		);
		// PokeAPI repeats a method once per evolved form (Alcremie has 63)
		const unique = [
			...new Map(methods.map((m) => [JSON.stringify(m), m])).values(),
		];
		methodsById.set(idFromUrl(link.species.url), unique);
		for (const next of link.evolves_to) await walk(next);
	};
	for (const c of chains) await walk(c.chain);

	// Types come from the 18 /type endpoints rather than 1000+ /pokemon calls.
	// Default forms share the species' id, so anything above maxId is an alt form.
	const maxId = Math.max(...species.map((s) => s.id));
	const typeList = await getJson<{ results: NamedRef[] }>(`${API}/type`);
	const typesById = new Map<number, { slot: number; type: string }[]>();
	for (const t of typeList.results) {
		const type = await getJson<{
			name: string;
			pokemon: { slot: number; pokemon: NamedRef }[];
		}>(t.url);
		for (const p of type.pokemon) {
			const id = idFromUrl(p.pokemon.url);
			if (id > maxId) continue;
			const entry = typesById.get(id) ?? [];
			entry.push({ slot: p.slot, type: type.name });
			typesById.set(id, entry);
		}
	}

	const forms = species.flatMap((s) => s.forms);
	const rows = species
		.map(({ chainUrl: _, forms: __, ...s }) => ({
			...s,
			types: (typesById.get(s.id) ?? [])
				.sort((a, b) => a.slot - b.slot)
				.map((t) => t.type),
			evolutionMethods: s.evolvesFromId ? (methodsById.get(s.id) ?? []) : [],
		}))
		.sort((a, b) => a.id - b.id);
	return { species: rows, forms: forms.sort((a, b) => a.id - b.id) };
}

/** Every main-series ability, including ones only Megas have. */
async function fetchAbilities() {
	const list = await getJson<{ results: NamedRef[] }>(
		`${API}/ability?limit=1000`,
	);
	const abilities = await mapLimit(
		list.results,
		(a) =>
			getJson<{
				id: number;
				name: string;
				names: LocalizedName[];
				is_main_series: boolean;
			}>(a.url),
		"abilities",
	);
	return abilities
		.filter((a) => a.is_main_series)
		.map((a) => ({ id: a.id, name: englishName(a.names, a.name) }))
		.sort((a, b) => a.id - b.id);
}

async function fetchLocations(gameSlugs: Set<string>) {
	const list = await getJson<{ results: NamedRef[] }>(
		`${API}/location-area?limit=5000`,
	);
	const areas = await mapLimit(
		list.results,
		(a) =>
			getJson<{
				location: NamedRef;
				pokemon_encounters: {
					version_details: { version: NamedRef }[];
				}[];
			}>(a.url),
		"location areas",
	);

	// location slug -> set of game slugs it has encounters in
	const gamesByLocation = new Map<
		string,
		{ url: string; games: Set<string> }
	>();
	for (const area of areas) {
		const entry = gamesByLocation.get(area.location.name) ?? {
			url: area.location.url,
			games: new Set<string>(),
		};
		for (const enc of area.pokemon_encounters) {
			for (const vd of enc.version_details) {
				const slug = DLC_TO_BASE[vd.version.name] ?? vd.version.name;
				if (gameSlugs.has(slug)) entry.games.add(slug);
			}
		}
		gamesByLocation.set(area.location.name, entry);
	}

	const withGames = [...gamesByLocation.entries()].filter(
		([, v]) => v.games.size > 0,
	);
	const locations = await mapLimit(
		withGames,
		async ([slug, { url, games }]) => {
			const data = await getJson<{ names: LocalizedName[] }>(url);
			return {
				slug,
				name: englishName(data.names, slug),
				games: [...games].sort(),
			};
		},
		"locations",
	);
	return locations.sort((a, b) => a.slug.localeCompare(b.slug));
}

async function downloadSprites(
	dir: string,
	sprites: { id: number; url: string }[],
) {
	let missing = 0;
	await mapLimit(
		sprites,
		async ({ id, url }) => {
			const file = path.join(dir, `${id}.png`);
			if (existsSync(file)) return;
			const res = await fetch(url);
			if (!res.ok) {
				missing++;
				return;
			}
			await writeFile(file, Buffer.from(await res.arrayBuffer()));
		},
		"sprites",
	);
	if (missing) console.warn(`  ${missing} sprites not found`);
}

async function writeOut(name: string, data: unknown) {
	await writeFile(
		path.join(OUT_DIR, `${name}.json`),
		`${JSON.stringify(data, null, "\t")}\n`,
	);
}

async function main() {
	await mkdir(CACHE_DIR, { recursive: true });
	await mkdir(OUT_DIR, { recursive: true });
	await mkdir(SHINY_SPRITE_DIR, { recursive: true });

	console.log("Fetching games…");
	const games = await fetchGames();
	await writeOut("games", games);

	console.log("Fetching species…");
	const { species, forms } = await fetchSpecies();
	await writeOut("species", species);
	await writeOut(
		"forms",
		forms.map(({ sprite: _, shinySprite: __, ...f }) => f),
	);

	console.log("Fetching abilities…");
	const abilities = await fetchAbilities();
	await writeOut("abilities", abilities);

	console.log("Fetching locations…");
	const locations = await fetchLocations(new Set(games.map((g) => g.slug)));
	await writeOut("locations", locations);

	console.log("Downloading sprites…");
	// Form sprites share the folder: form ids start above every species id
	await downloadSprites(SPRITE_DIR, [
		...species.map((s) => ({ id: s.id, url: SPRITE_URL(s.id) })),
		...forms.flatMap((f) => (f.sprite ? [{ id: f.id, url: f.sprite }] : [])),
	]);
	console.log("Downloading shiny sprites…");
	await downloadSprites(SHINY_SPRITE_DIR, [
		...species.map((s) => ({ id: s.id, url: SHINY_SPRITE_URL(s.id) })),
		...forms.flatMap((f) =>
			f.shinySprite ? [{ id: f.id, url: f.shinySprite }] : [],
		),
	]);

	console.log(
		`Done: ${games.length} games, ${species.length} species, ${forms.length} forms, ${abilities.length} abilities, ${locations.length} locations`,
	);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
