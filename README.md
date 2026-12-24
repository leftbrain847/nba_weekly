# NBA Weekly Fantasy

Weekly fantasy basketball. Pick two guards, two forwards and a center under a salary cap, submit by Sunday at midnight Eastern, and score every game they play Monday to Sunday.

## Run
```sh
npm ci
npm run dev
```

## Test
```sh
npm run typecheck && npm test && npm run build && npm run build:demo
```

## Deployed
- Day snapshot: `snapshots/2026-12-24 - NBA Weekly Fantasy.html` (frozen; never edited)
- Living version: `live/NBA Weekly Fantasy.html` (every later change runs `npm run live`)

## Data
`src/data/season.json` comes from [hoopR-nba-data](https://github.com/sportsdataverse/hoopR-nba-data) by the SportsDataverse (CC BY 4.0, originally ESPN box scores), trimmed to the stats the game uses. To rebuild it:
```sh
pip install pandas pyarrow
python tools/build_data.py <path to a hoopR-nba-data checkout>
```
This feed is for the free version. A paid version needs a licensed feed: write another builder that emits the same file.

Not affiliated with or endorsed by the NBA, its teams or its players. No player photos or team logos are used.

## Layout
Built on [app_builder](https://github.com/leftbrain847/app_builder), in a repo made from sprint_template. Rules and every tunable number are in `src/app.ts` (`DEFAULT_RULES`), screens in `src/client/`, decisions in `docs/decisions/`.
