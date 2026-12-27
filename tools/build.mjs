#!/usr/bin/env node
// Zero-dependency production build: validates every level, then copies the static site into dist/.
// The game is plain ES modules with relative URLs, so it needs no bundler and works at any subpath.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { checkIndex, checkLevel } from "../src/levels.js";

const root = new URL("..", import.meta.url).pathname;
const out = join(root, "dist");

const index = checkIndex(JSON.parse(readFileSync(join(root, "levels/index.json"), "utf8")));
if (index.dropped.length) throw new Error(`levels/index.json: ${index.dropped.join("; ")}`);
for (const { id } of index.entries) {
  const res = checkLevel(JSON.parse(readFileSync(join(root, `levels/${id}.json`), "utf8")), id);
  if (!res.ok) throw new Error(`levels/${id}.json: ${res.error}`);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const file of ["index.html", "favicon.svg", "cover.webp"]) {
  if (!existsSync(join(root, file))) throw new Error(`missing ${file}`);
  cpSync(join(root, file), join(out, file));
}
cpSync(join(root, "src"), join(out, "src"), { recursive: true });
mkdirSync(join(out, "levels"));
for (const f of readdirSync(join(root, "levels"))) if (f.endsWith(".json")) cpSync(join(root, "levels", f), join(out, "levels", f));

let bytes = 0;
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); const s = statSync(p); s.isDirectory() ? walk(p) : (bytes += s.size); });
walk(out);
console.log(`built dist/ with ${index.entries.length} levels, ${bytes} bytes`);
