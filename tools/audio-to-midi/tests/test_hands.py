import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from hands import Note, assign_hands  # noqa: E402


def chords(groups: list[tuple[float, list[int]]]) -> list[Note]:
    return [Note(start, pitch, 0.4, 80) for start, pitches in groups for pitch in pitches]


def hands_by_pitch(notes: list[Note]) -> dict[int, set[str]]:
    result: dict[int, set[str]] = {}
    for note in notes:
        result.setdefault(note.pitch, set()).add(note.hand)
    return result


def test_bass_and_melody_far_apart_split_cleanly():
    notes = chords([(beat * 0.5, [36 + beat % 3, 72 + beat % 5]) for beat in range(16)])
    assign_hands(notes)
    assert all(note.hand == ("left" if note.pitch < 60 else "right") for note in notes)


def test_left_hand_chord_that_crosses_middle_c_stays_whole():
    # Left hand plays A3 C4 E4, right hand plays far above. A fixed line at
    # middle C would give C4 and E4 to the right hand.
    notes = chords([(beat * 0.5, [57, 60, 64, 81 + beat % 4]) for beat in range(12)])
    assign_hands(notes)
    hands = hands_by_pitch(notes)
    assert hands[57] == hands[60] == hands[64] == {"left"}
    assert all(note.hand == "right" for note in notes if note.pitch >= 81)


def test_right_hand_that_dips_below_middle_c_stays_whole():
    notes = chords([(beat * 0.5, [38, 45, 55, 59, 62]) for beat in range(12)])
    assign_hands(notes)
    hands = hands_by_pitch(notes)
    assert hands[38] == hands[45] == {"left"}
    assert hands[55] == hands[59] == hands[62] == {"right"}


def test_the_line_follows_both_hands_up_the_keyboard():
    low = [(beat * 0.5, [40, 47, 64, 68]) for beat in range(8)]
    high = [(4 + beat * 0.5, [64, 68, 88, 91]) for beat in range(8)]
    notes = chords(low + high)
    assign_hands(notes)
    early = {note.hand for note in notes if note.start < 3 and note.pitch in (64, 68)}
    late = {note.hand for note in notes if note.start > 5 and note.pitch in (64, 68)}
    assert early == {"right"}
    assert late == {"left"}


def test_no_notes_is_fine():
    assert assign_hands([]) == []
