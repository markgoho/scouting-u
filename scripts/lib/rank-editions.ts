import { Glob } from "bun";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  compareRequirements,
  hasTextChange,
  type ChangeRow,
  type RequirementNode,
} from "../../hugo/_vendor/github.com/markgoho/uni-theme/assets/ts/requirement-diff.ts";

const DATA = join(import.meta.dir, "../../hugo/data");
export const CURRENT_DIR = join(DATA, "ranks/scouts-bsa");
/** rank-editions/<year>/<slug>.json: a rank's data as it was that year. */
export const EDITIONS_DIR = join(DATA, "rank-editions");
/** Built from the two above by build-requirement-changes.ts; not committed. */
export const CHANGES_DIR = join(DATA, "rank-changes");

type RankRequirement = {
  path: string;
  text: string;
  list?: { items: string[] };
  children?: RankRequirement[];
};

export type RankData = { requirements: RankRequirement[] };

/** Synced HTML as plain words, without footnote numbers. */
const words = (html: string): string =>
  html
    .replaceAll(/<sup>.*?<\/sup>/gs, "")
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+([.,;:)])/g, "$1");

const toNode = (req: RankRequirement): RequirementNode => ({
  path: req.path,
  text: words([req.text, (req.list?.items ?? []).join("; ")].join(" ")),
  children: (req.children ?? []).map(toNode),
});

/** What changed between two editions, or undefined when nothing did. */
export function compareRanks(
  before: RankData,
  after: RankData,
): ChangeRow[] | undefined {
  const rows = compareRequirements(
    before.requirements.map(toNode),
    after.requirements.map(toNode),
  );
  return rows.some(hasTextChange) ? rows : undefined;
}

export async function listEditions(): Promise<
  { year: string; slug: string }[]
> {
  if (!existsSync(EDITIONS_DIR)) return [];
  const files = await Array.fromAsync(new Glob("*/*.json").scan(EDITIONS_DIR));
  return files.sort().map(file => {
    const [year = "", name = ""] = file.split("/");
    return { year, slug: name.replace(/\.json$/, "") };
  });
}
