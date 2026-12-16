"""Guesses which hand plays each note of a piano transcription.

A recording does not say which hand played a note. A fixed line at middle C
cuts chords in half whenever a hand moves. Here the line moves with the
music. At every moment it sits in the widest gap between the low notes and
the high notes, keeps each hand within a stretch it can reach, and only
shifts when the notes force it to.
"""

from dataclasses import dataclass

import numpy as np

MIDDLE_C = 60
LOWEST_SPLIT = 36
HIGHEST_SPLIT = 84
CHORD_WINDOW_SECONDS = 0.03
CONTEXT_SECONDS = 0.75
HAND_SPAN_SEMITONES = 12
USEFUL_GAP_SEMITONES = 4

SPAN_COST = 1.0
CHORD_SPAN_COST = 3.0
GAP_REWARD = 0.5
MOVE_COST = 0.4
MIDDLE_PULL = 0.02


@dataclass
class Note:
    start: float
    pitch: int
    duration: float
    velocity: int
    hand: str = "right"


def group_starts(notes: list[Note]) -> list[float]:
    """Start time of each chord. Notes that begin within 30 ms count as one chord."""
    starts: list[float] = []
    for note in sorted(notes, key=lambda item: item.start):
        if not starts or note.start - starts[-1] > CHORD_WINDOW_SECONDS:
            starts.append(note.start)
    return starts


def over_stretch(pitches: np.ndarray, split: int) -> int:
    """Semitones by which each hand's notes go past a comfortable stretch, added up."""
    total = 0
    for hand in (pitches[pitches < split], pitches[pitches >= split]):
        if hand.size:
            total += max(0, int(hand.max() - hand.min()) - HAND_SPAN_SEMITONES)
    return total


def split_cost(pitches: np.ndarray, chord: np.ndarray, split: int) -> float:
    """How badly a split line fits one chord and the notes around it. Lower is better."""
    left = pitches[pitches < split]
    right = pitches[pitches >= split]
    cost = MIDDLE_PULL * abs(split - MIDDLE_C)
    cost += CHORD_SPAN_COST * over_stretch(chord, split)
    for hand in (left, right):
        if hand.size:
            cost += SPAN_COST * max(0, int(hand.max() - hand.min()) - HAND_SPAN_SEMITONES)
    if left.size and right.size:
        gap = int(right.min() - left.max())
        cost -= GAP_REWARD * max(0, min(gap, HAND_SPAN_SEMITONES) - USEFUL_GAP_SEMITONES)
    return cost


def split_line(notes: list[Note]) -> tuple[list[float], list[int]]:
    """The best split pitch at each chord start, found over the whole song at once."""
    starts = group_starts(notes)
    splits = np.arange(LOWEST_SPLIT, HIGHEST_SPLIT + 1)
    note_starts = np.array([note.start for note in notes])
    note_pitches = np.array([note.pitch for note in notes])
    move = MOVE_COST * np.abs(splits[:, None] - splits[None, :])

    best = np.zeros(len(splits))
    came_from: list[np.ndarray] = []
    for start in starts:
        nearby = note_pitches[np.abs(note_starts - start) <= CONTEXT_SECONDS]
        chord = note_pitches[(note_starts >= start) & (note_starts - start <= CHORD_WINDOW_SECONDS)]
        here = np.array([split_cost(nearby, chord, split) for split in splits])
        totals = best[None, :] + move
        came_from.append(totals.argmin(axis=1))
        best = totals.min(axis=1) + here

    chosen = [int(best.argmin())]
    for step in reversed(came_from[1:]):
        chosen.append(int(step[chosen[-1]]))
    chosen.reverse()
    return starts, [int(splits[index]) for index in chosen]


def assign_hands(notes: list[Note]) -> list[Note]:
    """Sets the hand of every note. Notes at or above the moving line are right hand."""
    if not notes:
        return notes
    starts, line = split_line(notes)
    start_array = np.array(starts)
    for note in notes:
        index = int(np.searchsorted(start_array, note.start + 1e-9, side="right")) - 1
        note.hand = "right" if note.pitch >= line[max(index, 0)] else "left"
    return notes
