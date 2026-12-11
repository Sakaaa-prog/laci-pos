import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { colors } from "./tokens";

describe("token desain", () => {
  const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8").toUpperCase();
  it("setiap warna di tokens.ts ada di blok @theme index.css", () => {
    for (const [name, hex] of Object.entries(colors)) {
      expect(css, `warna ${name}`).toContain(hex.toUpperCase());
    }
  });
  it("tidak ada warna @theme yang tidak ada di tokens.ts", () => {
    const hexes = new Set(Object.values(colors).map((h) => h.toUpperCase()));
    const used = css.match(/--COLOR-[A-Z-]+:\s*(#[0-9A-F]{6})/g) ?? [];
    for (const line of used) expect(hexes.has(line.split(":")[1]!.trim()), line).toBe(true);
  });
});
