import { ChevronsUpDownIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "#/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover";
import type { AbilityChoice, AbilityOption } from "#/lib/abilities";

/**
 * Picks one of the Pokémon's own abilities (by slot), or any ability at all
 * (by name) for runs with randomized abilities.
 */
export function AbilityPicker({
	id,
	value,
	own,
	all,
	disabled,
	onChange,
}: {
	id?: string;
	/** Name of the current ability */
	value: string | null;
	own: AbilityOption[];
	all: string[];
	disabled?: boolean;
	onChange: (choice: AbilityChoice | null) => void;
}) {
	const [open, setOpen] = useState(false);
	const pick = (choice: AbilityChoice | null) => {
		onChange(choice);
		setOpen(false);
	};

	return (
		// modal, or the list can't be scrolled with the wheel inside a dialog
		<Popover open={open} onOpenChange={setOpen} modal>
			<PopoverTrigger asChild>
				<Button
					id={id}
					variant="outline"
					role="combobox"
					aria-expanded={open}
					disabled={disabled}
					className="w-full justify-between font-normal"
				>
					<span className="truncate">{value ?? "Not set"}</span>
					<ChevronsUpDownIcon className="opacity-50" />
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-64 p-0" align="start">
				<Command>
					<CommandInput placeholder="Search abilities…" />
					<CommandList>
						<CommandEmpty>No abilities found.</CommandEmpty>
						{value !== null && (
							<CommandGroup>
								<CommandItem value="__clear" onSelect={() => pick(null)}>
									<span className="text-muted-foreground">Clear</span>
								</CommandItem>
							</CommandGroup>
						)}
						{own.length > 0 && (
							<CommandGroup heading="Normal abilities">
								{own.map((a) => (
									<CommandItem
										key={a.slot}
										value={`${a.name} slot ${a.slot}`}
										onSelect={() => pick({ slot: a.slot })}
									>
										<span className="flex-1">{a.name}</span>
										{a.hidden && (
											<span className="text-xs text-muted-foreground">
												Hidden
											</span>
										)}
									</CommandItem>
								))}
							</CommandGroup>
						)}
						<CommandGroup heading="Any ability (randomized)">
							{all.map((name) => (
								<CommandItem
									key={name}
									value={name}
									onSelect={() => pick({ name })}
								>
									{name}
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
