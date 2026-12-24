# Data and likeness (2026-12-24)
- Feed: hoopR-nba-data (CC BY 4.0, originally ESPN box scores). Fine for a free MVP; J plans a licensed feed (balldontlie's paid tier) before charging. Only `tools/build_data.py` knows the feed.
- Player names and plain-text team names are in. No player photos and no team logos: both need licences even in a free app. Players show as initials in a plain navy circle, no team colors.
- No public leaderboard yet: it needs a server. Leagues trade codes, on the honor system. House entries are labeled as bots.
- `.github/workflows/refresh-data.yml` rebuilds the season file and the living version twice a day, after the feed posts (about 7:30 AM ET, corrections to 1 PM). It refuses a file that lost days or box lines. App PRs still run `npm run live`; never hand-edit `src/data/season.json`.
- That workflow is the one thing that pushes straight to `main`. If a `protect_main` ruleset is added, it needs a bypass for GitHub Actions, or scoring stops.
- The public site copies the living version at 4:13 AM ET, before the feed posts, so scores there run about a day behind.
