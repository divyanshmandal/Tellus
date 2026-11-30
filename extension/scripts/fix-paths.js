// scripts/fix-paths.js
// Run after vite build to fix absolute paths in extension HTML files

import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';

const DIST = 'dist';

function fixHtml(filePath) {
  let content = readFileSync(filePath, 'utf-8');
  const original = content;

  // Fix absolute /assets/ -> assets/
  content = content.replace(/src="\/assets\//g, 'src="assets/');
  content = content.replace(/href="\/assets\//g, 'href="assets/');

  // Fix absolute /offscreen.js -> offscreen.js etc.
  content = content.replace(/src="\/([\w-]+\.js)"/g, 'src="$1"');

  if (content !== original) {
    writeFileSync(filePath, content, 'utf-8');
    console.log(`✅ Fixed paths in ${filePath}`);
  }
}

// Fix all HTML files in dist root
try {
  const files = readdirSync(DIST);
  files.filter(f => f.endsWith('.html')).forEach(f => fixHtml(join(DIST, f)));
} catch (e) {
  console.error('fix-paths error:', e.message);
  process.exit(1);
}
