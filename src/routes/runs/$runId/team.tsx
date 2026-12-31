import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
	ArchiveIcon,
	ExternalLinkIcon,
	InfoIcon,
	RefreshCwIcon,
	SkullIcon,
	SparklesIcon,
	StarIcon,
	UsersIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import { AbilityPicker } from "#/components/ability-picker";
import { RuleTypePicker } from "#/components/rule-type-picker";
import { Sprite } from "#/components/sprite";
import { TypeBadge } from "#/components/type-badge";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import type { PokemonState } from "#/db/schema";
import { formatEvolutionMethod } from "#/lib/evolution-methods";
import { NATURES, natureEffect } from "#/lib/natures";
import { useAction } from "#/lib/use-action";
import { cn } from "#/lib/utils";
import {
	evolvePokemonFn,
	getCaughtFn,
	setPokemonFormFn,
	setPokemonStateFn,
	setPokemonTraitsFn,
} from "#/server/encounters.functions";
import { getAbilitiesFn } from "#/server/refdata.functions";

export const Route = createFileRoute("/runs/$runId/team")({
	loader: async ({ params }) => {
		const [caught, abilities] = await Promise.all([
			getCaughtFn({ data: { runId: Number(params.runId) } }),
			getAbilitiesFn(),
		]);
		return { caught, abilities };
	},
	component: TeamPage,
});

type Mon = Awaited<ReturnType<typeof getCaughtFn>>[number];

const COLUMNS: { state: PokemonState; title: string; empty: string }[] = [
	{ state: "party", title: "Party", empty: "No one in your party." },
	{ state: "box", title: "Box", empty: "Box is empty." },
	{ state: "dead", title: "Graveyard", empty: "No deaths yet." },
];

const MOVES = {
	party: { label: "Party", icon: UsersIcon },
	box: { label: "Box", icon: ArchiveIcon },
	dead: { label: "Died", icon: SkullIcon },
} as const;

function TeamPage() {
	const { caught } = Route.useLoaderData();
	const [setState, pending] = useAction(useServerFn(setPokemonStateFn));
	const [evolve, evolving] = useAction(useServerFn(evolvePokemonFn));
	const [setForm, changingForm] = useAction(useServerFn(setPokemonFormFn));
	const [dying, setDying] = useState<Mon | null>(null);
	const [evolvingMon, setEvolvingMon] = useState<Mon | null>(null);
	const [formMon, setFormMon] = useState<Mon | null>(null);
	// By id, so the dialog shows edits made in it
	const [infoId, setInfoId] = useState<number | null>(null);
	const infoMon = caught.find((m) => m.id === infoId) ?? null;

	const move = (mon: Mon, state: PokemonState) => {
		if (state === "dead") {
			setDying(mon);
			return;
		}
		setState({ data: { encounterId: mon.id, state, causeOfDeath: "" } });
	};

	if (caught.length === 0) {
		return (
			<p className="text-sm text-muted-foreground">
				Nothing caught yet. Log a catch on the Encounters tab.
			</p>
		);
	}

	return (
		<>
			<div className="grid gap-4 md:grid-cols-3">
				{COLUMNS.map((col) => {
					const mons = caught.filter((m) => m.state === col.state);
					return (
						<section key={col.state} className="space-y-2">
							<h2 className="font-semibold">
								{col.title}{" "}
								<span className="font-normal text-muted-foreground">
									{col.state === "party" ? `${mons.length}/6` : mons.length}
								</span>
							</h2>
							{mons.length === 0 ? (
								<p className="text-sm text-muted-foreground">{col.empty}</p>
							) : (
								mons.map((mon) => (
									<MonCard
										key={mon.id}
										mon={mon}
										disabled={pending || evolving || changingForm}
										onMove={(state) => move(mon, state)}
										onEvolve={() => setEvolvingMon(mon)}
										onChangeForm={() => setFormMon(mon)}
										onInfo={() => setInfoId(mon.id)}
									/>
								))
							)}
						</section>
					);
				})}
			</div>

			<InfoDialog mon={infoMon} onClose={() => setInfoId(null)} />

			<EvolveDialog
				key={evolvingMon?.id}
				mon={evolvingMon}
				pending={evolving}
				onClose={() => setEvolvingMon(null)}
				onConfirm={async (speciesId, formId, ruleType) => {
					if (!evolvingMon) return;
					await evolve({
						data: { encounterId: evolvingMon.id, speciesId, formId, ruleType },
					});
					setEvolvingMon(null);
				}}
			/>

			<FormDialog
				key={`form:${formMon?.id}`}
				mon={formMon}
				pending={changingForm}
				onClose={() => setFormMon(null)}
				onConfirm={async (formId, ruleType) => {
					if (!formMon) return;
					const result = await setForm({
						data: { encounterId: formMon.id, formId, ruleType },
					});
					if (result) setFormMon(null);
				}}
			/>

			<CauseOfDeathDialog
				mon={dying}
				onClose={() => setDying(null)}
				onConfirm={async (causeOfDeath) => {
					if (!dying) return;
					await setState({
						data: { encounterId: dying.id, state: "dead", causeOfDeath },
					});
					setDying(null);
				}}
			/>
		</>
	);
}

