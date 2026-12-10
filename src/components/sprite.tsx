import { cn } from "#/lib/utils";

export function Sprite({
	speciesId,
	formId,
	name,
	className,
}: {
	speciesId: number | null;
	// an alternate form's sprite, falling back to the species' if it's missing
	formId?: number | null;
	name?: string | null;
	className?: string;
}) {
	if (!speciesId) {
		return <div className={cn("size-10 shrink-0", className)} />;
	}
	const fallback = `/sprites/${speciesId}.png`;
	return (
		<img
			// a new form remounts, so a fallback from the last one doesn't stick
			key={formId ?? speciesId}
			src={formId ? `/sprites/${formId}.png` : fallback}
			alt={name ?? ""}
			loading="lazy"
			onError={(e) => {
				if (!e.currentTarget.src.endsWith(fallback)) {
					e.currentTarget.src = fallback;
				}
			}}
			className={cn("size-10 shrink-0 [image-rendering:pixelated]", className)}
		/>
	);
}
