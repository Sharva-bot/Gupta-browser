'use strict';

// Bounded, local-only extraction of a site's design language. Nothing is sent
// anywhere: main executes this in the active tab and shapes a small result for
// the settings prompt UI.

const ANALYZE_SCRIPT = `(() => {
  const clean = (value, max) => String(value == null ? '' : value).trim().slice(0, max);
  const result = {
    title: clean(document.title, 160),
    url: clean(location.href, 500),
    viewport: { width: innerWidth, height: innerHeight },
    fonts: [],
    cssVars: {},
    colors: [],
    images: [],
    videos: [],
    models: [],
    design: {},
  };

  const fontSet = new Set();
  const addFont = (el) => {
    if (!el) return;
    const family = getComputedStyle(el).fontFamily;
    if (family) fontSet.add(clean(family, 180));
  };
  addFont(document.body);
  for (const el of Array.from(document.querySelectorAll('h1,h2,h3,p,button,a,code,pre,input')).slice(0, 40)) addFont(el);
  if (document.fonts) {
    for (const face of Array.from(document.fonts).slice(0, 24)) {
      if (face.family) fontSet.add(clean(face.family + ' ' + face.weight + ' ' + face.style, 180));
    }
  }
  result.fonts = Array.from(fontSet).slice(0, 14);

  const rootStyle = getComputedStyle(document.documentElement);
  for (const name of ['--accent', '--bg', '--background', '--foreground', '--text', '--color-primary', '--font-sans']) {
    const value = rootStyle.getPropertyValue(name).trim();
    if (value) result.cssVars[name] = clean(value, 120);
  }

  const colorCounts = new Map();
  let rounded = 0;
  let shadows = 0;
  let glass = 0;
  let grids = 0;
  let flexes = 0;
  let animated = 0;
  const nodes = Array.from(document.querySelectorAll('body *')).slice(0, 260);
  for (const el of nodes) {
    const style = getComputedStyle(el);
    for (const key of ['color', 'backgroundColor', 'borderTopColor']) {
      const color = style[key];
      if (color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)') {
        colorCounts.set(color, (colorCounts.get(color) || 0) + 1);
      }
    }
    if (style.borderRadius && style.borderRadius !== '0px') rounded += 1;
    if (style.boxShadow && style.boxShadow !== 'none') shadows += 1;
    if ((style.backdropFilter && style.backdropFilter !== 'none') || (style.webkitBackdropFilter && style.webkitBackdropFilter !== 'none')) glass += 1;
    if (style.display === 'grid') grids += 1;
    if (style.display === 'flex') flexes += 1;
    if (style.animationName && style.animationName !== 'none') animated += 1;
  }
  result.colors = Array.from(colorCounts.entries())
    .sort((a, b) => b[1] - a[1]).slice(0, 14)
    .map(([value, uses]) => ({ value: clean(value, 80), uses }));

  for (const img of Array.from(document.querySelectorAll('img')).slice(0, 14)) {
    result.images.push({
      src: clean(img.currentSrc || img.src, 300),
      alt: clean(img.alt, 120),
      width: img.naturalWidth || 0,
      height: img.naturalHeight || 0,
    });
  }
  for (const video of Array.from(document.querySelectorAll('video')).slice(0, 8)) {
    result.videos.push({
      src: clean(video.currentSrc || video.src, 300),
      poster: clean(video.poster, 300),
      autoplay: video.autoplay,
      loop: video.loop,
      muted: video.muted,
    });
  }
  const modelRe = /\\.(glb|gltf|fbx|obj|usdz|hdr|exr)(\\?|$)/i;
  const assetSet = new Set();
  for (const el of Array.from(document.querySelectorAll('*')).slice(0, 400)) {
    for (const attr of ['src', 'href', 'data-src', 'data-model', 'data-asset', 'poster']) {
      const value = el.getAttribute && el.getAttribute(attr);
      if (value && modelRe.test(value)) assetSet.add(clean(value, 300));
    }
  }
  result.models = Array.from(assetSet).slice(0, 10);
  const modelTagCount = document.querySelectorAll('model-viewer,a-scene,canvas').length;

  const bodyStyle = getComputedStyle(document.body);
  result.design = {
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
    bodyBackground: clean(bodyStyle.backgroundColor, 80),
    bodyColor: clean(bodyStyle.color, 80),
    bodyFont: clean(bodyStyle.fontFamily, 180),
    bodyPadding: clean(bodyStyle.padding, 80),
    roundedElements: rounded,
    shadowElements: shadows,
    glassElements: glass,
    grids,
    flexes,
    animatedElements: animated,
    headingCount: document.querySelectorAll('h1,h2,h3').length,
    modelTagCount,
    semanticSections: document.querySelectorAll('header,main,section,article,footer,nav,aside').length,
  };
  return result;
})()`;

function boundedList(value, limit, mapper = (entry) => entry) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, limit).map(mapper).filter(Boolean);
}

