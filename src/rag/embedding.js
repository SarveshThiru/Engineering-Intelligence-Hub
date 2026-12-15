/**
 * Embedding Service
 * Async batch embedding with OpenAI text-embedding-3-small
 * Rate limit handling and caching
 * 
 * Based on RAG Pipeline Engineer best practices:
 * - Batch embedding (100 docs at a time)
 * - Verify embedding indices match input order
 * - Cache for performance
 */

import OpenAI from 'openai';
import fs from 'fs';
import path from 'path';

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
const BATCH_SIZE = parseInt(process.env.EMBEDDING_BATCH_SIZE) || 100;
const CACHE_DIR = process.env.EMBEDDING_CACHE_DIR || './embeddings/cache';

// Ensure cache directory exists
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

/**
 * Generate embeddings for a batch of texts
 * @param {string[]} texts - Array of text strings
 * @param {number} batchSize - Batch size for API calls
 * @returns {Promise<float[]>} - Array of embeddings
 */
export async function embedBatch(texts, batchSize = BATCH_SIZE) {
  const allEmbeddings = [];
  
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    
    try {
      const response = await client.embeddings.create({
        input: batch,
        model: EMBEDDING_MODEL
      });

      // Verify indices match input order
      const indexed = response.data.sort((a, b) => a.index - b.index);
      if (indexed.some((item, idx) => item.index !== idx)) {
        throw new Error('Embedding indices do not match input order');
      }

      allEmbeddings.push(...indexed.map(item => item.embedding));
    } catch (error) {
      console.error(`Embedding batch ${i / batchSize + 1} failed:`, error);
      throw error;
    }
  }

  return allEmbeddings;
}

/**
 * Get embedding with caching
 * @param {string} text - Text to embed
 * @returns {Promise<float[]>}
 */
export async function embedWithCache(text) {
  const hash = simpleHash(text);
  const cachePath = path.join(CACHE_DIR, `${hash}.json`);
  
  if (fs.existsSync(cachePath)) {
    const cached = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
    return cached.embedding;
  }

  const embeddings = await embedBatch([text]);
  const embedding = embeddings[0];

  // Cache the result
  fs.writeFileSync(cachePath, JSON.stringify({
    text,
    embedding,
    cached_at: new Date().toISOString()
  }), 'utf-8');

  return embedding;
}

/**
 * Simple hash for cache key
 */
function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash).toString(36);
}

/**
 * Generate SHA-256 hash for provenance
 */
export function sha256(text) {
  const crypto = require('crypto');
  return crypto.createHash('sha256').update(text).digest('hex');
}

/**
 * Clear embedding cache
 */
export function clearCache() {
  if (fs.existsSync(CACHE_DIR)) {
    fs.rmSync(CACHE_DIR, { recursive: true, force: true });
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

/**
 * Get cache stats
 */
export function getCacheStats() {
  const files = fs.readdirSync(CACHE_DIR).filter(f => f.endsWith('.json'));
  return {
    total: files.length,
    size: files.reduce((acc, f) => acc + fs.statSync(path.join(CACHE_DIR, f)).size, 0)
  };
}

export { client, EMBEDDING_MODEL, CACHE_DIR };