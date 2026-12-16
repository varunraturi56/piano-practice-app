"""Turns a falling-notes piano tutorial video into a two-track MIDI file.

Example:
    uv run python video_to_midi.py input/song.mp4 --start 0:05 --end 4:30
"""

import argparse
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

# The tool's own folder goes on the import path, so it also runs in Python's isolated mode (-I).
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bars
from bars import bar_mask, coverage_for_rows, keys_from_coverage, loose_bar_mask, patch_bounds
from hands import HandSection, split_at_pitch, split_by_colour, split_by_position, split_by_sections
from keyboard import KeyMap, build_key_map, find_black_key_centres, find_keyboard_top
from midi_writer import write_midi
from notes import Note, estimate_fall_speed, roll_to_notes

STRIP_ROWS = 48  # rows kept above the reference row each frame; must exceed the fall per frame
SPEED_ROW_GAP = 80
LEAD_IN_SECONDS = 0.5
KEYBOARD_SAMPLE_FRAMES = 40
RIGHT_COLOUR = (234, 208, 53)  # BGR
LEFT_COLOUR = (10, 185, 245)


def parse_time(text: str) -> float:
    """Reads 95, 1:35 or 0:01:35 as seconds."""
    seconds = 0.0
    for part in text.split(":"):
        seconds = seconds * 60 + float(part)
    return seconds


def open_video(path: Path) -> tuple[cv2.VideoCapture, float, int]:
    capture = cv2.VideoCapture(str(path))
    if not capture.isOpened():
        sys.exit(f"Could not open the video: {path}")
    fps = capture.get(cv2.CAP_PROP_FPS)
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
    return capture, fps, frame_count


def locate_keys(capture: cv2.VideoCapture, first: int, last: int, keyboard_row: int | None) -> tuple[KeyMap, np.ndarray]:
    """Finds the keyboard from the median of frames spread over the song, so hands and glow drop out."""
    frames = []
    for index in np.linspace(first, last - 1, KEYBOARD_SAMPLE_FRAMES).astype(int):
        capture.set(cv2.CAP_PROP_POS_FRAMES, int(index))
        ok, frame = capture.read()
        if ok:
            frames.append(frame)
    median = np.median(np.stack(frames), axis=0).astype(np.uint8)
    gray = cv2.cvtColor(median, cv2.COLOR_BGR2GRAY)
    keyboard_top = find_keyboard_top(gray)
    row = keyboard_row if keyboard_row is not None else keyboard_top + 20
    return build_key_map(find_black_key_centres(gray[row]), keyboard_top), median


def read_frames(capture, first, last, key_map, reference_row, width):
    """One pass over the video. Keeps, per frame, which keys are lit on a strip of rows."""
    bounds = patch_bounds(key_map, width)
    strip_top = reference_row - STRIP_ROWS + 1
    upper_row = reference_row - SPEED_ROW_GAP
    strips, uppers, lowers, hues = [], [], [], []
    capture.set(cv2.CAP_PROP_POS_FRAMES, first)
    for _ in range(first, last):
        ok, frame = capture.read()
        if not ok:
            break
        hsv = cv2.cvtColor(frame[upper_row : reference_row + 1], cv2.COLOR_BGR2HSV)
        strip_mask = bar_mask(hsv[strip_top - upper_row :])
        strips.append(keys_from_coverage(coverage_for_rows(strip_mask, bounds), key_map.is_black))
        speed_rows = loose_bar_mask(hsv[[0, -1]])
        speed_keys = keys_from_coverage(coverage_for_rows(speed_rows, bounds), key_map.is_black)
        uppers.append(speed_keys[0])
        lowers.append(speed_keys[1])
        hue_row = hsv[-1, :, 0]
        hues.append([float(np.median(hue_row[left:right])) for left, right in bounds])
    return np.array(strips), np.array(uppers), np.array(lowers), np.array(hues)


def build_roll(strips: np.ndarray, hues: np.ndarray, speed: float) -> tuple[np.ndarray, np.ndarray]:
    """Stitches the strips into one piano roll with one time slice per pixel of fall.

    In frame f the reference row shows time f. A row k pixels higher shows what arrives k / speed
    frames later. Each frame fills the slices up to where the next frame takes over.
    """
    frame_count = strips.shape[0]
    slice_count = math.ceil(frame_count * speed)
    roll = np.zeros((slice_count, strips.shape[2]), dtype=bool)
    roll_hues = np.zeros((slice_count, strips.shape[2]))
    for frame in range(frame_count):
        begin = math.ceil(frame * speed)
        end = min(slice_count, math.ceil((frame + 1) * speed))
        for time_slice in range(begin, end):
            rows_up = min(STRIP_ROWS - 1, round(time_slice - frame * speed))
            roll[time_slice] = strips[frame, STRIP_ROWS - 1 - rows_up]
            roll_hues[time_slice] = hues[frame]
    return roll, roll_hues


