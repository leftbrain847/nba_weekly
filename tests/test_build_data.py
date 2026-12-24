import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
from build_data import FILES, regression  # noqa: E402


def season(through, lines, monday='2026-10-19'):
    return {'monday': monday, 'through': through, 'players': [{'log': [0] * lines}]}


def test_a_growing_season_is_fine():
    assert regression(season(10, 100), season(11, 120)) is None
    assert regression(season(10, 100), season(10, 99)) is None   # a stat correction


def test_a_shrinking_season_is_refused():
    assert 'already published' in regression(season(10, 100), season(9, 100))
    assert 'down from 100' in regression(season(10, 100), season(10, 50))


def test_a_new_season_starts_over():
    assert regression(season(170, 9000), season(2, 50, '2027-10-18')) is None


def test_files_stay_inside_the_feed():
    assert len(FILES) == 3 and all(f.startswith('nba/') and ' ' not in f for f in FILES.values())
