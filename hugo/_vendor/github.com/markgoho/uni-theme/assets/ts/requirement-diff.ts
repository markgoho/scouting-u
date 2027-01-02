/**
 * Compares two editions of an award's requirements: which requirement became
 * which, and how its words changed. It only needs a tree of {path, text,
 * children}, so a badge and a rank can both use it.
 *
 * For a consumer's own build scripts, not for the browser: import it from
 * hugo/_vendor/github.com/markgoho/uni-theme/assets/ts/requirement-diff.ts.
 */
export type RequirementNode = {
  path: string;
  text: string;
  children: RequirementNode[];
};

/** "=" words in both editions, "-" only in the earlier, "+" only in the later. */
export type DiffPart = { op: "=" | "-" | "+"; text: string };

/** "titled": the later edition only put a title in front of the same words. */
export type ChangeStatus = "same" | "titled" | "changed" | "added" | "removed";

export type ChangeRow = {
  status: ChangeStatus;
  /** Path in the later edition; absent when removed. */
  path?: string;
  /** Path in the earlier edition; absent when added. */
  from?: string;
  /** The earlier edition's whole text, when the words changed. */
  before?: string;
  parts: DiffPart[];
  children: ChangeRow[];
};

/** Lowest similarity at which two siblings count as one requirement. */
const SAME_PARENT_THRESHOLD = 0.4;
/** A list and the same list written out in one sentence. */
const INLINED_THRESHOLD = 0.8;
/** A requirement that left its parent needs stronger evidence. */
const MOVED_THRESHOLD = 0.65;
const MOVED_MIN_WORDS = 7;
/** Below this share of common words, a word diff is harder to read than both texts. */
const READABLE_DIFF_THRESHOLD = 0.4;
const TITLE_MAX_WORDS = 10;

export function plainText(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** "4" and "four" ask for the same thing. */
const NUMBER_WORDS = new Map(
  "zero one two three four five six seven eight nine ten eleven twelve"
    .split(" ")
    .map((word, number) => [word, String(number)]),
);

const wordKey = (word: string): string => {
  const key = word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return NUMBER_WORDS.get(key) ?? (key || word);
};

/** "land managing" and "land-managing" are equal. */
const joinedKey = (words: string[]): string =>
  words.join("").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const keys = (text: string): string[] =>
  plainText(text).split(" ").filter(Boolean).map(wordKey);

function similarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return a.length === b.length ? 1 : 0;
  const counts = new Map<string, number>();
  for (const word of a) counts.set(word, (counts.get(word) ?? 0) + 1);
  let common = 0;
  for (const word of b) {
    const left = counts.get(word) ?? 0;
    if (left > 0) {
      common += 1;
      counts.set(word, left - 1);
    }
  }
  return (2 * common) / (a.length + b.length);
}

const subtreeText = (node: RequirementNode): string =>
  [node.text, ...node.children.map(subtreeText)].join(" ");

/** Pairs each word of two texts (longest common subsequence). */
export function diffText(before: string, after: string): DiffPart[] {
  const a = plainText(before).split(" ").filter(Boolean);
  const b = plainText(after).split(" ").filter(Boolean);
  const ka = a.map(wordKey);
  const kb = b.map(wordKey);
  // A title put in front often repeats the first word ("Camp Experience. Camp
  // for ..."), which the general case would match in the wrong place.
  const extra = b.length - a.length;
  if (
    a.length > 0 &&
    extra > 0 &&
    ka.every((key, i) => key === kb[extra + i])
  ) {
    return [
      { op: "+", text: b.slice(0, extra).join(" ") },
      { op: "=", text: b.slice(extra).join(" ") },
    ];
  }
  const width = b.length + 1;
  const lcs = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * width + j] =
        ka[i] === kb[j]
          ? lcs[(i + 1) * width + j + 1]! + 1
          : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
    }
  }
  const common = lcs[0]!;
  if (
    (2 * common) / Math.max(1, a.length + b.length) <
    READABLE_DIFF_THRESHOLD
  ) {
    return parts([
      ...a.map((text) => ({ op: "-" as const, text })),
      ...b.map((text) => ({ op: "+" as const, text })),
    ]);
  }

  const words: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && ka[i] === kb[j]) {
      words.push({ op: "=", text: b[j]! });
      i += 1;
      j += 1;
    } else if (
      j >= b.length ||
      (i < a.length && lcs[(i + 1) * width + j]! >= lcs[i * width + j + 1]!)
    ) {
      words.push({ op: "-", text: a[i]! });
      i += 1;
    } else {
      words.push({ op: "+", text: b[j]! });
      j += 1;
    }
  }
  return absorbIslands(parts(words));
}

