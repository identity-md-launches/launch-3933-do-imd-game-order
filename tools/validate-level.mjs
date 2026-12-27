#!/usr/bin/env node
// Check one level file with plain Node: node tools/validate-level.mjs levels/<id>.json
// Prints "ok" and exits 0, or names the problem and exits 1.
// The rules live in src/levels.js, the same code the game runs before it plays a level.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { checkLevel } from "../src/levels.js";

const file = process.argv[2];
if (!file) {
  console.error("usage: node tools/validate-level.mjs levels/<id>.json");
  process.exit(1);
}
let data;
try {
  data = JSON.parse(readFileSync(file, "utf8"));
} catch (error) {
  console.error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const result = checkLevel(data, basename(file).replace(/\.json$/, ""));
if (result.ok) {
  console.log("ok");
  process.exit(0);
}
console.error(`${file}: ${result.error}`);
process.exit(1);