def save_key_preview(frame: np.ndarray, key_map: KeyMap, reference_row: int, path: Path) -> None:
    """A picture of the keys the tool found, to check by eye."""
    preview = frame.copy()
    cv2.line(preview, (0, reference_row), (preview.shape[1], reference_row), (0, 255, 0), 1)
    for key, (centre, black) in enumerate(zip(key_map.centres, key_map.is_black)):
        x = int(round(centre))
        y = key_map.keyboard_top + (25 if black else 95)
        cv2.circle(preview, (x, y), 4, (0, 0, 255) if black else (255, 120, 0), -1)
        pitch = key_map.pitch(key)
        if pitch % 12 == 0:
            cv2.putText(preview, f"C{pitch // 12 - 1}", (x - 12, key_map.keyboard_top + 122), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 255), 2)
    cv2.imwrite(str(path), preview)


def save_roll_preview(notes: list[Note], path: Path, pixels_per_second: int = 40) -> None:
    """A picture of every note found. Time runs left to right, low notes at the bottom."""
    if not notes:
        return
    low = min(note.pitch for note in notes) - 2
    high = max(note.pitch for note in notes) + 2
    row_height = 6
    length = max(note.start + note.duration for note in notes)
    image = np.full(((high - low + 1) * row_height, int(length * pixels_per_second) + 20, 3), 22, dtype=np.uint8)
    for pitch in range(low, high + 1):
        if pitch % 12 == 0:
            y = (high - pitch) * row_height + row_height
            cv2.line(image, (0, y), (image.shape[1], y), (70, 70, 70), 1)
    for note in notes:
        x0 = int(note.start * pixels_per_second)
        x1 = max(x0 + 2, int((note.start + note.duration) * pixels_per_second) - 1)
        y0 = (high - note.pitch) * row_height
        colour = RIGHT_COLOUR if note.hand == "right" else LEFT_COLOUR
        cv2.rectangle(image, (x0, y0 + 1), (x1, y0 + row_height - 1), colour, -1)
    cv2.imwrite(str(path), image)


NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def pitch_name(pitch: int) -> str:
    return NOTE_NAMES[pitch % 12] + str(pitch // 12 - 1)


def parse_pitch(text: str) -> int:
    """Reads a note name such as E4 or F#3 as a MIDI pitch. Middle C is C4."""
    name, octave = text[:-1].upper(), text[-1]
    if name not in NOTE_NAMES or not octave.isdigit():
        raise argparse.ArgumentTypeError(f"Not a note name: {text}. Use a form such as E4 or F#3.")
    return NOTE_NAMES.index(name) + (int(octave) + 1) * 12


def read_hand_map(path: Path) -> list[HandSection]:
    """Reads a hand map file. Each entry starts at "from" seconds in the MIDI file.

    An entry has either "split_at" (this note and above is right hand), or "right_from" and
    "left_up_to" when the hands overlap. "left_also" lists notes the left hand reaches over for.
    """
    sections = []
    for entry in json.loads(path.read_text()):
        if "split_at" in entry:
            right_from = parse_pitch(entry["split_at"])
            left_up_to = right_from - 1
        else:
            right_from = parse_pitch(entry["right_from"])
            left_up_to = parse_pitch(entry["left_up_to"])
        left_also = {parse_pitch(name) for name in entry.get("left_also", [])}
        sections.append(HandSection(float(entry["from"]), right_from, left_up_to, left_also))
    if not sections:
        sys.exit(f"The hand map has no sections: {path}")
    return sections


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("video", type=Path, help="the video file")
    parser.add_argument("--start", default="0", help="where the music starts, such as 0:05")
    parser.add_argument("--end", default=None, help="where the music ends, such as 4:30 (default: end of video)")
    parser.add_argument("--out", type=Path, default=None, help="MIDI file to write (default: output/<video name>.mid)")
    parser.add_argument("--reference-row", type=int, default=None, help="pixel row where bars are read")
    parser.add_argument("--keyboard-row", type=int, default=None, help="pixel row used to find the black keys")
    parser.add_argument("--split-at", type=parse_pitch, default=None, help="for one-colour videos: this note and above is the right hand, such as E4")
    parser.add_argument("--hand-map", type=Path, default=None, help="a JSON file that sets the hands section by section (see README)")
    parser.add_argument("--min-saturation", type=int, default=None, help="how strongly coloured a bar pixel must be, 0 to 255 (default 150); lower it for pale bars")
    parser.add_argument("--min-value", type=int, default=None, help="how bright a bar pixel must be, 0 to 255 (default 185); lower it for dull bars")
    parser.add_argument("--min-note-ms", type=float, default=15, help="shorter bars are dropped as specks; very short staccato bars are about 20 ms")
    parser.add_argument("--min-gap-px", type=int, default=2, help="gaps in a bar shorter than this are closed")
    arguments = parser.parse_args()

    tool_folder = Path(__file__).resolve().parent
    out_path = arguments.out or tool_folder / "output" / f"{arguments.video.stem}.mid"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if arguments.min_saturation is not None:
        bars.MIN_SATURATION = arguments.min_saturation
    if arguments.min_value is not None:
        bars.MIN_VALUE = arguments.min_value
        bars.LOOSE_MIN_VALUE = min(bars.LOOSE_MIN_VALUE, arguments.min_value)

    capture, fps, frame_count = open_video(arguments.video)
    first = int(parse_time(arguments.start) * fps)
    last = frame_count if arguments.end is None else min(frame_count, int(parse_time(arguments.end) * fps))
    if last - first < fps:
        sys.exit("The chosen part of the video is shorter than one second.")

    key_map, median_frame = locate_keys(capture, first, last, arguments.keyboard_row)
    reference_row = arguments.reference_row or round(key_map.keyboard_top * 0.64)
    if reference_row - SPEED_ROW_GAP < 0:
        sys.exit("The note area above the keyboard is too small to read.")
    save_key_preview(median_frame, key_map, reference_row, out_path.with_name(f"{out_path.stem}_keys.png"))

    strips, uppers, lowers, hues = read_frames(capture, first, last, key_map, reference_row, median_frame.shape[1])
    speed = estimate_fall_speed(uppers, lowers, SPEED_ROW_GAP)
    if speed >= STRIP_ROWS - 1:
        sys.exit(f"The bars fall too fast for this tool ({speed:.1f} pixels a frame).")

    roll, roll_hues = build_roll(strips, hues, speed)
    slices_per_second = speed * fps
    notes = roll_to_notes(
        roll,
        slices_per_second,
        min_note_slices=max(2, round(arguments.min_note_ms / 1000 * slices_per_second)),
        min_gap_slices=arguments.min_gap_px,
        hues=roll_hues,
    )
    if not notes:
        sys.exit("No notes were found. Look at the keys preview image and check --start and --end.")

    if arguments.hand_map is not None:
        split_method = f"from the hand map {arguments.hand_map.name}"
    elif arguments.split_at is not None:
        split_at_pitch(notes, arguments.split_at)
        split_method = f"fixed, {pitch_name(arguments.split_at)} and above is the right hand"
    elif split_by_colour(notes):
        split_method = "from the two bar colours"
    else:
        split_by_position(notes)
        split_method = "guessed from position (one bar colour)"

    # Roll time is when a bar crosses the reference row. It reaches the keys a little later.
    row_to_keys_seconds = (key_map.keyboard_top - reference_row) / slices_per_second
    first_note_video_time = first / fps + min(note.start for note in notes) + row_to_keys_seconds
    shift = LEAD_IN_SECONDS - min(note.start for note in notes)
    for note in notes:
        note.start += shift
    if arguments.hand_map is not None:
        split_by_sections(notes, read_hand_map(arguments.hand_map))  # map times are MIDI file times

    write_midi(notes, out_path)
    save_roll_preview(notes, out_path.with_name(f"{out_path.stem}_roll.png"))

    right = [note for note in notes if note.hand == "right"]
    left = [note for note in notes if note.hand == "left"]
    black = sum(1 for note in notes if key_map.is_black[note.pitch - 21])
    print(f"Video: {fps:.2f} frames a second, part used {(last - first) / fps:.1f} s")
    print(f"Keyboard top at row {key_map.keyboard_top}, white key width {key_map.white_width:.2f} px, bars read at row {reference_row}")
    print(f"Fall speed {speed:.2f} px a frame, time step {1000 / slices_per_second:.1f} ms")
    print(f"Notes: {len(notes)} ({len(right)} right, {len(left)} left, {black} on black keys)")
    print(f"Range: {pitch_name(min(n.pitch for n in notes))} to {pitch_name(max(n.pitch for n in notes))}")
    print(f"Length: {max(n.start + n.duration for n in notes):.1f} s")
    print(f"Hand split: {split_method}")
    print(f"First note is played at {first_note_video_time:.2f} s in the video and at {LEAD_IN_SECONDS} s in the MIDI file")
    print(f"Wrote {out_path.relative_to(tool_folder) if out_path.is_relative_to(tool_folder) else out_path}")


if __name__ == "__main__":
    main()
