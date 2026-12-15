/**
 * Embedding Service
 * Async batch embedding with NVIDIA or OpenAI embeddings
 * Rate limit handling and caching
 * 
 * Based on RAG Pipeline Engineer best practices:
 * - Batch embedding (100 docs at a time)
 * - Verify embedding indices match input order
 * - Cache for performance
 * 
 * Supports:
 * - NVIDIA AI Foundation embeddings (NVIDIA_API_KEY) - direct HTTP API
 * - OpenAI embeddings (OPENAI_API_KEY)
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import axios from 'axios';

const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
const BATCH_SIZE = parseInt(process.env.EMBEDDING_BATCH_SIZE) || 100;
const CACHE_DIR = process.env.EMBEDDING_CACHE_DIR || './embeddings/cache';

// Ensure cache directory exists
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

// Provider detection
const USE_NVIDIA = !!process.env.NVIDIA_API_KEY;
const USE_OPENAI = !!process.env.OPENAI_API_KEY;

/**
 * Generate embeddings using NVIDIA AI API
 */
async function embedWithNVIDIA(texts, model) {
  const baseUrl = process.env.NVIDIA_API_BASE || 'https://integrate.api.nvidia.com/v1';
  const apiKey = process.env.NVIDIA_API_KEY;
  
  // NVIDIA uses /v1/embeddings (plural) endpoint
  // Asymmetric models (like nemotron-3.5-embed-8b) require input_type
  const isAsymmetric = model.includes('nemotron-3.5-embed') || model.includes('nv-embedqa');
  const requestBody = {
    model,
    input: texts,
    encoding_format: 'float'
  };
  if (isAsymmetric) {
    requestBody.input_type = 'query';  // or 'passage' for document embeddings
  }
  
  const response = await axios.post(
    `${baseUrl}/embeddings`,
    requestBody,
    {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    }
  );
  
  // NVIDIA API returns embeddings directly
  const embeddings = Array.isArray(response.data.data) 
    ? response.data.data.map((d, idx) => {
        if (d.embedding) return d.embedding;
        if (Array.isArray(d)) return d;
        throw new Error(`Invalid embedding format at index ${idx}`);
      })
    : response.data.embeddings || response.data;
  
  if (embeddings.length !== texts.length) {
    throw new Error(`Embedding count mismatch: expected ${texts.length}, got ${embeddings.length}`);
  }
  
  return embeddings;
}

/**
 * Generate embeddings using OpenAI API
 */
async function embedWithOpenAI(texts, model, batchSize) {
  const OpenAI = (await import('openai')).default;
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  
  const allEmbeddings = [];
  
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    
    const response = await client.embeddings.create({
      input: batch,
      model: model
    });

    // Verify indices match input order
    const indexed = response.data.sort((a, b) => a.index - b.index);
    if (indexed.some((item, idx) => item.index !== idx)) {
      throw new Error('Embedding indices do not match input order');
    }

    allEmbeddings.push(...indexed.map(item => item.embedding));
  }
  
  return allEmbeddings;
}

/**
 * Generate embeddings for a batch of texts
 * Supports both NVIDIA and OpenAI APIs
 * @param {string[]} texts - Array of text strings
 * @param {string} model - Model name (default: text-embedding-3-small or NV-Embed-QA-01)
 * @param {number} batchSize - Batch size for API calls (default: 100)
 * @returns {Promise<float[]>} - Array of embeddings
 */
export async function embedBatch(texts, model = EMBEDDING_MODEL, batchSize = BATCH_SIZE) {
  if (texts.length === 0) return [];
  
  // Use NVIDIA API if configured
  if (USE_NVIDIA) {
    return embedWithNVIDIA(texts, model);
  }
  
  // Fall back to OpenAI
  if (USE_OPENAI) {
    return embedWithOpenAI(texts, model, batchSize);
  }
  
  throw new Error('No embedding provider configured. Set NVIDIA_API_KEY or OPENAI_API_KEY');
}

/**
 * Get embedding with caching
 * @param {string} text - Text to embed
 * @returns {Promise<float[]>}
 */
export async function embedWithCache(text) {
  const hash = sha256(text);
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
 * Generate SHA-256 hash for provenance
 */
export function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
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

/**
 * Detect available embedding provider
 */
export function getEmbeddingProvider() {
  if (USE_NVIDIA) return 'nvidia';
  if (USE_OPENAI) return 'openai';
  return 'none';
}

// Export configuration
export { EMBEDDING_MODEL, CACHE_DIR, BATCH_SIZE, USE_NVIDIA, USE_OPENAI };