function normalizeAnalysis(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    title: String(raw.title || '').slice(0, 160),
    url: String(raw.url || '').slice(0, 500),
    viewport: {
      width: Number(raw.viewport?.width) || 0,
      height: Number(raw.viewport?.height) || 0,
    },
    fonts: boundedList(raw.fonts, 14, (font) => String(font).slice(0, 180) || null),
    cssVars: raw.cssVars && typeof raw.cssVars === 'object'
      ? Object.fromEntries(Object.entries(raw.cssVars).slice(0, 8)
        .map(([key, value]) => [String(key).slice(0, 40), String(value).slice(0, 120)]))
      : {},
    colors: boundedList(raw.colors, 14, (entry) => ({
      value: String(entry?.value || '').slice(0, 80),
      uses: Number(entry?.uses) || 0,
    })),
    images: boundedList(raw.images, 14, (entry) => ({
      src: String(entry?.src || '').slice(0, 300),
      alt: String(entry?.alt || '').slice(0, 120),
      width: Number(entry?.width) || 0,
      height: Number(entry?.height) || 0,
    })),
    videos: boundedList(raw.videos, 8, (entry) => ({
      src: String(entry?.src || '').slice(0, 300),
      poster: String(entry?.poster || '').slice(0, 300),
      autoplay: entry?.autoplay === true,
      loop: entry?.loop === true,
      muted: entry?.muted === true,
    })),
    models: boundedList(raw.models, 10, (entry) => String(entry).slice(0, 300) || null),
    design: {
      dark: raw.design?.dark === true,
      bodyBackground: String(raw.design?.bodyBackground || '').slice(0, 80),
      bodyColor: String(raw.design?.bodyColor || '').slice(0, 80),
      bodyFont: String(raw.design?.bodyFont || '').slice(0, 180),
      bodyPadding: String(raw.design?.bodyPadding || '').slice(0, 80),
      roundedElements: Number(raw.design?.roundedElements) || 0,
      shadowElements: Number(raw.design?.shadowElements) || 0,
      glassElements: Number(raw.design?.glassElements) || 0,
      grids: Number(raw.design?.grids) || 0,
      flexes: Number(raw.design?.flexes) || 0,
      animatedElements: Number(raw.design?.animatedElements) || 0,
      headingCount: Number(raw.design?.headingCount) || 0,
      modelTagCount: Number(raw.design?.modelTagCount) || 0,
      semanticSections: Number(raw.design?.semanticSections) || 0,
    },
  };
}

function buildDesignPrompt(data) {
  const info = normalizeAnalysis(data);
  if (!info) return '';
  const lines = [
    'Recreate this website as closely as possible in a single modern web page.',
    '',
    `Page: ${info.title || 'Untitled'}`,
    `Source: ${info.url || 'unknown'}`,
    `Reference viewport: ${info.viewport.width}×${info.viewport.height}`,
    '',
    'Design language:',
    `- Overall: ${info.design.dark ? 'dark' : 'light'} theme; ${info.design.semanticSections} semantic landmark elements; ${info.design.headingCount} headings.`,
    `- Layout: ${info.design.grids} grid containers, ${info.design.flexes} flex containers; sample body padding ${info.design.bodyPadding || 'not set'}.`,
    `- Surfaces: ${info.design.roundedElements} rounded elements, ${info.design.shadowElements} with shadows, ${info.design.glassElements} with frosted-glass backdrop filters.`,
    `- Motion: ${info.design.animatedElements} animated elements; keep motion subtle and respect prefers-reduced-motion.`,
    `- Model/canvas tags found: ${info.design.modelTagCount}.`,
    '',
    'Typography:',
    ...(info.fonts.length ? info.fonts.map((font) => `- ${font}`) : ['- No font families could be read.']),
    `- Body font: ${info.design.bodyFont || 'not set'}`,
    '',
    'Color system (most frequent computed colors first):',
    ...(info.colors.length
      ? info.colors.map((color) => `- ${color.value} (${color.uses} uses)`)
      : ['- No colors could be read.']),
    ...(Object.keys(info.cssVars).length
      ? ['', 'CSS custom properties:', ...Object.entries(info.cssVars).map(([key, value]) => `- ${key}: ${value}`)]
      : []),
    '',
    'Images:',
    ...(info.images.length
      ? info.images.map((image) => `- ${image.alt ? image.alt + ' — ' : ''}${image.src} (${image.width}×${image.height})`)
      : ['- No images found.']),
    '',
    'Video:',
    ...(info.videos.length
      ? info.videos.map((video) => `- ${video.src}${video.poster ? ' poster=' + video.poster : ''}${video.autoplay ? ' autoplay' : ''}${video.loop ? ' loop' : ''}${video.muted ? ' muted' : ''}`)
      : ['- No video elements found.']),
    '',
    '3D / HDR assets:',
    ...(info.models.length ? info.models.map((model) => `- ${model}`) : ['- No glb/gltf/fbx/obj/usdz/hdr/exr asset URLs found.']),
    '',
    'Implementation requirements:',
    '- Match the visual hierarchy, spacing rhythm, border radii, shadows, and color usage above.',
    '- Use semantic HTML, responsive layout, and locally available fallbacks for every font.',
    '- Recreate media placement with the same URLs where allowed, otherwise use equivalent placeholders.',
    '- Include any 3D/HDR assets with a compatible viewer (for example model-viewer) when URLs are present.',
    '- Do not include analytics, tracking scripts, credentials, or tokens from the source page.',
    '',
    'Return complete HTML, CSS, and minimal JavaScript as one runnable project.',
  ];
  return lines.join('\n');
}

module.exports = { ANALYZE_SCRIPT, normalizeAnalysis, buildDesignPrompt };
