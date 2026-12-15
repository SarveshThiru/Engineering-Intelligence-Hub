/**
 * Database Migration Script
 * Creates initial schema for documents, chunks, and vector indexes
 */

import 'dotenv/config';
import { Pool } from 'pg';
import { initSchema as initKgSchema } from '../kg/neo4j.js';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://user:pass@localhost/erag'
});

async function runMigrations() {
  const client = await pool.connect();
  
  try {
    console.log('Running database migrations...');
    
    await client.query('BEGIN');
    
    // Enable required extensions
    await client.query('CREATE EXTENSION IF NOT EXISTS vector');
    await client.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    
    // PostgreSQL RAG schema
    await client.query(`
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
      
      -- Document chunks with embeddings
      -- 2048 dimensions for nemotron-3.5-embed-1b
      DROP TABLE IF EXISTS document_chunks CASCADE;
      CREATE TABLE document_chunks (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        content     TEXT NOT NULL,
        embedding   halfvec(2048),
        chunk_index INTEGER NOT NULL,
        metadata    JSONB DEFAULT '{}',
        created_at  TIMESTAMPTZ DEFAULT NOW()
      );
      
      -- HNSW index for cosine similarity search (supports halfvec)
      CREATE INDEX idx_document_chunks_embedding 
      ON document_chunks USING hnsw (embedding halfvec_cosine_ops)
      WITH (m = 16, ef_construction = 128);
      
      -- GIN index for metadata filtering
      CREATE INDEX IF NOT EXISTS idx_document_chunks_metadata 
      ON document_chunks USING GIN (metadata);
      
      -- Document lookup indexes
      CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id 
      ON document_chunks (document_id);
      
      CREATE INDEX IF NOT EXISTS idx_documents_sha256 
      ON documents (sha256);
      
      CREATE INDEX IF NOT EXISTS idx_documents_doc_type 
      ON documents (doc_type);
      
      CREATE INDEX IF NOT EXISTS idx_documents_created 
      ON documents (created_at DESC);
      
      -- Full text search for BM25 hybrid search
      CREATE INDEX IF NOT EXISTS idx_document_chunks_text_search 
      ON document_chunks USING GIN (to_tsvector('english', content));
    `);
    
    await client.query('COMMIT');
    
    console.log('PostgreSQL migrations completed ✓');
    
    // Initialize Neo4j schema (skip if not available)
    try {
      await initKgSchema();
      console.log('Neo4j schema initialized ✓');
    } catch (neo4jError) {
      console.warn('Neo4j not available - knowledge graph features disabled. Start Neo4j to enable.');
    }
    
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', error);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch(error => {
  console.error('Migration error:', error);
  process.exit(1);
});