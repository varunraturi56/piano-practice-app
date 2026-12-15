import { describe, expect, it } from 'vitest';
import { theme } from '../../src/render/theme';
import { visibleMsFor, ZOOM_LEVELS, zoomLevelById } from '../../src/render/zoom';

describe('zoom levels', () => {
  it('starts at normal and falls back to it for an unknown saved value', () => {
    expect(zoomLevelById(null)).toBe(ZOOM_LEVELS[0]);
    expect(zoomLevelById('on')).toBe(ZOOM_LEVELS[0]);
    expect(ZOOM_LEVELS[0].factor).toBe(1);
  });
  it('shows less time as the zoom goes up', () => {
    expect(visibleMsFor(zoomLevelById('1'))).toBe(theme.visibleMs);
    expect(visibleMsFor(zoomLevelById('2'))).toBe(theme.visibleMs / 2);
    expect(visibleMsFor(zoomLevelById('3'))).toBe(theme.visibleMs / 3);
  });
});
