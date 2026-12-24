#!/usr/bin/env python3
"""Build src/data/season.json from hoopR-nba-data (sportsdataverse, CC BY 4.0, originally ESPN).

    python tools/build_data.py <path to a hoopR-nba-data checkout>

This file is the only place that knows the feed. To go commercial, write another builder that emits the same shape
from a licensed feed; nothing in src/ changes. Photos, logos and team colors in the feed are deliberately not read.
Days are counted from the Monday of opening week, so week = day // 7 and day % 7 == 0 is a Monday.
"""
import json
import sys
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

SEASON = 2027                     # hoopR names a season by the year it ends
REGULAR_SEASON = 2
OUT = Path(__file__).resolve().parent.parent / 'src' / 'data' / 'season.json'
# The feed's short codes that differ from the ones fans know.
CODES = {'GS': 'GSW', 'NO': 'NOP', 'NY': 'NYK', 'SA': 'SAS', 'UTAH': 'UTA', 'WSH': 'WAS'}
STATS = ['points', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers']


def code(abbr: str) -> str:
    return CODES.get(abbr, abbr)


def main(src: Path) -> None:
    nba = src / 'nba'
    box = pd.read_parquet(nba / f'player_box/parquet/player_box_{SEASON}.parquet')
    games = pd.read_parquet(nba / f'schedules/parquet/nba_schedule_{SEASON}.parquet')
    rosters = pd.read_parquet(nba / f'rosters/parquet/rosters_{SEASON}.parquet')
    box = box[box.season_type == REGULAR_SEASON]
    games = games[games.season_type == REGULAR_SEASON].sort_values(['game_date', 'game_id'])

    first = min(games.game_date)
    monday = first - timedelta(days=first.weekday())

    def day(d: date) -> int:
        return (d - monday).days

    # Stats are complete through the last day before the first game that is not final (or has no box score yet).
    have_box = set(box.game_id)
    pending = [d for d, g, done in zip(games.game_date, games.game_id, games.status_type_completed) if not (done and g in have_box)]
    through = (min(pending) - timedelta(days=1)) if pending else max(games.game_date)

    teams = {}
    for side in ('home', 'away'):
        for r in games[[f'{side}_{c}' for c in ('abbreviation', 'display_name')]].drop_duplicates().itertuples(index=False):
            teams.setdefault(code(r[0]), {'name': r[1]})
    if len(teams) != 30:
        raise SystemExit(f'expected 30 teams, got {len(teams)}')

    played = box[(box.minutes.fillna(0) > 0) & (box.game_date <= through)].sort_values(['game_date', 'game_id'])
    now_team = {int(a): code(t) for a, t in zip(rosters.athlete_id, rosters.team_abbreviation)}
    players = []
    for pid, rows in played.groupby('athlete_id'):
        last = rows.iloc[-1]
        log = [[day(r.game_date), code(r.team_abbreviation), *(int(getattr(r, s)) for s in STATS)] for r in rows.itertuples()]
        players.append({
            'id': int(pid), 'name': last.athlete_display_name, 'pos': last.athlete_position_abbreviation,
            'team': now_team.get(int(pid), log[-1][1]), 'log': log,
        })
    bad = {p['pos'] for p in players} - {'G', 'F', 'C'}
    if bad:
        raise SystemExit(f'unexpected positions: {bad}')

    out = {
        'source': 'hoopR-nba-data by the SportsDataverse (CC BY 4.0), from ESPN box scores',
        'monday': monday.isoformat(), 'through': day(through),
        'teams': dict(sorted(teams.items())),
        'games': [[day(d), code(h), code(a)] for d, h, a in zip(games.game_date, games.home_abbreviation, games.away_abbreviation)],
        'players': players,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{OUT.name}: {len(players)} players, {len(played)} box lines, {len(games)} games, through {through} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
