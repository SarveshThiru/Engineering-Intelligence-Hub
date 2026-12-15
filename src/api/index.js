/**
 * Engineering Intelligence Hub - API Server
 * REST API for RAG queries and document management
 */

import express from 'express';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import { initSchema as initDbSchema } from '../db/postgres.js';
import { initSchema as initKgSchema, getEntity, healthCheck as kgHealth } from '../kg/neo4j.js';
import { embedBatch } from '../rag/embedding.js';
import { vectorSearch, hybridSearch, getDocument, getChunksForDocument } from '../db/postgres.js';
import { chunkDocument } from '../rag/chunker.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/api/v1/health', async (req, res) => {
  const dbHealthy = await checkDbHealth();
  const kgHealthy = await checkKgHealth();
  
  res.json({
    status: 'healthy',
    checks: { database: dbHealthy, knowledge_graph: kgHealthy },
    timestamp: new Date().toISOString()
  });
});

// Search query endpoint
app.get('/api/v1/query', async (req, res) => {
  try {
    const { q: query, top_k = 10, use_hybrid = true, alpha = 0.7 } = req.query;
    
    if (!query) {
      return res.status(400).json({ error: 'Query parameter "q" is required' });
    }

    // Generate query embedding
    const [queryEmbedding] = await embedBatch([query]);
    
    // Hybrid search
    const results = use_hybrid
      ? await hybridSearch(query, queryEmbedding, parseInt(top_k), parseFloat(alpha))
      : await vectorSearch(queryEmbedding, parseInt(top_k));

    res.json({
      query,
      results: results.map(r => ({
        chunk_id: r.id,
        document_id: r.document_id,
        content: r.content,
        score: r.score,
        metadata: r.metadata
      })),
      count: results.length
    });
  } catch (error) {
    console.error('Query error:', error);
    res.status(500).json({ error: 'Search failed', details: error.message });
  }
});

// Get entity with provenance
app.get('/api/v1/entities/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { hops = 2 } = req.query;
    
    const entity = await getEntity(id, parseInt(hops));
    
    if (!entity) {
      return res.status(404).json({ error: 'Entity not found' });
    }

    res.json(entity);
  } catch (error) {
    res.status(500).json({ error: 'Entity lookup failed', details: error.message });
  }
});

// Document management
app.get('/api/v1/documents', async (req, res) => {
  try {
    const { limit = 50, offset = 0 } = req.query;
    const client = (await import('../db/postgres.js')).pool;
    
    const result = await client.query(`
      SELECT id, title, path, doc_type, language, created_at, updated_at
      FROM documents
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2
    `, [parseInt(limit), parseInt(offset)]);
    
    res.json({
      documents: result.rows,
      count: result.rowCount
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to list documents' });
  }
});

app.get('/api/v1/documents/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await getDocument(id);
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }
    
    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get document' });
  }
});

app.get('/api/v1/documents/:id/chunks', async (req, res) => {
  try {
    const { id } = req.params;
    const chunks = await getChunksForDocument(id);
    res.json(chunks);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get chunks' });
  }
});

// Analytics endpoints
app.get('/api/v1/analytics/queries', async (req, res) => {
  // Placeholder for query analytics
  res.json({ message: 'Query analytics endpoint' });
});

app.get('/api/v1/analytics/ingestion', async (req, res) => {
  const { getDocumentCount, getChunkCount } = await import('../db/postgres.js');
  
  res.json({
    documents: await getDocumentCount(),
    chunks: await getChunkCount(),
    ingestion_rate: 'N/A'
  });
});

// Health check helpers
async function checkDbHealth() {
  try {
    const { getDocumentCount } = await import('../db/postgres.js');
    await getDocumentCount();
    return true;
  } catch {
    return false;
  }
}

async function checkKgHealth() {
  try {
    await kgHealth();
    return true;
  } catch {
    return false;
  }
}

// Initialize and start server
async function start() {
  try {
    // Initialize schemas
    await initDbSchema();
    await initKgSchema();
    
    app.listen(PORT, () => {
      console.log(`Engineering Intelligence Hub API running on port ${PORT}`);
      console.log(`Health: http://localhost:${PORT}/api/v1/health`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();