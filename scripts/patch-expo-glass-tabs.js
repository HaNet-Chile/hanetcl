#!/usr/bin/env node
/* global __dirname */
// Runs after `npm install` / `npm ci` (postinstall). It changes how high
// expo-glass-tabs floats its bar (HaNet Familias, components/family/family-tab-bar.tsx).
//
// Why: the library sits the pill 16 points into the home indicator's area
// (`insets.bottom - 16`), and muxp found it cramped (2026-11-29); 16 points
// above the safe area was then too high. The library has no prop for it, so
// the patch leaves it 4 points into that area, halfway between the two.
const fs = require('fs');
const path = require('path');

// The library's line, and the patched one of any earlier version of this script.
const LINE = /const bottomOffset = [^;]*;/;
const PATCHED = 'const bottomOffset = Math.max(insets.bottom - 4, 12) /* HaNet patch (scripts/patch-expo-glass-tabs.js) */;';

for (const file of ['build/glass-tab-bar.js', 'src/glass-tab-bar.tsx']) {
  const full = path.join(__dirname, '..', 'node_modules', 'expo-glass-tabs', file);
  if (!fs.existsSync(full)) continue;
  const source = fs.readFileSync(full, 'utf8');
  if (source.includes(PATCHED)) continue;
  if (!LINE.test(source)) {
    console.warn(`patch-expo-glass-tabs: ${file} changed upstream; the bar keeps the library's height.`);
    continue;
  }
  fs.writeFileSync(full, source.replace(LINE, PATCHED));
  console.log(`patch-expo-glass-tabs: ${file} patched.`);
}
