import sys
from pathlib import Path

import mido
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from bars import bar_mask, keys_on_row, patch_bounds  # noqa: E402
from hands import HandSection, split_at_pitch, split_by_colour, split_by_position, split_by_sections  # noqa: E402
from keyboard import build_key_map, find_black_key_centres, find_keyboard_top, find_runs, is_black_pitch  # noqa: E402
from midi_writer import write_midi  # noqa: E402
from notes import Note, estimate_fall_speed, roll_to_notes  # noqa: E402
from video_to_midi import build_roll, parse_pitch, parse_time, read_hand_map, STRIP_ROWS  # noqa: E402

WHITE_WIDTH = 24.0
WIDTH = int(52 * WHITE_WIDTH)


def synthetic_black_centres() -> list[float]:
    centres, whites_below = [], 0
    for pitch in range(21, 109):
        if is_black_pitch(pitch):
            centres.append(whites_below * WHITE_WIDTH)
        else:
            whites_below += 1
    return centres


def synthetic_key_map():
    return build_key_map(synthetic_black_centres(), keyboard_top=300)


def test_find_runs():
    assert find_runs(np.array([0, 1, 1, 0, 1], dtype=bool)) == [(1, 2), (4, 4)]
    assert find_runs(np.zeros(4, dtype=bool)) == []


def test_find_keyboard_top():
    frame = np.zeros((100, 50), dtype=np.uint8)
    frame[60:] = 180
    assert find_keyboard_top(frame) == 60


def test_find_black_key_centres():
    row = np.full(100, 200, dtype=np.uint8)
    row[10:20] = 10
    row[50:60] = 10
    row[80:82] = 10  # too thin to be a key
    assert find_black_key_centres(row) == [14.5, 54.5]


def test_key_map_places_all_88_keys():
    key_map = synthetic_key_map()
    assert len(key_map.centres) == 88
    assert key_map.white_width == pytest.approx(WHITE_WIDTH)
    assert key_map.centres[0] == pytest.approx(WHITE_WIDTH / 2)  # A0
    assert key_map.centres[87] == pytest.approx(51.5 * WHITE_WIDTH)  # C8
    assert not np.isnan(key_map.centres).any()
    middle_c = 60 - 21
    assert key_map.centres[middle_c] == pytest.approx(23.5 * WHITE_WIDTH)
    assert not key_map.is_black[middle_c] and key_map.is_black[middle_c + 1]
    assert key_map.pitch(middle_c) == 60


def test_key_map_needs_a_full_keyboard():
    with pytest.raises(ValueError, match="36 black keys"):
        build_key_map([10.0, 30.0], keyboard_top=300)


def bar_row(key_map, lit: dict[int, float]) -> np.ndarray:
    """A mask row with a bar of the given width centred on each listed key."""
    row = np.zeros(WIDTH, dtype=bool)
    for key, bar_width in lit.items():
        centre = key_map.centres[key]
        row[max(0, int(centre - bar_width / 2)) : int(centre + bar_width / 2) + 1] = True
    return row


def test_white_bar_lights_only_its_key():
    key_map = synthetic_key_map()
    bounds = patch_bounds(key_map, WIDTH)
    middle_c = 39
    active = keys_on_row(bar_row(key_map, {middle_c: WHITE_WIDTH}), key_map, bounds)
    assert list(np.flatnonzero(active)) == [middle_c]


def test_black_bar_lights_only_the_black_key():
    key_map = synthetic_key_map()
    bounds = patch_bounds(key_map, WIDTH)
    c_sharp = 40
    active = keys_on_row(bar_row(key_map, {c_sharp: 16}), key_map, bounds)
    assert list(np.flatnonzero(active)) == [c_sharp]


def test_two_white_neighbours_do_not_light_the_black_key_between():
    key_map = synthetic_key_map()
    bounds = patch_bounds(key_map, WIDTH)
    active = keys_on_row(bar_row(key_map, {39: WHITE_WIDTH, 41: WHITE_WIDTH}), key_map, bounds)
    assert list(np.flatnonzero(active)) == [39, 41]


def test_white_bar_that_spills_over_a_black_key_does_not_light_it():
    key_map = synthetic_key_map()
    bounds = patch_bounds(key_map, WIDTH)
    row = bar_row(key_map, {39: WHITE_WIDTH})
    c_sharp_centre = int(key_map.centres[40])
    row[c_sharp_centre - 4 : c_sharp_centre + 5] = True  # the white bar reaches across the black key
    active = keys_on_row(row, key_map, bounds)
    assert list(np.flatnonzero(active)) == [39]


