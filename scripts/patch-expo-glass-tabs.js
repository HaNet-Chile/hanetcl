#!/usr/bin/env node
/* global __dirname */
// Runs after `npm install` / `npm ci` (postinstall). It changes how high
// expo-glass-tabs floats its bar (HaNet Familias, components/family/family-tab-bar.tsx).
//
// Why: the library sits the pill 16 points into the home indicator's area
// (`insets.bottom - 16`), lower than HaNet's own bar, and muxp found it
// cramped (2026-11-29). The library has no prop for it, so the patch uses
// the same rest as GlobalTabBar (components/AppTabBar.tsx: the safe area,
// at least 12, plus 12) and 4 more points.
const fs = require('fs');
const path = require('path');

const ORIGINAL = 'Math.max(insets.bottom - 16, 12)';
const PATCHED = 'Math.max(insets.bottom, 12) + 16 /* HaNet patch (scripts/patch-expo-glass-tabs.js) */';

for (const file of ['build/glass-tab-bar.js', 'src/glass-tab-bar.tsx']) {
  const full = path.join(__dirname, '..', 'node_modules', 'expo-glass-tabs', file);
  if (!fs.existsSync(full)) continue;
  const source = fs.readFileSync(full, 'utf8');
  if (source.includes(PATCHED)) continue;
  if (!source.includes(ORIGINAL)) {
    console.warn(`patch-expo-glass-tabs: ${file} changed upstream; the bar keeps the library's height.`);
    continue;
  }
  fs.writeFileSync(full, source.replace(ORIGINAL, PATCHED));
  console.log(`patch-expo-glass-tabs: ${file} patched.`);
}