function MonCard({
	mon,
	disabled,
	onMove,
	onEvolve,
	onChangeForm,
	onInfo,
}: {
	mon: Mon;
	disabled: boolean;
	onMove: (state: PokemonState) => void;
	onEvolve: () => void;
	onChangeForm: () => void;
	onInfo: () => void;
}) {
	const title = mon.nickname || mon.speciesName || "Unknown";
	const traits = [mon.nature, mon.ability].filter(Boolean).join(" · ");

	return (
		<div className="rounded-lg border p-2">
			<div className="flex items-center gap-2">
				<Sprite
					speciesId={mon.speciesId}
					formId={mon.formId}
					shiny={mon.shiny}
					name={mon.speciesName}
					className={mon.state === "dead" ? "grayscale" : undefined}
				/>
				<div className="min-w-0 flex-1">
					<div className="flex items-center gap-1 font-medium">
						<span className="truncate">{title}</span>
						{mon.shiny && <ShinyStar />}
					</div>
					<div className="truncate text-xs text-muted-foreground">
						{mon.nickname && mon.speciesName ? `${mon.speciesName} · ` : ""}
						{mon.locationName}
					</div>
					{traits && (
						<div className="truncate text-xs text-muted-foreground">
							{traits}
						</div>
					)}
				</div>
				<div className="flex gap-1">
					{mon.types?.map((t) => (
						<TypeBadge
							key={t}
							type={t}
							dimmed={mon.ruleType !== null && mon.ruleType !== t}
							title={
								mon.ruleType === t ? "Counts for the type rule" : undefined
							}
						/>
					))}
				</div>
			</div>
			{mon.state === "dead" && mon.causeOfDeath && (
				<p className="mt-1 text-xs text-muted-foreground italic">
					{mon.causeOfDeath}
				</p>
			)}
			<div className="mt-2 flex gap-1">
				{(Object.keys(MOVES) as PokemonState[])
					.filter((s) => s !== mon.state)
					.map((s) => {
						const { label, icon: Icon } = MOVES[s];
						return (
							<Button
								key={s}
								size="sm"
								variant="ghost"
								className="h-7 px-2 text-xs"
								disabled={disabled}
								onClick={() => onMove(s)}
							>
								<Icon /> {label}
							</Button>
						);
					})}
				{mon.speciesId !== null && (
					<Button
						size="sm"
						variant="ghost"
						className="ml-auto h-7 px-2 text-xs"
						onClick={onInfo}
					>
						<InfoIcon /> Info
					</Button>
				)}
				{mon.state !== "dead" && mon.forms.length > 0 && (
					<Button
						size="sm"
						variant="ghost"
						className="h-7 px-2 text-xs"
						disabled={disabled}
						onClick={onChangeForm}
					>
						<RefreshCwIcon /> Form
					</Button>
				)}
				{mon.state !== "dead" && mon.evolutions.length > 0 && (
					<Button
						size="sm"
						variant="ghost"
						className="h-7 px-2 text-xs"
						disabled={disabled}
						onClick={onEvolve}
					>
						<SparklesIcon /> Evolve
					</Button>
				)}
			</div>
		</div>
	);
}

function ShinyStar() {
	return (
		<StarIcon
			role="img"
			aria-label="Shiny"
			className="size-3.5 shrink-0 fill-yellow-400 text-yellow-500"
		/>
	);
}

