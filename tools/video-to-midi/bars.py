"""Reads which keys have a coloured bar over them on one row of a frame."""

import numpy as np

from keyboard import KeyMap

MIN_SATURATION = 150
MIN_VALUE = 185  # bars are near full brightness; the spark haze around them stays below about 175
WHITE_PATCH_RATIO = 0.2  # half-width of the sampled patch, as a share of a white key
BLACK_PATCH_HALF_WIDTH = 3
WHITE_COVERAGE = 0.6
BLACK_COVERAGE = 0.85


LOOSE_MIN_VALUE = 110


def bar_mask(hsv_rows: np.ndarray) -> np.ndarray:
    """True where a pixel is bright and strongly coloured. Background, haze and sparks are not."""
    return (hsv_rows[..., 1] > MIN_SATURATION) & (hsv_rows[..., 2] > MIN_VALUE)


def loose_bar_mask(hsv_rows: np.ndarray) -> np.ndarray:
    """A more forgiving test, for rows near the top where bars are still fading in.

    Only used to measure the fall speed, where a little haze does no harm.
    """
    return (hsv_rows[..., 1] > MIN_SATURATION) & (hsv_rows[..., 2] > LOOSE_MIN_VALUE)


def patch_bounds(key_map: KeyMap, width: int) -> list[tuple[int, int]]:
    """The pixel span sampled for each key, clipped to the frame."""
    bounds = []
    white_half = max(2, round(key_map.white_width * WHITE_PATCH_RATIO))
    for centre, black in zip(key_map.centres, key_map.is_black):
        half = BLACK_PATCH_HALF_WIDTH if black else white_half
        left = int(np.clip(round(centre) - half, 0, width - 1))
        right = int(np.clip(round(centre) + half + 1, left + 1, width))
        bounds.append((left, right))
    return bounds


def coverage_for_rows(mask_rows: np.ndarray, bounds: list[tuple[int, int]]) -> np.ndarray:
    """Share of each key's patch that is covered, for every row. Shape (rows, keys)."""
    sums = np.concatenate([np.zeros((mask_rows.shape[0], 1)), np.cumsum(mask_rows, axis=1)], axis=1)
    lefts = np.array([left for left, _ in bounds])
    rights = np.array([right for _, right in bounds])
    return (sums[:, rights] - sums[:, lefts]) / (rights - lefts)


def keys_from_coverage(coverage: np.ndarray, is_black: np.ndarray) -> np.ndarray:
    """Which keys have a bar, for every row. Shape (rows, keys).

    A white key is on when the middle of its column is covered.
    A white key's bar is as wide as the key, so it also covers the black keys beside it. A black
    key therefore only counts when its own column is covered and neither white neighbour is on.
    The cost: a black key played together with the white key right next to it is missed.
    """
    active = np.zeros(coverage.shape, dtype=bool)
    active[:, ~is_black] = coverage[:, ~is_black] > WHITE_COVERAGE
    for key in np.flatnonzero(is_black):
        left_on = active[:, key - 1] if key > 0 else False
        right_on = active[:, key + 1] if key + 1 < coverage.shape[1] else False
        active[:, key] = (coverage[:, key] > BLACK_COVERAGE) & ~left_on & ~right_on
    return active


def keys_on_row(mask_row: np.ndarray, key_map: KeyMap, bounds: list[tuple[int, int]]) -> np.ndarray:
    """Which of the 88 keys have a bar on one row."""
    return keys_from_coverage(coverage_for_rows(mask_row[np.newaxis, :], bounds), key_map.is_black)[0]
