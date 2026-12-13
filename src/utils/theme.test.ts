import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_OPTIONS,
  ANIMATED_BG_OPTIONS,
  BG_PATTERN_OPTIONS,
  clampSurfaceOpacity,
  DEFAULT_STYLE_PREFERENCES,
  FONT_STYLE_OPTIONS,
  GLASS_MODE_OPTIONS,
  isDarkTheme,
  isValidAnimatedBgStyle,
  isValidBgPattern,
  isValidFontStyleId,
  isValidGlassMode,
  isValidThemeId,
  parseStoredPreferences,
  STUDIO_PRESETS,
  THEME_OPTIONS,
} from './theme';

test('THEME_OPTIONS provides 14 curated light and dark themes', () => {
  assert.equal(THEME_OPTIONS.length, 14);
  assert.equal(isDarkTheme('midnight'), true);
  assert.equal(isDarkTheme('obsidian'), true);
  assert.equal(isDarkTheme('aurora_night'), true);
  assert.equal(isDarkTheme('velvet_indigo'), true);
  assert.equal(isDarkTheme('espresso_noir'), true);
  assert.equal(isDarkTheme('cyber_ocean'), true);

  assert.equal(isDarkTheme('daylight'), false);
  assert.equal(isDarkTheme('nordic'), false);
  assert.equal(isDarkTheme('sunset'), false);
  assert.equal(isDarkTheme('paper'), false);
  assert.equal(isDarkTheme('royal'), false);
  assert.equal(isDarkTheme('glacier_slate'), false);
  assert.equal(isDarkTheme('matcha_zen'), false);
  assert.equal(isDarkTheme('sandstone'), false);
  assert.equal(isValidThemeId('cyber_ocean'), true);
  assert.equal(isValidThemeId('nonexistent_theme'), false);
});

test('ACCENT_OPTIONS includes 2-color and 3-color gradient mixes', () => {
  const twoColor = ACCENT_OPTIONS.filter((a) => a.mixTag === '2-Color');
  const threeColor = ACCENT_OPTIONS.filter((a) => a.mixTag === '3-Color');
  assert.ok(twoColor.length >= 3);
  assert.ok(threeColor.length >= 3);
  assert.ok(threeColor.every((a) => a.lightGrad.includes('linear-gradient')));
});

test('expanded options arrays and studio presets provide valid metadata', () => {
  assert.equal(BG_PATTERN_OPTIONS.length, 8);
  assert.equal(isValidBgPattern('diagonal'), true);
  assert.equal(isValidBgPattern('isometric'), true);
  assert.equal(isValidBgPattern('blueprint'), true);

  assert.equal(ANIMATED_BG_OPTIONS.length, 11);
  assert.equal(isValidAnimatedBgStyle('caustics'), true);
  assert.equal(isValidAnimatedBgStyle('starfield'), true);

  assert.equal(GLASS_MODE_OPTIONS.length, 7);
  assert.equal(isValidGlassMode('prism_edge'), true);
  assert.equal(isValidGlassMode('velvet'), true);
  assert.equal(isValidGlassMode('smoked'), true);

  assert.equal(FONT_STYLE_OPTIONS.length, 7);
  assert.equal(isValidFontStyleId('grotesk'), true);
  assert.equal(isValidFontStyleId('atelier'), true);
  assert.equal(isValidFontStyleId('studio_mono'), true);

  assert.equal(STUDIO_PRESETS.length, 8);
  assert.ok(STUDIO_PRESETS.every((p) => p.label.length > 0 && p.subtitle.length > 0));
});

test('parseStoredPreferences safely validates expanded options and falls back on invalid data', () => {
  assert.deepEqual(parseStoredPreferences(null), DEFAULT_STYLE_PREFERENCES);
  assert.deepEqual(parseStoredPreferences('not-json'), DEFAULT_STYLE_PREFERENCES);
  assert.deepEqual(
    parseStoredPreferences(
      JSON.stringify({
        theme: 'cyber_ocean',
        fontStyle: 'studio_mono',
        glassMode: 'prism_edge',
        surfaceOpacity: 68,
        animatedBackground: false,
        animatedBgStyle: 'caustics',
        bgPattern: 'blueprint',
        textTone: 'crisp',
        accentColor: 'tri_aurora',
        cardRadius: 'soft',
        animationIntensity: 'dynamic',
        reduceMotion: true,
      })
    ),
    {
      theme: 'cyber_ocean',
      fontStyle: 'studio_mono',
      glassMode: 'prism_edge',
      surfaceOpacity: 68,
      animatedBackground: false,
      animatedBgStyle: 'caustics',
      bgPattern: 'blueprint',
      textTone: 'crisp',
      accentColor: 'tri_aurora',
      cardRadius: 'soft',
      animationIntensity: 'dynamic',
      reduceMotion: true,
    }
  );
  assert.deepEqual(
    parseStoredPreferences(
      JSON.stringify({
        theme: 'unknown',
        fontStyle: 'bad',
        glassMode: 'nope',
        animationIntensity: 'invalid',
        surfaceOpacity: 999,
      })
    ),
    {
      ...DEFAULT_STYLE_PREFERENCES,
      surfaceOpacity: 100,
    }
  );
});

test('clampSurfaceOpacity clamps safely between 50 and 100', () => {
  assert.equal(clampSurfaceOpacity(10), 50);
  assert.equal(clampSurfaceOpacity(140), 100);
  assert.equal(clampSurfaceOpacity(77.4), 77);
  assert.equal(clampSurfaceOpacity('invalid'), DEFAULT_STYLE_PREFERENCES.surfaceOpacity);
});