/** Joins neighboring words with the same op, removals before additions. */
function parts(words: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const keep = (text: string): void => {
    const last = out.at(-1);
    if (last?.op === "=") last.text += ` ${text}`;
    else out.push({ op: "=", text });
  };
  const flush = (): void => {
    if (removed.length > 0 && joinedKey(removed) === joinedKey(added)) {
      keep(added.join(" "));
      removed = [];
      added = [];
      return;
    }
    if (removed.length > 0) out.push({ op: "-", text: removed.join(" ") });
    if (added.length > 0) out.push({ op: "+", text: added.join(" ") });
    removed = [];
    added = [];
  };
  for (const { op, text } of words) {
    if (op === "-") removed.push(text);
    else if (op === "+") added.push(text);
    else {
      flush();
      keep(text);
    }
  }
  flush();
  return out;
}

/**
 * One or two shared words between two rewritten stretches ("the", "of a") make
 * confetti, so they join the rewrite on both sides.
 */
function absorbIslands(list: DiffPart[]): DiffPart[] {
  const words = list.flatMap((part, index): DiffPart[] => {
    const isIsland =
      part.op === "=" &&
      index > 0 &&
      index < list.length - 1 &&
      part.text.split(" ").length <= 2;
    return isIsland
      ? [
          { op: "-", text: part.text },
          { op: "+", text: part.text },
        ]
      : [part];
  });
  return parts(words);
}

type Pairing = Map<RequirementNode, RequirementNode>;

/** Best pairs first; a requirement that kept its path wins a near tie. */
function pairSiblings(
  before: RequirementNode[],
  after: RequirementNode[],
  toLater: Pairing,
): void {
  const candidates = before.flatMap((old, i) =>
    after.map((now, j) => {
      const own = similarity(keys(old.text), keys(now.text));
      const whole = similarity(keys(subtreeText(old)), keys(subtreeText(now)));
      const isSameShape = old.children.length > 0 === now.children.length > 0;
      const sameId = old.path.split(".").at(-1) === now.path.split(".").at(-1);
      return {
        old,
        now,
        base: Math.max(
          own,
          isSameShape || whole >= INLINED_THRESHOLD ? whole : 0,
        ),
        score: own + whole + (sameId ? 0.3 : 0) - Math.abs(i - j) * 0.001,
      };
    }),
  );
  candidates.sort((x, y) => y.score - x.score);
  const taken = new Set<RequirementNode>();
  for (const { old, now, base } of candidates) {
    if (base < SAME_PARENT_THRESHOLD || toLater.has(old) || taken.has(now))
      continue;
    toLater.set(old, now);
    taken.add(now);
  }
  for (const old of before) {
    const now = toLater.get(old);
    if (now) pairSiblings(old.children, now.children, toLater);
  }
}

const flatten = (nodes: RequirementNode[]): RequirementNode[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children)]);

function pairMoved(
  before: RequirementNode[],
  after: RequirementNode[],
  toLater: Pairing,
): void {
  const taken = new Set(toLater.values());
  const isLongEnough = (node: RequirementNode): boolean =>
    keys(node.text).length >= MOVED_MIN_WORDS;
  const olds = flatten(before).filter(
    (n) => !toLater.has(n) && isLongEnough(n),
  );
  const nows = flatten(after).filter((n) => !taken.has(n) && isLongEnough(n));
  const candidates = olds
    .flatMap((old) =>
      nows.map((now) => ({
        old,
        now,
        score: similarity(keys(old.text), keys(now.text)),
      })),
    )
    .filter(({ score }) => score >= MOVED_THRESHOLD)
    .sort((x, y) => y.score - x.score);
  for (const { old, now } of candidates) {
    if (toLater.has(old) || taken.has(now)) continue;
    toLater.set(old, now);
    taken.add(now);
    // Its children moved with it.
    pairSiblings(
      old.children.filter((child) => !toLater.has(child)),
      now.children.filter((child) => !taken.has(child)),
      toLater,
    );
    for (const later of toLater.values()) taken.add(later);
  }
}

