/**
 * Species whose form can be changed outside battle at any time (Rotom's
 * appliances, Shaymin's Gracidea, Arceus' plates…), so the Team tab offers a
 * "Change form" button. Every other form is fixed when it's caught or evolves.
 */
export const CHANGEABLE_FORM_SPECIES = new Set([
	"deoxys",
	"rotom",
	"giratina",
	"shaymin",
	"arceus",
	"dialga",
	"palkia",
	"tornadus",
	"thundurus",
	"landorus",
	"kyurem",
	"hoopa",
	"oricorio",
	"silvally",
	"zygarde",
	"necrozma",
	"calyrex",
	"enamorus",
	"ogerpon",
]);

/** "rattata-alola" of "rattata" -> "-alola"; "" for the default form. */
export function formSuffix(speciesSlug: string, formSlug: string | null) {
	if (!formSlug) return "";
	return formSlug.startsWith(`${speciesSlug}-`)
		? formSlug.slice(speciesSlug.length)
		: formSlug;
}
