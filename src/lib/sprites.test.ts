import { describe, expect, it } from "vitest";
import { spriteUrls } from "./sprites";

describe("spriteUrls", () => {
	it("uses the normal sprite unless shiny", () => {
		expect(spriteUrls({ speciesId: 19 })).toEqual(["/sprites/19.png"]);
		expect(spriteUrls({ speciesId: 19, shiny: true })).toEqual([
			"/sprites/shiny/19.png",
			"/sprites/19.png",
		]);
	});

	it("falls back to the form's normal sprite before the species'", () => {
		expect(spriteUrls({ speciesId: 19, formId: 10193, shiny: true })).toEqual([
			"/sprites/shiny/10193.png",
			"/sprites/10193.png",
			"/sprites/shiny/19.png",
			"/sprites/19.png",
		]);
	});
});
