"""Turns a piano roll (time slices by keys) into notes."""

from dataclasses import dataclass

import numpy as np

from keyboard import LOWEST_PITCH, find_runs


@dataclass
class Note:
    pitch: int
    start: float  # seconds
    duration: float  # seconds
    hand: str = "right"
    hue: float = 0.0


def estimate_fall_speed(upper: np.ndarray, lower: np.ndarray, row_gap: int, max_lag: int = 120) -> float:
    """Pixels the bars fall per frame.

    upper and lower are (frames, keys) on/off arrays read from two rows row_gap pixels apart.
    A bar reaches the lower row some frames after the upper row. The lag that makes the two
    arrays line up best gives the speed.
    """
    upper_onsets = (upper[1:] & ~upper[:-1]).astype(float)
    lower_onsets = (lower[1:] & ~lower[:-1]).astype(float)
    scores = np.zeros(max_lag + 1)
    for lag in range(1, max_lag + 1):
        scores[lag] = np.sum(upper_onsets[:-lag] * lower_onsets[lag:])
    best = int(np.argmax(scores))
    if scores[best] == 0:
        raise ValueError("Could not measure how fast the bars fall. Check --start and --end cover the music.")
    near = np.arange(max(1, best - 1), min(max_lag, best + 1) + 1)
    lag = float(np.sum(near * scores[near]) / np.sum(scores[near]))
    return row_gap / lag


def roll_to_notes(
    roll: np.ndarray,
    slices_per_second: float,
    min_note_slices: int = 4,
    min_gap_slices: int = 2,
    hues: np.ndarray | None = None,
) -> list[Note]:
    """Reads notes from a piano roll of shape (time slices, 88 keys).

    Gaps shorter than min_gap_slices are treated as picture noise and closed.
    Runs shorter than min_note_slices are dropped as specks.
    """
    notes: list[Note] = []
    for key in range(roll.shape[1]):
        merged: list[list[int]] = []
        for start, end in find_runs(roll[:, key]):
            if merged and start - merged[-1][1] - 1 < min_gap_slices:
                merged[-1][1] = end
            else:
                merged.append([start, end])
        for start, end in merged:
            length = end - start + 1
            if length < min_note_slices:
                continue
            hue = float(np.median(hues[start : end + 1, key])) if hues is not None else 0.0
            notes.append(
                Note(
                    pitch=LOWEST_PITCH + key,
                    start=start / slices_per_second,
                    duration=length / slices_per_second,
                    hue=hue,
                )
            )
    notes.sort(key=lambda note: (note.start, note.pitch))
    return notes
