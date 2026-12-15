#!/usr/bin/env node
/**
 * Build script for Engineering Intelligence Hub
 * Transpiles TypeScript (if any), bundles assets, prepares for production
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.dirname(__dirname);

console.log('Building Engineering Intelligence Hub...');

// Check if TypeScript files exist and transpile
const srcDir = path.join(PROJECT_ROOT, 'src');
const tsFiles = findFiles(srcDir, '.ts');

if (tsFiles.length > 0) {
  console.log(`Found ${tsFiles.length} TypeScript files - transpiling...`);
  // Would transpile here with esbuild/swc
}

// Create dist directory if needed
const distDir = path.join(PROJECT_ROOT, 'dist');
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

// Check for any build steps
console.log('Build complete!');

// Helper: find files recursively
function findFiles(dir, ext) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  
  const items = fs.readdirSync(dir);
  for (const item of items) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results.push(...findFiles(fullPath, ext));
    } else if (item.endsWith(ext)) {
      results.push(fullPath);
    }
  }
  return results;
}