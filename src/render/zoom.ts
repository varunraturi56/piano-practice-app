import { theme } from './theme';

export interface ZoomLevel {
  id: string;
  label: string;
  /** How many times taller the note bars are than normal. */
  factor: number;
}

/** Zoom stretches the notes in height only. The keyboard always shows every key the song uses. */
export const ZOOM_LEVELS: readonly ZoomLevel[] = [
  { id: '1', label: 'Normal', factor: 1 },
  { id: '1.5', label: '1.5x taller', factor: 1.5 },
  { id: '2', label: '2x taller', factor: 2 },
  { id: '3', label: '3x taller', factor: 3 },
];

export function zoomLevelById(id: string | null): ZoomLevel {
  return ZOOM_LEVELS.find((level) => level.id === id) ?? ZOOM_LEVELS[0];
}

/** Song time shown between the top of the screen and the play line. Less time means taller bars. */
export function visibleMsFor(level: ZoomLevel): number {
  return theme.visibleMs / level.factor;
}