function EvolveDialog({
	mon,
	pending,
	onClose,
	onConfirm,
}: {
	mon: Mon | null;
	pending: boolean;
	onClose: () => void;
	onConfirm: (
		speciesId: number,
		formId: number | null,
		ruleType: string | null,
	) => Promise<void>;
}) {
	const options = mon?.evolutions ?? [];
	const key = (o: Evolution) => `${o.id}:${o.formId}`;
	// Start on the only option, or the only one in the same kind of form
	const suggested = options.filter((o) => o.suggested);
	const [targetKey, setTargetKey] = useState<string | null>(
		options.length === 1
			? key(options[0])
			: suggested.length === 1
				? key(suggested[0])
				: null,
	);
	const target = options.find((o) => key(o) === targetKey);
	// Keep the current rule type when the evolution still has it
	const [ruleType, setRuleType] = useState<string | null>(null);
	const keptType =
		mon?.ruleType && target?.types.includes(mon.ruleType) ? mon.ruleType : null;
	const chosenType =
		target?.types.length === 1 ? target.types[0] : (ruleType ?? keptType);
	const name = mon?.nickname || mon?.speciesName || "Pokémon";

	return (
		<Dialog open={mon !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent>
				<form
					className="space-y-4"
					onSubmit={async (e) => {
						e.preventDefault();
						if (target && chosenType)
							await onConfirm(target.id, target.formId, chosenType);
					}}
				>
					<DialogHeader>
						<DialogTitle>Evolve {name}</DialogTitle>
					</DialogHeader>

					{options.length > 1 && (
						<fieldset className="grid grid-cols-2 gap-2">
							<legend className="mb-2 text-sm font-medium">Evolves into</legend>
							{options.map((o) => (
								<button
									key={key(o)}
									type="button"
									aria-pressed={key(o) === targetKey}
									onClick={() => {
										setTargetKey(key(o));
										setRuleType(null);
									}}
									className={cn(
										"flex items-center gap-2 rounded-lg border p-2 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
										key(o) === targetKey && "border-foreground/70 bg-accent",
									)}
								>
									<Sprite
										speciesId={o.id}
										formId={o.formId}
										shiny={mon?.shiny}
										name={o.name}
									/>
									<span className="min-w-0">
										<span className="block truncate">{o.name}</span>
										<EvolutionHint evolution={o} />
									</span>
								</button>
							))}
						</fieldset>
					)}

					{target && (
						<div className="space-y-2">
							{options.length === 1 && (
								<div className="flex items-center gap-2">
									<Sprite
										speciesId={target.id}
										formId={target.formId}
										shiny={mon?.shiny}
										name={target.name}
									/>
									<span>
										<span className="block font-medium">{target.name}</span>
										<EvolutionHint evolution={target} />
									</span>
								</div>
							)}
							{target.types.length > 1 && (
								<div className="space-y-1">
									<Label>Type that counts for the type rule</Label>
									<RuleTypePicker
										types={target.types}
										value={chosenType}
										onChange={setRuleType}
									/>
								</div>
							)}
						</div>
					)}

					<DialogFooter>
						<Button type="submit" disabled={!target || !chosenType || pending}>
							<SparklesIcon /> Evolve
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

const STATS = [
	["hp", "HP"],
	["attack", "Attack"],
	["defense", "Defense"],
	["specialAttack", "Sp. Atk"],
	["specialDefense", "Sp. Def"],
	["speed", "Speed"],
] as const;

// Roughly pokemondb's bands
const statColor = (v: number) =>
	v < 50
		? "bg-red-500"
		: v < 80
			? "bg-orange-400"
			: v < 100
				? "bg-yellow-400"
				: v < 130
					? "bg-lime-500"
					: "bg-emerald-500";

type Evolution = Mon["evolutions"][number];

// Alcremie alone has 21 ways; past this, point to Pokémon Database
const MAX_METHODS = 3;

function EvolutionHint({
	evolution: { methods, varies },
}: {
	evolution: Pick<Evolution, "methods" | "varies">;
}) {
	if (methods.length === 0) {
		return (
			<span className="block text-xs text-muted-foreground">
				Not possible in this game
			</span>
		);
	}
	const shown = methods.slice(0, MAX_METHODS);
	const more = methods.length - shown.length;
	return (
		<span className="block text-xs text-muted-foreground">
			{varies && <span className="block italic">Varies by game:</span>}
			{shown.map((m) => {
				const text = formatEvolutionMethod(m);
				return (
					<span key={`${m.versionGroup}:${text}`} className="block">
						{text}
						{varies && m.versionGroupName && ` (${m.versionGroupName})`}
					</span>
				);
			})}
			{more > 0 && (
				<span className="block">
					…and {more} other {more === 1 ? "way" : "ways"}
				</span>
			)}
		</span>
	);
}

// Radix selects can't have an empty value
const NOT_SET = "none";

function TraitsSection({ mon }: { mon: Mon }) {
	const { abilities } = Route.useLoaderData();
	const [setTraits, pending] = useAction(useServerFn(setPokemonTraitsFn));
	if (!mon.hasNature && !mon.hasAbility && !mon.hasShiny) return null;

	return (
		<section className="grid grid-cols-2 gap-2">
			{mon.hasNature && (
				<div className="space-y-1">
					<Label htmlFor="nature">Nature</Label>
					<Select
						value={mon.nature ?? NOT_SET}
						disabled={pending}
						onValueChange={(v) =>
							setTraits({
								data: { encounterId: mon.id, nature: v === NOT_SET ? null : v },
							})
						}
					>
						<SelectTrigger id="nature" className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={NOT_SET}>Not set</SelectItem>
							{NATURES.map((n) => (
								<SelectItem key={n.name} value={n.name}>
									{n.name}{" "}
									<span className="text-muted-foreground">
										{natureEffect(n)}
									</span>
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			)}
			{mon.hasAbility && (
				<div className="min-w-0 space-y-1">
					<Label htmlFor="ability">Ability</Label>
					<AbilityPicker
						id="ability"
						value={mon.ability}
						own={mon.abilities}
						all={abilities}
						disabled={pending}
						onChange={(ability) =>
							setTraits({ data: { encounterId: mon.id, ability } })
						}
					/>
				</div>
			)}
			{mon.hasShiny && (
				<label className="col-span-2 flex w-fit items-center gap-2 text-sm">
					<input
						type="checkbox"
						checked={mon.shiny}
						disabled={pending}
						onChange={(e) =>
							setTraits({
								data: { encounterId: mon.id, shiny: e.target.checked },
							})
						}
					/>
					Shiny
				</label>
			)}
		</section>
	);
}

function InfoDialog({
	mon: openMon,
	onClose,
}: {
	mon: Mon | null;
	onClose: () => void;
}) {
	// Keep showing the last Pokémon while the dialog animates closed
	const last = useRef(openMon);
	if (openMon) last.current = openMon;
	const mon = openMon ?? last.current;
	const stats = mon
		? STATS.map(([key, label]) => ({ key, label, value: mon[key] }))
		: [];
	const hasStats = stats.every((s) => s.value !== null);
	const total = stats.reduce((sum, s) => sum + (s.value ?? 0), 0);

	return (
		<Dialog open={openMon !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<Sprite
							speciesId={mon?.speciesId ?? null}
							formId={mon?.formId}
							shiny={mon?.shiny}
							name={mon?.speciesName}
						/>
						<span className="min-w-0">
							<span className="block truncate">
								{mon?.nickname || mon?.speciesName}
							</span>
							{mon?.nickname && (
								<span className="block text-sm font-normal text-muted-foreground">
									{mon.speciesName}
								</span>
							)}
						</span>
						<span className="ml-auto flex gap-1">
							{mon?.types?.map((t) => (
								<TypeBadge key={t} type={t} />
							))}
						</span>
					</DialogTitle>
				</DialogHeader>

				{mon && <TraitsSection mon={mon} />}

				<section className="space-y-1">
					<h3 className="text-sm font-medium">Base stats</h3>
					{hasStats ? (
						<table className="w-full text-sm">
							<tbody>
								{stats.map((s) => (
									<tr key={s.key}>
										<th className="w-16 py-0.5 pr-2 text-left font-normal text-muted-foreground">
											{s.label}
										</th>
										<td className="w-10 pr-2 text-right tabular-nums">
											{s.value}
										</td>
										<td>
											<div
												className={cn(
													"h-2 rounded-full",
													statColor(s.value ?? 0),
												)}
												// 255 is the highest any base stat goes
												style={{ width: `${((s.value ?? 0) / 255) * 100}%` }}
											/>
										</td>
									</tr>
								))}
								<tr className="border-t">
									<th className="pt-1 pr-2 text-left font-normal text-muted-foreground">
										Total
									</th>
									<td className="pt-1 pr-2 text-right font-medium tabular-nums">
										{total}
									</td>
									<td />
								</tr>
							</tbody>
						</table>
					) : (
						<p className="text-sm text-muted-foreground">No stats available.</p>
					)}
				</section>

				<section className="space-y-1">
					<h3 className="text-sm font-medium">Evolves into</h3>
					{mon?.evolutions.length ? (
						<ul className="space-y-1">
							{mon.evolutions.map((e) => (
								<li
									key={`${e.id}:${e.formId}`}
									className="flex items-center gap-2 text-sm"
								>
									<Sprite
										speciesId={e.id}
										formId={e.formId}
										shiny={mon.shiny}
										name={e.name}
									/>
									<span className="min-w-0">
										<span className="block">{e.name}</span>
										<EvolutionHint evolution={e} />
									</span>
								</li>
							))}
						</ul>
					) : (
						<p className="text-sm text-muted-foreground">
							Doesn't evolve any further.
						</p>
					)}
				</section>

				{mon?.speciesSlug && (
					<DialogFooter>
						<Button variant="outline" asChild>
							<a
								href={`https://pokemondb.net/pokedex/${mon.speciesSlug}`}
								target="_blank"
								rel="noopener noreferrer"
							>
								View on Pokémon Database <ExternalLinkIcon />
							</a>
						</Button>
					</DialogFooter>
				)}
			</DialogContent>
		</Dialog>
	);
}

function FormDialog({
	mon,
	pending,
	onClose,
	onConfirm,
}: {
	mon: Mon | null;
	pending: boolean;
	onClose: () => void;
	onConfirm: (formId: number | null, ruleType: string | null) => Promise<void>;
}) {
	const options = mon?.forms ?? [];
	const [formId, setFormId] = useState<number | null>(mon?.formId ?? null);
	const target = options.find((o) => o.id === formId);
	// Keep the current rule type when the new form still has it
	const [ruleType, setRuleType] = useState<string | null>(null);
	const keptType =
		mon?.ruleType && target?.types.includes(mon.ruleType) ? mon.ruleType : null;
	const chosenType =
		target?.types.length === 1 ? target.types[0] : (ruleType ?? keptType);
	const name = mon?.nickname || mon?.speciesName || "Pokémon";
	const unchanged = formId === (mon?.formId ?? null);

	return (
		<Dialog open={mon !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent>
				<form
					className="space-y-4"
					onSubmit={async (e) => {
						e.preventDefault();
						if (target && chosenType) await onConfirm(target.id, chosenType);
					}}
				>
					<DialogHeader>
						<DialogTitle>Change {name}'s form</DialogTitle>
					</DialogHeader>

					<fieldset className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto p-0.5">
						<legend className="sr-only">Form</legend>
						{options.map((o) => (
							<button
								key={o.id ?? "default"}
								type="button"
								aria-pressed={o.id === formId}
								onClick={() => {
									setFormId(o.id);
									setRuleType(null);
								}}
								className={cn(
									"flex items-center gap-2 rounded-lg border p-2 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
									o.id === formId && "border-foreground/70 bg-accent",
								)}
							>
								<Sprite
									speciesId={mon?.speciesId ?? null}
									formId={o.id}
									shiny={mon?.shiny}
									name={o.name}
								/>
								<span className="min-w-0 space-y-1">
									<span className="block truncate">{o.name}</span>
									<span className="flex gap-1">
										{o.types.map((t) => (
											<TypeBadge key={t} type={t} />
										))}
									</span>
								</span>
							</button>
						))}
					</fieldset>

					{target && target.types.length > 1 && (
						<div className="space-y-1">
							<Label>Type that counts for the type rule</Label>
							<RuleTypePicker
								types={target.types}
								value={chosenType}
								onChange={setRuleType}
							/>
						</div>
					)}

					<DialogFooter>
						<Button
							type="submit"
							disabled={
								!target ||
								!chosenType ||
								pending ||
								(unchanged && chosenType === mon?.ruleType)
							}
						>
							<RefreshCwIcon /> Change form
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function CauseOfDeathDialog({
	mon,
	onClose,
	onConfirm,
}: {
	mon: Mon | null;
	onClose: () => void;
	onConfirm: (cause: string) => Promise<void>;
}) {
	const [cause, setCause] = useState("");

	return (
		<Dialog
			open={mon !== null}
			onOpenChange={(open) => {
				if (!open) onClose();
				setCause("");
			}}
		>
			<DialogContent>
				<form
					className="space-y-4"
					onSubmit={async (e) => {
						e.preventDefault();
						await onConfirm(cause);
						setCause("");
					}}
				>
					<DialogHeader>
						<DialogTitle>
							RIP {mon?.nickname || mon?.speciesName || "Pokémon"}
						</DialogTitle>
					</DialogHeader>
					<div className="space-y-2">
						<Label htmlFor="cause">Cause of death (optional)</Label>
						<Input
							id="cause"
							value={cause}
							onChange={(e) => setCause(e.target.value)}
							placeholder="Crit from Misty's Starmie"
							autoFocus
						/>
					</div>
					<DialogFooter>
						<Button type="submit" variant="destructive">
							Send to graveyard
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