def test_bar_mask_ignores_dim_haze():
    hsv = np.zeros((1, 3, 3), dtype=np.uint8)
    hsv[0, 0] = (134, 228, 255)  # bar
    hsv[0, 1] = (134, 230, 170)  # spark haze
    hsv[0, 2] = (0, 0, 255)  # white glare
    assert list(bar_mask(hsv)[0]) == [True, False, False]


def test_estimate_fall_speed():
    frames, keys = 200, 5
    upper = np.zeros((frames, keys), dtype=bool)
    lower = np.zeros((frames, keys), dtype=bool)
    for start, key in [(10, 0), (40, 2), (41, 3), (90, 1), (130, 4)]:
        upper[start : start + 12, key] = True
        lower[start + 16 : start + 28, key] = True
    assert estimate_fall_speed(upper, lower, row_gap=80) == pytest.approx(5.0)


def test_estimate_fall_speed_needs_notes():
    empty = np.zeros((50, 3), dtype=bool)
    with pytest.raises(ValueError):
        estimate_fall_speed(empty, empty, row_gap=80)


def test_roll_to_notes_splits_repeated_notes_and_drops_specks():
    roll = np.zeros((200, 88), dtype=bool)
    roll[10:50, 39] = True
    roll[52:90, 39] = True  # same key again after a 2-slice gap
    roll[100:140, 43] = True
    roll[120, 43] = False  # 1-slice hole is noise
    roll[150:152, 50] = True  # speck
    notes = roll_to_notes(roll, slices_per_second=100, min_note_slices=4, min_gap_slices=2)
    assert [(n.pitch, n.start, n.duration) for n in notes] == [(60, 0.1, 0.4), (60, 0.52, 0.38), (64, 1.0, 0.4)]


def test_build_roll_recovers_a_gap_smaller_than_one_frame():
    speed = 6.3
    frame_count = 60
    # A key's true timeline in pixels of fall: on, a 2-pixel gap, on again.
    timeline = np.zeros(int(frame_count * speed) + STRIP_ROWS + 10, dtype=bool)
    timeline[40:150] = True
    timeline[152:260] = True
    strips = np.zeros((frame_count, STRIP_ROWS, 1), dtype=bool)
    for frame in range(frame_count):
        for rows_up in range(STRIP_ROWS):
            strips[frame, STRIP_ROWS - 1 - rows_up, 0] = timeline[int(round(frame * speed)) + rows_up]
    roll, _ = build_roll(strips, np.zeros((frame_count, 1)), speed)
    runs = find_runs(roll[:, 0])
    assert len(runs) == 2
    assert abs(runs[0][0] - 40) <= 1 and abs(runs[1][1] - 259) <= 1


def test_split_by_colour_uses_two_hues():
    notes = [Note(72, 0, 1, hue=100), Note(76, 1, 1, hue=101), Note(48, 0, 1, hue=20), Note(50, 1, 1, hue=22)]
    assert split_by_colour(notes) is True
    assert [note.hand for note in notes] == ["right", "right", "left", "left"]


def test_split_by_colour_declines_one_colour():
    notes = [Note(60 + i, i, 1, hue=134 + (i % 2)) for i in range(8)]
    assert split_by_colour(notes) is False


def test_split_by_position_separates_bass_from_melody():
    notes = []
    for beat in range(8):
        notes.append(Note(45 + (beat % 3), beat, 0.9))
        notes.append(Note(72 + (beat % 4), beat, 0.9))
        notes.append(Note(76 + (beat % 4), beat, 0.9))
    split_by_position(notes)
    assert all(note.hand == "left" for note in notes if note.pitch < 60)
    assert all(note.hand == "right" for note in notes if note.pitch >= 60)


def test_write_midi_round_trip(tmp_path):
    notes = [Note(60, 0.5, 0.5, hand="right"), Note(64, 1.0, 0.25, hand="right"), Note(48, 0.5, 1.0, hand="left")]
    path = tmp_path / "song.mid"
    write_midi(notes, path)
    midi = mido.MidiFile(str(path))
    assert len(midi.tracks) == 2
    assert [track.name for track in midi.tracks] == ["Right hand", "Left hand"]
    right_ons = [m for m in midi.tracks[0] if m.type == "note_on"]
    assert [m.note for m in right_ons] == [60, 64]
    assert right_ons[0].time == 480  # 0.5 s at 960 ticks a second
    assert midi.length == pytest.approx(1.5, abs=0.01)


