import { spriteUrls } from "#/lib/sprites";
import { cn } from "#/lib/utils";

export function Sprite({
	speciesId,
	formId,
	shiny,
	name,
	className,
}: {
	speciesId: number | null;
	formId?: number | null;
	shiny?: boolean;
	name?: string | null;
	className?: string;
}) {
	if (!speciesId) {
		return <div className={cn("size-10 shrink-0", className)} />;
	}
	const urls = spriteUrls({ speciesId, formId, shiny });
	return (
		<img
			// a new sprite remounts, so a fallback from the last one doesn't stick
			key={urls[0]}
			src={urls[0]}
			alt={name ?? ""}
			loading="lazy"
			onError={(e) => {
				const img = e.currentTarget;
				const next = urls[urls.findIndex((u) => img.src.endsWith(u)) + 1];
				if (next) img.src = next;
			}}
			className={cn("size-10 shrink-0 [image-rendering:pixelated]", className)}
		/>
	);
}
