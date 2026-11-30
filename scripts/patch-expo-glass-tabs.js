#!/usr/bin/env node
/* global __dirname */
// Runs after `npm install` / `npm ci` (postinstall). It changes how high
// expo-glass-tabs floats its bar (HaNet Familias, components/family/family-tab-bar.tsx).
//
// Why: the library sits the pill 16 points into the home indicator's area
// (`insets.bottom - 16`), and muxp found it cramped (2026-11-29); 16 points
// above the safe area was then too high. The library has no prop for it, so
// the patch leaves it 4 points into that area, halfway between the two.
//
// It also pins the glass to the dark material (2026-11-30). The library's
// GlassView has no colorScheme, so it follows the phone: with the phone in
// light mode the bar turned milky white over HaNet's dark screens, which muxp
// found ugly. HaNet is dark only, so its glass is always the dark one.
const fs = require('fs');
const path = require('path');

// The library's line, and the patched one of any earlier version of this script.
const LINE = /const bottomOffset = [^;]*;/;
const PATCHED = 'const bottomOffset = Math.max(insets.bottom - 4, 12) /* HaNet patch (scripts/patch-expo-glass-tabs.js) */;';

// The glass, in the compiled file and in the source.
const GLASS = [
  ['_jsx(AnimatedGlassView, { glassEffectStyle: "regular",', '_jsx(AnimatedGlassView, { colorScheme: "dark", glassEffectStyle: "regular",'],
  ['<AnimatedGlassView\n                glassEffectStyle="regular"', '<AnimatedGlassView\n                colorScheme="dark"\n                glassEffectStyle="regular"'],
];

for (const file of ['build/glass-tab-bar.js', 'src/glass-tab-bar.tsx']) {
  const full = path.join(__dirname, '..', 'node_modules', 'expo-glass-tabs', file);
  if (!fs.existsSync(full)) continue;
  let source = fs.readFileSync(full, 'utf8');
  const before = source;
  if (!source.includes(PATCHED)) {
    if (LINE.test(source)) source = source.replace(LINE, PATCHED);
    else console.warn(`patch-expo-glass-tabs: ${file} changed upstream; the bar keeps the library's height.`);
  }
  if (!source.includes('colorScheme')) {
    const pair = GLASS.find(([from]) => source.includes(from));
    if (pair) source = source.replace(pair[0], pair[1]);
    else console.warn(`patch-expo-glass-tabs: ${file} changed upstream; the glass follows the phone's scheme.`);
  }
  if (source === before) continue;
  fs.writeFileSync(full, source);
  console.log(`patch-expo-glass-tabs: ${file} patched.`);
}