def test_parse_time():
    assert parse_time("95") == 95
    assert parse_time("1:35") == 95
    assert parse_time("0:01:35.5") == 95.5


def test_key_map_follows_an_uneven_keyboard():
    """White keys are placed from the black keys beside them, so a stretched part stays aligned."""
    black = synthetic_black_centres()
    stretched = [centre + 6 if 400 < centre < 700 else centre for centre in black]
    key_map = build_key_map(stretched, keyboard_top=300)
    d4 = 62 - 21  # between C#4 and D#4, inside the stretched part
    assert key_map.centres[d4] == pytest.approx((key_map.centres[d4 - 1] + key_map.centres[d4 + 1]) / 2)
    assert key_map.centres[d4] == pytest.approx(24.5 * WHITE_WIDTH + 6)


def test_split_at_pitch():
    notes = [Note(63, 0, 1), Note(64, 0, 1), Note(70, 0, 1)]
    split_at_pitch(notes, 64)
    assert [note.hand for note in notes] == ["left", "right", "right"]


def test_parse_pitch():
    assert parse_pitch("C4") == 60
    assert parse_pitch("e4") == 64
    assert parse_pitch("F#3") == 54


def hands_of(notes):
    return [note.hand for note in notes]


def test_sections_change_the_split_over_time():
    notes = [Note(62, 0.0, 0.2), Note(66, 0.0, 0.2), Note(62, 5.0, 0.2), Note(66, 5.0, 0.2)]
    split_by_sections(notes, [HandSection(0, 64, 63), HandSection(4, 72, 71)])
    assert hands_of(notes) == ["left", "right", "left", "left"]


def test_shared_zone_note_follows_the_notes_around_it():
    # Right hand plays octaves from A4, left hand arpeggio reaches up to A4.
    section = HandSection(0, right_from=69, left_up_to=72)
    octave = [Note(53, 0.0, 0.1), Note(69, 0.0, 0.5), Note(81, 0.01, 0.5)]
    alone = [Note(69, 0.45, 0.1)]
    split_by_sections(octave + alone, [section])
    assert hands_of(octave) == ["left", "right", "right"]
    assert hands_of(alone) == ["left"]


def test_two_voices_that_overlap_split_low_and_high():
    section = HandSection(0, right_from=59, left_up_to=60)
    pairs = [Note(50, 0.0, 0.1), Note(59, 0.0, 0.1), Note(59, 0.15, 0.1), Note(64, 0.15, 0.1)]
    split_by_sections(pairs, [section])
    assert hands_of(pairs) == ["left", "right", "left", "right"]


def test_crossed_left_hand_note():
    section = HandSection(0, right_from=47, left_up_to=45, left_also={64})
    notes = [Note(29, 0.0, 1), Note(41, 0.0, 1), Note(57, 0.0, 0.1), Note(64, 0.6, 0.5), Note(48, 0.75, 0.1)]
    split_by_sections(notes, [section])
    assert hands_of(notes) == ["left", "left", "right", "left", "right"]


def test_read_hand_map(tmp_path):
    path = tmp_path / "map.json"
    path.write_text('[{"from": 0, "split_at": "E4"}, {"from": 10.5, "right_from": "A4", "left_up_to": "C5", "left_also": ["E5"]}]')
    sections = read_hand_map(path)
    assert (sections[0].start, sections[0].right_from, sections[0].left_up_to) == (0.0, 64, 63)
    assert (sections[1].start, sections[1].right_from, sections[1].left_up_to, sections[1].left_also) == (10.5, 69, 72, {76})


def test_colour_split_survives_a_few_stray_colours():
    notes = [Note(pitch=72 + index % 5, start=index * 0.5, duration=0.4, hue=105.0) for index in range(160)]
    notes += [Note(pitch=48 + index % 5, start=index * 0.5, duration=0.4, hue=148.0) for index in range(150)]
    notes += [Note(pitch=55, start=40.0, duration=0.1, hue=24.0) for _ in range(3)]
    assert split_by_colour(notes)
    assert all(note.hand == "right" for note in notes[:160])
    assert all(note.hand == "left" for note in notes[160:310])


def test_keyboard_top_is_the_first_big_jump_not_the_biggest():
    frame = np.full((300, 100), 40, dtype=np.uint8)
    frame[200:260] = 140  # black and white keys together
    frame[260:] = 245  # the all-white lower part of the keyboard
    assert find_keyboard_top(frame) == 200