export function compareRequirements(
  before: RequirementNode[],
  after: RequirementNode[],
): ChangeRow[] {
  const toLater: Pairing = new Map();
  pairSiblings(before, after, toLater);
  pairMoved(before, after, toLater);
  const toEarlier: Pairing = new Map([...toLater].map(([a, b]) => [b, a]));

  const removedRow = (old: RequirementNode): ChangeRow => ({
    status: "removed",
    from: old.path,
    parts: [{ op: "-", text: plainText(old.text) }],
    children: old.children.filter((c) => !toLater.has(c)).map(removedRow),
  });

  const laterRows = (
    nodes: RequirementNode[],
    oldSiblings: RequirementNode[],
  ): ChangeRow[] => {
    const entries = nodes.map((now) => {
      const old = toEarlier.get(now);
      const diff: DiffPart[] = old
        ? diffText(old.text, now.text)
        : [{ op: "+", text: plainText(now.text) }];
      const row: ChangeRow = {
        status: old ? wordingStatus(diff) : "added",
        path: now.path,
        ...(old ? { from: old.path } : {}),
        ...(old && wordingStatus(diff) === "changed"
          ? { before: plainText(old.text) }
          : {}),
        parts: diff,
        children: laterRows(now.children, old?.children ?? []),
      };
      return { row, now };
    });
    // A removed requirement goes after the sibling it used to follow.
    const out = entries.map(({ row }) => row);
    let anchor: ChangeRow | undefined;
    for (const old of oldSiblings) {
      const now = toLater.get(old);
      if (now) {
        anchor = entries.find((entry) => entry.now === now)?.row ?? anchor;
        continue;
      }
      const row = removedRow(old);
      out.splice(anchor ? out.indexOf(anchor) + 1 : 0, 0, row);
      anchor = row;
    }
    return out;
  };
  return laterRows(after, before);
}

function wordingStatus(diff: DiffPart[]): ChangeStatus {
  if (diff.every((part) => part.op === "=")) return "same";
  const [first, second] = diff;
  const isTitle =
    diff.length === 2 &&
    first?.op === "+" &&
    second?.op === "=" &&
    /[.?!:]$/.test(first.text) &&
    first.text.split(" ").length <= TITLE_MAX_WORDS;
  return isTitle ? "titled" : "changed";
}

/** Whether a Scout has to do, or read, something else in this requirement. */
export function hasTextChange(row: ChangeRow): boolean {
  return (
    (row.status !== "same" && row.status !== "titled") ||
    row.children.some(hasTextChange)
  );
}

/** A row as the site's templates read it. */
export type PageRow = Omit<ChangeRow, "children"> & {
  has_change: boolean;
  /** Set when the row stands for several unchanged siblings. */
  through?: { path: string; from: string };
  children: PageRow[];
};

const lastSegment = (path = ""): string => path.split(".").at(-1) ?? "";

/**
 * Shortens a comparison for reading: neighboring subrequirements that did not
 * change become one row, unless one of them moved to another letter.
 */
export function toPageRows(rows: ChangeRow[], depth = 1): PageRow[] {
  const out: PageRow[] = [];
  let canExtend = false;
  for (const row of rows) {
    const has_change = hasTextChange(row);
    const isQuiet =
      depth > 1 &&
      !has_change &&
      lastSegment(row.path) === lastSegment(row.from);
    const last = out.at(-1);
    if (isQuiet && canExtend && last) {
      last.through = { path: row.path ?? "", from: row.from ?? "" };
      continue;
    }
    out.push({
      ...row,
      has_change,
      ...(isQuiet
        ? {
            status: "same",
            parts: [{ op: "=", text: "Unchanged." }],
            children: [],
          }
        : { children: toPageRows(row.children, depth + 1) }),
    });
    canExtend = isQuiet;
  }
  return out;
}
