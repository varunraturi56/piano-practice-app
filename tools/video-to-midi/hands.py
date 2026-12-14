"""Decides which hand plays each note."""

import numpy as np

from notes import Note

CHORD_WINDOW_SECONDS = 0.05
MAX_HAND_SPAN = 12  # semitones a hand covers comfortably
SPAN_PENALTY = 8.0
MIN_HUE_GAP = 12.0
MIN_CLUSTER_SHARE = 0.08
CENTRE_MEMORY = 0.7


def split_by_colour(notes: list[Note]) -> bool:
    """Uses the two bar colours when the video has them. Returns False if there is only one colour.

    The colour whose notes are higher on average is taken as the right hand.
    """
    if len(notes) < 4:
        return False
    hues = np.array([note.hue for note in notes])
    low, high = hues.min(), hues.max()
    if high - low < MIN_HUE_GAP:
        return False
    threshold = (low + high) / 2
    for _ in range(20):
        upper = hues > threshold
        if upper.all() or not upper.any():
            return False
        new_threshold = (hues[upper].mean() + hues[~upper].mean()) / 2
        if abs(new_threshold - threshold) < 0.01:
            break
        threshold = new_threshold
    upper = hues > threshold
    if hues[upper].mean() - hues[~upper].mean() < MIN_HUE_GAP:
        return False
    if min(upper.mean(), 1 - upper.mean()) < MIN_CLUSTER_SHARE:
        return False
    pitches = np.array([note.pitch for note in notes])
    upper_is_right = pitches[upper].mean() >= pitches[~upper].mean()
    for note, in_upper in zip(notes, upper):
        note.hand = "right" if bool(in_upper) == bool(upper_is_right) else "left"
    return True


def split_by_position(notes: list[Note]) -> None:
    """A guess for one-colour videos. Follows where each hand has been playing.

    Notes that start together are divided at one point, low ones to the left hand. The dividing
    point is the one that keeps both hands closest to where they were, without overstretching.
    """
    if not notes:
        return
    pitches = np.array([note.pitch for note in notes])
    left_centre = float(np.percentile(pitches, 25))
    right_centre = float(np.percentile(pitches, 75))
    if right_centre - left_centre < 7:
        middle = (left_centre + right_centre) / 2
        left_centre, right_centre = middle - 7, middle + 7

    ordered = sorted(notes, key=lambda note: (note.start, note.pitch))
    index = 0
    while index < len(ordered):
        group = [ordered[index]]
        while index + len(group) < len(ordered) and ordered[index + len(group)].start - group[0].start <= CHORD_WINDOW_SECONDS:
            group.append(ordered[index + len(group)])
        group.sort(key=lambda note: note.pitch)
        group_pitches = [note.pitch for note in group]

        best_cut, best_cost = 0, float("inf")
        for cut in range(len(group) + 1):
            left, right = group_pitches[:cut], group_pitches[cut:]
            cost = sum(abs(pitch - left_centre) for pitch in left) + sum(abs(pitch - right_centre) for pitch in right)
            for side in (left, right):
                if side and side[-1] - side[0] > MAX_HAND_SPAN:
                    cost += SPAN_PENALTY * (side[-1] - side[0] - MAX_HAND_SPAN)
            if cost < best_cost:
                best_cut, best_cost = cut, cost

        for position, note in enumerate(group):
            note.hand = "left" if position < best_cut else "right"
        left, right = group_pitches[:best_cut], group_pitches[best_cut:]
        if left:
            left_centre = CENTRE_MEMORY * left_centre + (1 - CENTRE_MEMORY) * float(np.mean(left))
        if right:
            right_centre = CENTRE_MEMORY * right_centre + (1 - CENTRE_MEMORY) * float(np.mean(right))
        index += len(group)


def split_at_pitch(notes: list[Note], split_pitch: int) -> None:
    """Notes at or above the split pitch go to the right hand. For songs where the hands stay put."""
    for note in notes:
        note.hand = "right" if note.pitch >= split_pitch else "left"
