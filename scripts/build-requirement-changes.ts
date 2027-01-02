/**
 * Compares every kept edition of a rank's requirements with the current one,
 * for the "what changed" pages. Runs before each Hugo build; the output,
 * hugo/data/rank-changes/, is not committed.
 */
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { toPageRows } from "../hugo/_vendor/github.com/markgoho/uni-theme/assets/ts/requirement-diff.ts";
import {
  CHANGES_DIR,
  compareRanks,
  CURRENT_DIR,
  EDITIONS_DIR,
  listEditions,
} from "./lib/rank-editions.ts";

rmSync(CHANGES_DIR, { recursive: true, force: true });
const editions = await listEditions();
for (const { year, slug } of editions) {
  const rows = compareRanks(
    await Bun.file(join(EDITIONS_DIR, year, `${slug}.json`)).json(),
    await Bun.file(join(CURRENT_DIR, `${slug}.json`)).json(),
  );
  if (!rows) {
    console.log(`Same as the current requirements: ${year}/${slug}`);
    continue;
  }
  mkdirSync(join(CHANGES_DIR, year), { recursive: true });
  await Bun.write(
    join(CHANGES_DIR, year, `${slug}.json`),
    JSON.stringify({ rows: toPageRows(rows) }),
  );
}
console.log(
  `Compared ${editions.length} earlier edition(s) with the current requirements.`,
);
