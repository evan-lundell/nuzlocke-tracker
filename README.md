# Nuzlocke Tracker

A small self-hosted tracker for Pokémon Nuzlocke runs. Track multiple runs, log one encounter per location, and move catches between party, box, and graveyard.

Built with TanStack Start (React 19), SQLite + Drizzle, Tailwind v4 and shadcn/ui. All Pokémon data and sprites are bundled, so it works without internet access.

## Development

```sh
pnpm install
pnpm dev          # http://localhost:3000, DB at ./data/nuzlocke.db
pnpm test         # vitest
pnpm typecheck
pnpm check        # biome lint + format check (pnpm format to fix)
```

Schema changes: edit `src/db/schema.ts`, then run `pnpm db:generate --name <change>`. Migrations in `drizzle/` are applied automatically on startup.

### Layout

- `src/routes/` — pages (file-based routing) and `api/health`
- `src/server/*.server.ts` — DB logic (server-only, unit tested)
- `src/server/*.functions.ts` — `createServerFn` wrappers called by routes
- `src/db/` — schema, connection, and the reference-data seeder
- `data/pokedata/` — bundled games/species/locations JSON (generated)
- `public/sprites/` — bundled sprites, with shiny ones in `shiny/` (generated)

## Pokémon data

`pnpm pokedata:fetch` pulls games, species, sprites and per-game locations from PokeAPI into `data/pokedata/` and `public/sprites/`. The output is committed, so you only need to rerun it to refresh the data. Responses are cached in `.cache/`.

On startup the app loads that data into SQLite. Your runs and location edits are never touched.

### Forms

Alternate forms that change a Pokémon's types or base stats are included: regional forms (Alolan, Galarian, Hisuian, Paldean), Rotom's appliances, Oricorio's styles, Arceus and Silvally types, and so on. Battle-only forms (Megas, Gigantamax, Aegislash's Blade Forme) and cosmetic ones (Unown, Vivillon) are left out.

- **Encounters:** each form is its own entry in the Pokémon picker ("Alolan Rattata"). It counts as the same evolution line for dupes.
- **Evolving:** the Evolve dialog lists each form the Pokémon can evolve into and starts on the same kind of form (Alolan Rattata → Alolan Raticate).
- **Changing form:** Pokémon that can switch forms outside battle (Rotom, Shaymin, Oricorio, Arceus, the Forces of Nature and others, listed in `src/lib/forms.ts`) get a **Form** button on the Team tab. If the new form drops the type that counts for the type rule, pick a new one.

PokeAPI has no location data for Brilliant Diamond/Shining Pearl, Legends: Arceus, Scarlet/Violet or Legends: Z-A. Those games start with only Starter until you add locations on the Locations page.

### Natures and abilities

Open **Info** on a Pokémon in the Team tab to record its nature and ability. Games without natures or abilities don't ask.

- **Normal abilities** lists what the Pokémon can have in the run's game (Gengar has Levitate through Gen 6, Cursed Body after). The ability follows its slot when the Pokémon evolves, as it does in the games.
- **Any ability** lists every ability in the series, for runs with randomized abilities. It stays the same when the Pokémon evolves, so pick again if your randomizer changes it.

Changing the Pokémon on the Encounters tab clears its ability.

### Shiny Pokémon

Caught a shiny? Tick **Shiny** under **Info** on the Team tab. It gets a star on the Team tab, uses its shiny sprite everywhere (including the Hall of Fame), and stays shiny when it evolves or changes form. Gen 1 games don't have shinies, so they don't ask.

### Locations admin

The **Locations** page (header link, or "Edit locations" on a run's Encounters tab) manages each game's location list for all runs of that game:

- **Order**: drag rows into play order, or type a new number into a row's position and press Enter to jump it there (keyboard dragging works too: focus a handle, Space, arrows, Space). "Order all" moves everything into the ordered list so you can start dragging. Unordered locations come after ordered ones, in natural alphabetical order (Route 2 before Route 10).
- **Rename** awkward PokeAPI names.
- **Hide** locations you never use. A hidden location still shows in any run that already logged an encounter there.
- **Add** locations, which is how you fill in games with no PokeAPI data. Added locations can be deleted while no run has logged an encounter there.

### Battles

Gym leaders and other important battles are added by hand on the same page, because PokeAPI has no trainer data. Give a battle a name and an optional level cap, then drag it between locations. Battles can be renamed, reordered and hidden like locations, for every run of that game, and can be deleted until a run has completed them.

On a run's Encounters tab, tick a battle to mark it completed for that run. The tab shows the current level cap, taken from the first battle in order that isn't completed and has a cap. Keep battles in the ordered list, since an unordered battle sorts alphabetically after everything else and can make this cap wrong.

Every game also has a built-in **Starter** encounter that is always first. Per-run custom locations (gift Pokémon, fossils, static encounters, etc.) are added from a run's Encounters tab.

Location and battle edits live in the database, so back up `nuzlocke.db` to keep them. Reseeding (on startup, or after `pnpm pokedata:fetch`) only inserts new locations and never overwrites names, order or visibility.

## Deployment

Each push to `main` runs checks, then builds `ghcr.io/<owner>/nuzlocke-tracker:latest` (plus a `sha-xxxxxxx` tag) for linux/amd64. Pushing a `v1.2.3` tag also publishes `1.2.3`.

On the server:

```sh
mkdir -p nuzlocke && cd nuzlocke
# copy docker-compose.yml here
mkdir -p data && sudo chown 1000:1000 data   # container runs as uid 1000
docker compose up -d
```

To update: `docker compose pull && docker compose up -d`.

The running build is shown in the page footer and at `/api/health` (`version` is the git tag for tagged releases, `commit` is the full SHA). Images are tagged `latest`, `sha-<short commit>`, and `<version>` for `v*` git tags; pin one of the immutable tags in `docker-compose.yml` to stay on a specific build.

The SQLite database lives at `./data/nuzlocke.db`. To back it up, stop the container and copy the file, or run `sqlite3 data/nuzlocke.db ".backup backup.db"` while it's running.

Environment variables (with defaults in the image): `PORT=3000`, `DATABASE_PATH=/data/nuzlocke.db`.

### Nickname suggestions (optional)

Set `ANTHROPIC_API_KEY` to show a dice button next to each nickname box. It asks Claude (Opus 5.5) for five nicknames that fit the Pokémon, its types, where it was caught, and the names already on your team, with an optional theme. Each roll costs roughly 1¢ in API usage. Without the key the button is hidden and nothing is sent anywhere. Suggestions respect the game's nickname limit (10 characters through Gen 5, 12 from Gen 6).

Keep the key out of `docker-compose.yml`: put `ANTHROPIC_API_KEY=sk-ant-...` in a `nuzlocke.env` file next to it (`chmod 600`, not committed), uncomment the `env_file` lines, and run `docker compose up -d` (a plain `restart` won't pick up the change). A dedicated key with a low spend limit is a good idea.
