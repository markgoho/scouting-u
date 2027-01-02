/**
 * Keeps the outgoing edition of every rank whose requirements changed, so the
 * site can still show it. Run it after the sync that brought the new edition
 * in, before committing:
 *
 *   bun run sync:edition 2027          sync, then keep what was there as 2026
 *   bun scripts/keep-edition.ts 2027 [--ref <commit>]
 *
 * The outgoing text is read from --ref (default HEAD).
 */
import { $, Glob } from "bun";
import { join } from "node:path";
import {
  compareRanks,
  CURRENT_DIR,
  EDITIONS_DIR,
  type RankData,
} from "./lib/rank-editions.ts";

const [next = "", ...flags] = process.argv.slice(2);
if (!/^20\d\d$/.test(next)) {
  console.error(
    "Usage: bun scripts/keep-edition.ts <new edition's year> [--ref <commit>]",
  );
  process.exit(1);
}
const refFlag = flags.indexOf("--ref");
const ref = refFlag === -1 ? "HEAD" : (flags[refFlag + 1] ?? "HEAD");
const year = String(Number(next) - 1);

const kept: string[] = [];
const files = await Array.fromAsync(new Glob("*.json").scan(CURRENT_DIR));
for (const file of files.sort()) {
  const target = Bun.file(join(EDITIONS_DIR, year, file));
  // A second sync in the same year must not overwrite the outgoing text.
  if (await target.exists()) continue;
  const old = await $`git show ${ref}:hugo/data/ranks/scouts-bsa/${file}`
    .nothrow()
    .quiet();
  if (old.exitCode !== 0) continue;
  const before = JSON.parse(old.stdout.toString()) as RankData;
  const after = (await Bun.file(join(CURRENT_DIR, file)).json()) as RankData;
  if (!compareRanks(before, after)) continue;
  await Bun.write(
    target,
    `${JSON.stringify({ ...before, edition: { year, next } }, undefined, 2)}\n`,
  );
  kept.push(file.replace(/\.json$/, ""));
}
console.log(
  `Kept the ${year} edition of ${kept.length} rank(s): ${kept.join(", ") || "nothing changed"}`,
);
