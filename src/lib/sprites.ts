/**
 * A Pokémon's sprite, then what to fall back to when a file is missing: the
 * right form matters more than the right colours.
 */
export function spriteUrls({
	speciesId,
	formId,
	shiny,
}: {
	speciesId: number;
	// an alternate form; null = the species' default form
	formId?: number | null;
	shiny?: boolean;
}) {
	return (formId ? [formId, speciesId] : [speciesId]).flatMap((id) => [
		...(shiny ? [`/sprites/shiny/${id}.png`] : []),
		`/sprites/${id}.png`,
	]);
}
