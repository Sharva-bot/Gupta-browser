'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAnalysis, buildDesignPrompt } = require('../../src/main/site-design-analysis');

test('normalizeAnalysis bounds arrays and fields', () => {
  const result = normalizeAnalysis({
    title: 'x'.repeat(500),
    url: 'https://example.test/page',
    fonts: ['A'.repeat(400), 'Inter 400 normal'],
    colors: [{ value: '#fff', uses: 3 }],
    images: [{ src: 'https://example.test/a.png', alt: 'Hero', width: 800, height: 600 }],
    videos: [{ src: 'https://example.test/a.mp4', autoplay: true }],
    models: ['https://example.test/model.glb'],
    design: { dark: true, roundedElements: 5, grids: 2 },
  });
  assert.equal(result.title.length, 160);
  assert.equal(result.fonts.length, 2);
  assert.equal(result.fonts[0].length, 180);
  assert.equal(result.design.dark, true);
});

test('buildDesignPrompt includes fonts, colors, media and 3D assets', () => {
  const prompt = buildDesignPrompt({
    title: 'Demo',
    url: 'https://example.test/',
    viewport: { width: 1440, height: 900 },
    fonts: ['Inter 600 normal'],
    colors: [{ value: '#112233', uses: 12 }],
    images: [{ src: 'https://example.test/hero.png', alt: 'Hero', width: 1200, height: 700 }],
    videos: [{ src: 'https://example.test/bg.mp4', poster: '', autoplay: true, loop: true, muted: true }],
    models: ['https://example.test/scene.glb'],
    design: { dark: true, roundedElements: 8, shadowElements: 3, glassElements: 1, grids: 4, flexes: 6, animatedElements: 2, headingCount: 5, modelTagCount: 1, semanticSections: 7, bodyPadding: '24px', bodyFont: 'Inter' },
  });
  for (const phrase of ['Design language:', 'Inter 600 normal', '#112233', 'hero.png', 'bg.mp4', 'scene.glb']) {
    assert.ok(prompt.includes(phrase), phrase);
  }
  assert.equal(buildDesignPrompt(null), '');
});
