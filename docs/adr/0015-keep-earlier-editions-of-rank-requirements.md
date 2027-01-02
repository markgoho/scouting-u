# Keep earlier editions of rank requirements

**Status**: accepted

Mark's ruling (2027-01-01): show earlier requirement text and what changed, and always default to the latest. A Scout who started work on a rank before its requirements changed may have to finish with the earlier text (Guide to Advancement 4.0.0.1), so the earlier text has to stay readable.

- `hugo/data/rank-editions/<year>/<slug>.json` holds a rank's data as it was that year, only for ranks whose text changed. `bun run sync:edition 2027` syncs, then keeps the outgoing text as the 2026 edition. If you already synced and committed, run `bun scripts/keep-edition.ts 2027 --ref <commit before the sync>`. A sync that only corrects the current text stays a plain `bun run sync:ranks`.
- `content/scouts-bsa/ranks/_content.gotmpl` makes `/requirements/<year>/` and `/requirements/<year>/changes/` from that data. The switch appears only on ranks that have an earlier edition.
- `bun run build:changes` compares the editions before every build; its output is not committed. The comparison, the switch and the change cards are uni-theme's, shared with mbu (ADR 0010).
- An earlier edition's canonical URL is the current page. It is not in the sitemap or the site search.

No rank has an earlier edition yet: the 2027 changes are announced, but Scouting America has not published their text. Which source the current text follows when the API and the published documents differ is a separate question (#137).
