/**
 * PostgreSQL Vector Store
 * pgvector HNSW indexing for semantic search
 * 
 * Based on RAG Pipeline Engineer best practices:
 * - HNSW index for better recall vs IVFFlat
 * - Metadata filtering for scoping
 * - Async bulk operations
 */

import 'dotenv/config';
import pg from 'pg';
import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://user:pass@localhost/erag'
});

/**
 * Initialize database schema
 */
export async function initSchema() {
  const client = await pool.connect();
  
  try {
    // Enable pgvector extension
    await client.query('CREATE EXTENSION IF NOT EXISTS vector');
    
    // Create document_chunks table (halfvec for >2000 dims)
    await client.query(`
      CREATE TABLE IF NOT EXISTS document_chunks (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        document_id UUID NOT NULL,
        content     TEXT NOT NULL,
        embedding   halfvec(2048),
        chunk_index INTEGER NOT NULL,
        metadata    JSONB DEFAULT '{}',
        created_at  TIMESTAMPTZ DEFAULT NOW()
      );
      
      -- HNSW index for vector similarity (halfvec)
      CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding 
      ON document_chunks USING hnsw (embedding halfvec_cosine_ops)
      WITH (m = 16, ef_construction = 128);
      
      -- Metadata index for filtering
      CREATE INDEX IF NOT EXISTS idx_document_chunks_metadata 
      ON document_chunks USING GIN (metadata);
      
      -- Document lookup
      CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id 
      ON document_chunks (document_id);
      
      -- Documents table
      CREATE TABLE IF NOT EXISTS documents (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title       TEXT NOT NULL,
        path        TEXT,
        doc_type    TEXT,
        language    TEXT,
        sha256      TEXT UNIQUE,
        metadata    JSONB DEFAULT '{}',
        created_at  TIMESTAMPTZ DEFAULT NOW(),
        updated_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    
    console.log('PostgreSQL schema initialized');
  } finally {
    client.release();
  }
}

/**
 * Bulk insert document chunks
 */
export async function ingestChunks(documentId, chunks, metadata = {}) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    for (const [idx, chunk] of chunks.entries()) {
      const content = String(chunk.content || '');
      const embeddingArray = Array.isArray(chunk.embedding)
        ? chunk.embedding
        : JSON.parse(JSON.stringify(chunk.embedding));

      // Convert array to pgvector string format
      const embeddingStr = '[' + embeddingArray.join(',') + ']';

      await client.query(
        'INSERT INTO document_chunks (document_id, content, embedding, chunk_index, metadata) VALUES ($1, $2, $3::halfvec, $4, $5)',
        [documentId, content, embeddingStr, idx, metadata]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Vector similarity search
 */
export async function vectorSearch(embedding, topK = 10, filter = null) {
  const client = await pool.connect();
  
  try {
    let query = `
      SELECT id, document_id, content, chunk_index, metadata,
             1 - (embedding <=> $1::halfvec) AS similarity
      FROM document_chunks
    `;
    
    const params = [embedding];
    let paramIdx = 2;
    
    if (filter && Object.keys(filter).length > 0) {
      query += ` WHERE metadata @> $${paramIdx}::jsonb`;
      params.push(filter);
      paramIdx++;
    }
    
    query += ` ORDER BY embedding <=> $1::halfvec LIMIT ${topK}`;
    
    const result = await client.query(query, params);
    return result.rows;
  } finally {
    client.release();
  }
}

/**
 * Hybrid search: Dense + BM25 fusion (using RRF)
 */
export async function hybridSearch(query, queryEmbedding, topK = 10, alpha = 0.7, filter = null) {
  const client = await pool.connect();
  
  try {
    const filterClause = filter ? `WHERE metadata @> '${JSON.stringify(filter)}'::jsonb` : '';
    
    // Ensure queryEmbedding is a proper array for pgvector
    const embeddingStr = '[' + queryEmbedding.join(',') + ']';
    
    const queryText = `
      WITH semantic AS (
        SELECT id, document_id, content, chunk_index, metadata,
               1 - (embedding <=> $1::halfvec) AS score,
               row_number() OVER (ORDER BY embedding <=> $1::halfvec) AS rank
        FROM document_chunks
        ${filterClause}
        ORDER BY embedding <=> $1::halfvec
        LIMIT $3
      ),
      keyword AS (
        SELECT id, document_id, content, chunk_index, metadata,
               ts_rank(to_tsvector('english', content), 
                       plainto_tsquery('english', $2)) AS score,
               row_number() OVER (
                 ORDER BY ts_rank(to_tsvector('english', content), 
                                  plainto_tsquery('english', $2)) DESC
               ) AS rank
        FROM document_chunks
        WHERE to_tsvector('english', content) @@ plainto_tsquery('english', $2)
        ${filterClause ? "AND metadata @> '{\"dummy\":true}'::jsonb" : ''}
        LIMIT $3
      ),
      fused AS (
        SELECT
            COALESCE(s.id, k.id) AS id,
            COALESCE(s.document_id, k.document_id) AS document_id,
            COALESCE(s.content, k.content) AS content,
            COALESCE(s.chunk_index, k.chunk_index) AS chunk_index,
            COALESCE(s.metadata, k.metadata) AS metadata,
            (
              ${alpha} * COALESCE(1.0 / (60 + s.rank), 0) +
              (1 - ${alpha}) * COALESCE(1.0 / (60 + k.rank), 0)
            ) AS rrf_score
        FROM semantic s
        FULL OUTER JOIN keyword k ON s.id = k.id
      )
      SELECT * FROM fused 
      ORDER BY rrf_score DESC 
      LIMIT $4
    `;
    
    const result = await client.query(queryText, [embeddingStr, query, topK * 2, topK]);
    return result.rows;
  } finally {
    client.release();
  }
}

/**
 * Get document by ID
 */
export async function getDocument(documentId) {
  const client = await pool.connect();
  
  try {
    const result = await client.query(
      'SELECT * FROM documents WHERE id = $1',
      [documentId]
    );
    return result.rows[0];
  } finally {
    client.release();
  }
}

/**
 * Get chunks for a document
 */
export async function getChunksForDocument(documentId) {
  const client = await pool.connect();
  
  try {
    const result = await client.query(`
      SELECT * FROM document_chunks 
      WHERE document_id = $1 
      ORDER BY chunk_index
    `, [documentId]);
    return result.rows;
  } finally {
    client.release();
  }
}

/**
 * Update document metadata
 */
export async function updateDocument(documentId, updates) {
  const client = await pool.connect();
  
  try {
    const setClause = Object.keys(updates)
      .map((key, idx) => `${key} = $${idx + 1}`)
      .join(', ');
    
    await client.query(`
      UPDATE documents 
      SET ${setClause}, updated_at = NOW()
      WHERE id = $${Object.keys(updates).length + 1}
    `, [...Object.values(updates), documentId]);
  } finally {
    client.release();
  }
}

/**
 * Delete document and chunks
 */
export async function deleteDocument(documentId) {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM document_chunks WHERE document_id = $1', [documentId]);
    await client.query('DELETE FROM documents WHERE id = $1', [documentId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Get document count
 */
export async function getDocumentCount() {
  const client = await pool.connect();
  
  try {
    const result = await client.query('SELECT count(*) FROM documents');
    return result.rows[0].count;
  } finally {
    client.release();
  }
}

/**
 * Get chunk count
 */
export async function getChunkCount() {
  const client = await pool.connect();
  
  try {
    const result = await client.query('SELECT count(*) FROM document_chunks');
    return result.rows[0].count;
  } finally {
    client.release();
  }
}

/**
 * Close pool
 */
export async function close() {
  await pool.end();
}

export { pool };