"""Finds the piano keys in a video frame and maps each of the 88 keys to a pixel column."""

from dataclasses import dataclass

import numpy as np

LOWEST_PITCH = 21  # A0
KEY_COUNT = 88
BLACK_KEY_COUNT = 36
BLACK_PITCH_CLASSES = {1, 3, 6, 8, 10}


@dataclass(frozen=True)
class KeyMap:
    """Pixel position of every key. Index 0 is A0 (MIDI pitch 21)."""

    centres: np.ndarray  # x of each key's centre, length 88
    is_black: np.ndarray  # bool, length 88
    white_width: float
    keyboard_top: int

    def pitch(self, key_index: int) -> int:
        return LOWEST_PITCH + key_index


def is_black_pitch(pitch: int) -> bool:
    return pitch % 12 in BLACK_PITCH_CLASSES


def find_runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """Start and end (inclusive) of every run of True values in a 1-D array."""
    padded = np.concatenate(([False], mask.astype(bool), [False]))
    changes = np.flatnonzero(padded[1:] != padded[:-1])
    return [(int(start), int(end) - 1) for start, end in zip(changes[::2], changes[1::2])]


def find_keyboard_top(gray_frame: np.ndarray, search_from: int = 0) -> int:
    """The first row where the picture jumps from the dark note area to the lit keyboard.

    The first big jump is used, not the biggest. On some videos the step from the black keys
    down to the all-white part of the keyboard is bigger than the step at the keyboard's top.
    """
    row_means = gray_frame.mean(axis=1)
    jumps = np.diff(row_means[search_from:])
    first_big = int(np.argmax(jumps >= 0.5 * jumps.max()))
    return int(search_from + first_big + 1)


def find_black_key_centres(gray_row: np.ndarray, min_width: int = 6) -> list[float]:
    """Centres of the dark runs (black keys) along one row of the keyboard."""
    threshold = (float(gray_row.min()) + float(gray_row.max())) / 2
    runs = [run for run in find_runs(gray_row < threshold) if run[1] - run[0] + 1 >= min_width]
    return [(start + end) / 2 for start, end in runs]


def build_key_map(black_centres: list[float], keyboard_top: int) -> KeyMap:
    """Places all 88 keys from the 36 black keys of a full piano keyboard."""
    if len(black_centres) != BLACK_KEY_COUNT:
        raise ValueError(
            f"Expected {BLACK_KEY_COUNT} black keys for a full 88-key keyboard, found {len(black_centres)}. "
            "The keyboard may be cropped or covered. Try another --keyboard-row."
        )
    pitches = np.arange(LOWEST_PITCH, LOWEST_PITCH + KEY_COUNT)
    is_black = np.array([is_black_pitch(int(pitch)) for pitch in pitches])

    # Overall white-key width, from a straight-line fit through the black keys.
    white_index = np.cumsum(~is_black) - 1
    whites_below_black = np.array([int(np.sum(~is_black[:key])) for key in np.flatnonzero(is_black)])
    slope, intercept = np.polyfit(whites_below_black, np.array(black_centres), 1)

    centres = np.full(KEY_COUNT, np.nan)
    centres[is_black] = black_centres

    # A filmed keyboard is never perfectly even, so each white key is placed from the black keys
    # next to it. A white key between two black keys sits midway between them.
    for key in np.flatnonzero(~is_black):
        if 0 < key < KEY_COUNT - 1 and is_black[key - 1] and is_black[key + 1]:
            centres[key] = (centres[key - 1] + centres[key + 1]) / 2
    # The rest (C, E, F, B and the two end keys) are one white-key width from a placed white key.
    for key in np.flatnonzero(np.isnan(centres)):
        placed = [other for other in np.flatnonzero(~is_black) if not np.isnan(centres[other]) and abs(white_index[other] - white_index[key]) == 1]
        if placed:
            other = placed[0]
            centres[key] = centres[other] + slope * (white_index[key] - white_index[other])
    for key in np.flatnonzero(np.isnan(centres)):
        centres[key] = intercept + slope * (white_index[key] + 0.5)
    return KeyMap(centres=centres, is_black=is_black, white_width=float(slope), keyboard_top=keyboard_top)
