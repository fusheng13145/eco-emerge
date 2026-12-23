import { describe, expect, it } from 'vitest';
import { compactNumber, lineageColor, lineageHue, weatherLabel } from './format';

describe('format utilities', () => {
  it('assigns deterministic golden-angle hues to lineages', () => {
    expect(lineageHue(1)).toBeGreaterThanOrEqual(0);
    expect(lineageColor(12)).toBe(lineageColor(12));
    expect(lineageColor(1)).not.toBe(lineageColor(2));
  });

  it('formats compact counts and weather labels', () => {
    expect(compactNumber(12345)).toBe('12.3k');
    expect(weatherLabel('rain')).toBe('降雨增湿');
  });
});
