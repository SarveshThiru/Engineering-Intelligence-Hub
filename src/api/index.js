/**
 * Engineering Intelligence Hub - API Server
 * REST API for RAG queries and document management
 * Production-ready with security, logging, and monitoring
 */

import express from 'express';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import { initSchema as initDbSchema } from '../db/postgres.js';
import { initSchema as initKgSchema, getEntity, healthCheck as kgHealth } from '../kg/neo4j.js';
import { embedBatch } from '../rag/embedding.js';
import { vectorSearch, hybridSearch, getDocument, getChunksForDocument } from '../db/postgres.js';
import { chunkDocument } from '../rag/chunker.js';
import { CHUNK_SIZES } from '../rag/chunker.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Trust proxy for rate limiting behind reverse proxy
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", 'https:'],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"]
    }
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
}));

// CORS configuration
const corsOptions = {
  origin: process.env.CORS_ORIGINS?.split(',') || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  credentials: true,
  maxAge: 86400
};
app.use(cors(corsOptions));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000'), // 1 minute
  max: parseInt(process.env.RATE_LIMIT_MAX || '100'), // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests',
    details: `Rate limit exceeded. Try again in ${process.env.RATE_LIMIT_WINDOW_MS || 60000}ms.`
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV === 'test'
});
app.use(limiter);

// Body parsing limits
app.use(express.json({
  limit: process.env.MAX_BODY_SIZE || '1mb',
  strict: true
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Request logging (structured for production)
const logger = {
  info: (msg, meta = {}) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', message: msg, ...meta })),
  warn: (msg, meta = {}) => console.warn(JSON.stringify({ timestamp: new Date().toISOString(), level: 'warn', message: msg, ...meta })),
  error: (msg, meta = {}) => console.error(JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', message: msg, ...meta })),
  debug: (msg, meta = {}) => process.env.NODE_ENV === 'development' && console.debug(JSON.stringify({ timestamp: new Date().toISOString(), level: 'debug', message: msg, ...meta }))
};

// Morgan for HTTP request logging in production
if (process.env.NODE_ENV === 'production') {
  app.use(morgan('combined'));
} else {
  app.use(morgan('dev'));
}

// Error handling middleware
function errorHandler(err, req, res, next) {
  logger.error('Unhandled error', { 
    error: err.message, 
    stack: err.stack?.split('\n').slice(0, 5).join('\n'),
    path: req.path,
    method: req.method,
    ip: req.ip
  });

  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
}

// Async handler wrapper
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * Input validation middleware
 */
function validateQuery(req, res, next) {
  const { q } = req.query;
  if (!q || typeof q !== 'string' || q.trim().length === 0) {
    return res.status(400).json({ error: 'Query parameter "q" is required and must be non-empty' });
  }
  if (q.length > 1000) {
    return res.status(400).json({ error: 'Query too long (max 1000 characters)' });
  }
  req.query.q = q.trim();
  next();
}

function validateSearchOptions(req, res, next) {
  const { top_k = 10, use_hybrid = 'true', alpha = 0.7 } = req.query;
  const parsedTopK = parseInt(top_k);
  const parsedAlpha = parseFloat(alpha);

  if (isNaN(parsedTopK) || parsedTopK < 1 || parsedTopK > 100) {
    return res.status(400).json({ error: 'top_k must be a number between 1 and 100' });
  }
  if (parsedAlpha < 0 || parsedAlpha > 1) {
    return res.status(400).json({ error: 'alpha must be between 0 and 1' });
  }

  req.query.top_k = parsedTopK;
  req.query.alpha = parsedAlpha;
  req.query.use_hybrid = use_hybrid === 'true';
  next();
}

// Health check
app.get('/api/v1/health', async (req, res) => {
  const checks = {
    database: await checkDbHealth(),
    knowledge_graph: await checkKgHealth(),
    embeddings: await checkEmbeddingHealth()
  };

  const status = Object.values(checks).every(Boolean) ? 'healthy' : 'degraded';

  res.status(status === 'healthy' ? 200 : 503).json({
    status,
    checks,
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || '1.0.0'
  });
});

// Search query endpoint with validation
app.get('/api/v1/query', validateQuery, validateSearchOptions, asyncHandler(async (req, res) => {
  const { q: query, top_k, use_hybrid, alpha } = req.query;

  logger.info('Processing search query', { query_length: query.length });

  // Generate query embedding
  const [queryEmbedding] = await embedBatch([query]);

  // Hybrid search
  const results = use_hybrid
    ? await hybridSearch(query, queryEmbedding, top_k, alpha)
    : await vectorSearch(queryEmbedding, top_k);

  logger.info('Search completed', { result_count: results.length });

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
}));

// Get entity with provenance
app.get('/api/v1/entities/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const hops = Math.min(parseInt(req.query.hops) || 2, 5); // Max 5 hops to prevent query explosion

  const entity = await getEntity(id, hops);

  if (!entity) {
    return res.status(404).json({ error: 'Entity not found' });
  }

  res.json(entity);
}));

// Document management
app.get('/api/v1/documents', asyncHandler(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 100);
  const offset = parseInt(req.query.offset) || 0;
  const client = (await import('../db/postgres.js')).pool;

  const result = await client.query(`
    SELECT id, title, path, doc_type, language, created_at, updated_at
    FROM documents
    ORDER BY created_at DESC
    LIMIT $1 OFFSET $2
  `, [limit, offset]);

  res.json({
    documents: result.rows,
    count: result.rowCount
  });
}));

// Ingest a new document
app.post('/api/v1/documents', asyncHandler(async (req, res) => {
  const { title, content, docType = 'default', path, metadata = {} } = req.body;

  // Input validation
  if (!title || typeof title !== 'string' || title.trim().length === 0) {
    return res.status(400).json({ error: 'title is required and must be non-empty' });
  }
  if (!content || typeof content !== 'string' || content.length === 0) {
    return res.status(400).json({ error: 'content is required' });
  }
  if (content.length > 10 * 1024 * 1024) { // 10MB limit
    return res.status(400).json({ error: 'content exceeds maximum size (10MB)' });
  }

  const normalizedTitle = title.trim().substring(0, 500); // Max 500 chars
  const docTypeNormalized = docType || 'default';

  logger.info('Ingesting document', { title: normalizedTitle });

  const client = (await import('../db/postgres.js')).pool;
  const documentId = uuidv4();

  // Create document record
  await client.query(
    'INSERT INTO documents (id, title, path, doc_type, metadata) VALUES ($1, $2, $3, $4, $5)',
    [documentId, normalizedTitle, path, docTypeNormalized, metadata]
  );

  // Chunk the content
  const chunks = chunkDocument(content, { docType: docTypeNormalized, chunkSize: CHUNK_SIZES.DEFAULT });
  const filteredChunks = chunks.filter(c => c.content && c.content.trim().length > 0);

  if (filteredChunks.length === 0) {
    return res.status(400).json({ error: 'Document contains no valid content after chunking' });
  }

  // Generate embeddings for all chunks
  const embeddings = await embedBatch(filteredChunks.map(c => c.content));

  // Insert chunks with embeddings
  const { ingestChunks } = await import('../db/postgres.js');
  await ingestChunks(documentId, filteredChunks.map((chunk, idx) => ({
    content: chunk.content,
    embedding: embeddings[idx]
  })), { source: 'api', docType: docTypeNormalized });

  logger.info('Document ingested successfully', { document_id: documentId, chunks: filteredChunks.length });

  res.status(201).json({
    document_id: documentId,
    title: normalizedTitle,
    chunks_created: filteredChunks.length
  });
}));

/**
 * File upload - ingest document files
 */
const upload = multer({
  dest: process.env.UPLOAD_DIR || './uploads',
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024, // 10MB default
    files: 1
  },
  fileFilter: (req, file, cb) => {
    const allowed = ['.md', '.txt', '.rst', '.py', '.js', '.ts', '.go', '.rs', '.java', '.json', '.yaml', '.yml'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type'), false);
    }
  }
});

app.post('/api/v1/upload', upload.single('document'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded or unsupported file type' });
  }

  logger.info('File upload received', { filename: req.file.originalname, size: req.file.size });

  const filePath = req.file.path;
  const title = req.file.originalname;

  let rawContent;
  try {
    rawContent = fs.readFileSync(filePath, 'utf-8');
  } catch (readError) {
    logger.error('Failed to read uploaded file', { error: readError.message });
    return res.status(500).json({ error: 'Failed to read uploaded file' });
  }

  // Remove null bytes and other invalid characters
  rawContent = rawContent.replace(/\0/g, ' ').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  if (rawContent.trim().length === 0) {
    return res.status(400).json({ error: 'File is empty or contains only invalid characters' });
  }

  const documentId = uuidv4();
  const docType = 'markdown'; // Simplified for now

  // Chunk the content
  let chunks = chunkDocument(rawContent, { docType, chunkSize: CHUNK_SIZES.DEFAULT });

  // Filter out empty chunks
  chunks = chunks.filter(c => c.content && c.content.trim().length > 0);

  if (chunks.length === 0) {
    return res.status(400).json({ error: 'File contains no valid content after chunking' });
  }

  logger.info('Chunking complete', { chunk_count: chunks.length });

  // Generate embeddings
  const embeddings = await embedBatch(chunks.map(c => c.content));

  const client = (await import('../db/postgres.js')).pool;

  // Create document record
  await client.query(
    'INSERT INTO documents (id, title, path, doc_type, metadata) VALUES ($1, $2, $3, $4, $5)',
    [documentId, title, filePath, docType, { mimetype: req.file.mimetype, size: req.file.size }]
  );

  // Insert chunks with embeddings
  const { ingestChunks } = await import('../db/postgres.js');
  await ingestChunks(documentId, chunks.map((chunk, idx) => ({
    content: chunk.content,
    embedding: embeddings[idx]
  })), { source: 'upload', docType, filename: req.file.originalname });

  // Extract entities for Neo4j if available
  try {
    const { mergeExtraction } = await import('../kg/neo4j.js');
    const { sha256 } = await import('../rag/embedding.js');
    const fileHash = sha256(rawContent);

    // Simple entity extraction
    const entityPattern = /[\w]{2,}(Service|Component|Module|Library|API|Database|Table)/gi;
    const entities = [];
    const seen = new Set();
    let match;
    while ((match = entityPattern.exec(rawContent)) !== null && !seen.has(match[0])) {
      seen.add(match[0]);
      entities.push({ name: match[0], type: 'component', confidence: 0.7 });
    }

    await mergeExtraction({ entities, relationships: [] }, {
      sha256: fileHash,
      title,
      url: `file:///${filePath}`,
      date: new Date().toISOString(),
      raw_path: filePath
    });
    logger.info('Neo4j entity extraction completed', { entity_count: entities.length });
  } catch (kgError) {
    logger.warn('Neo4j integration skipped', { error: kgError.message });
  }

  // Clean up temp file
  try {
    fs.unlinkSync(filePath);
  } catch (unlinkError) {
    logger.warn('Failed to clean up temp file', { path: filePath, error: unlinkError.message });
  }

  res.status(201).json({
    document_id: documentId,
    title,
    chunks_created: chunks.length
  });
}));

app.get('/api/v1/documents/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const doc = await getDocument(id);

  if (!doc) {
    return res.status(404).json({ error: 'Document not found' });
  }

  res.json(doc);
}));

app.get('/api/v1/documents/:id/chunks', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const chunks = await getChunksForDocument(id);
  res.json(chunks);
}));

// Delete a document (and its chunks)
app.delete('/api/v1/documents/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { deleteDocument } = await import('../db/postgres.js');

  await deleteDocument(id);
  logger.info('Document deleted', { document_id: id });
  res.json({ message: 'Document deleted', document_id: id });
}));

// Analytics endpoints - protected with basic rate limiting
app.get('/api/v1/analytics/queries', asyncHandler(async (req, res) => {
  res.json({ message: 'Query analytics endpoint - implement analytics tracking' });
}));

app.get('/api/v1/analytics/ingestion', asyncHandler(async (req, res) => {
  const { getDocumentCount, getChunkCount } = await import('../db/postgres.js');

  res.json({
    documents: await getDocumentCount(),
    chunks: await getChunkCount(),
    ingestion_rate: 'N/A'
  });
}));

// Metrics endpoint for monitoring
app.get('/metrics', asyncHandler(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.json({
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    docs_count: await (await import('../db/postgres.js')).getDocumentCount(),
    chunks_count: await (await import('../db/postgres.js')).getChunkCount()
  });
}));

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

async function checkEmbeddingHealth() {
  try {
    // Test embedding generation with a simple query
    const { embedBatch } = await import('../rag/embedding.js');
    await embedBatch(['health check']);
    return true;
  } catch {
    return false;
  }
}

// Graceful shutdown handler
function handleGracefulShutdown(server) {
  return (signal) => {
    logger.info('Received shutdown signal, closing server');

    server.close(async (err) => {
      if (err) {
        logger.error('Error during server close', { error: err.message });
        process.exit(1);
      }

      // Close database connections
      try {
        const { pool } = await import('../db/postgres.js');
        await pool.end();
        logger.info('Database connection pool closed');
      } catch (dbError) {
        logger.error('Error closing database', { error: dbError.message });
      }

      try {
        const { close } = await import('../kg/neo4j.js');
        await close();
        logger.info('Neo4j connection closed');
      } catch (kgError) {
        logger.warn('Error closing Neo4j', { error: kgError.message });
      }

      logger.info('Server closed gracefully');
      process.exit(0);
    });

    // Force shutdown after 30 seconds
    setTimeout(() => {
      logger.error('Force shutdown after timeout');
      process.exit(1);
    }, 30000);
  };
}

// Initialize and start server
async function start() {
  // Initialize schemas
  await initDbSchema();
  logger.info('PostgreSQL schema initialized ✓');

  // Try Neo4j but continue if unavailable
  try {
    await initKgSchema();
    logger.info('Neo4j schema initialized ✓');
  } catch (neo4jError) {
    logger.warn('Neo4j not available - knowledge graph features disabled. Start Neo4j to enable.', {
      error: neo4jError.message
    });
  }

  const server = app.listen(PORT, () => {
    logger.info('Engineering Intelligence Hub API running', { port: PORT, health: `/api/v1/health` });
  });

  // Graceful shutdown handlers
  const signals = ['SIGTERM', 'SIGINT', 'SIGQUIT'];
  signals.forEach(signal => {
    process.on(signal, handleGracefulShutdown(server));
  });

  // Handle uncaught exceptions and rejections
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error: error.message });
    process.exit(1);
  });

  process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled rejection', { error: reason?.message || 'Unknown' });
  });

  // Error handling middleware (must be after all routes)
  app.use(errorHandler);
}

start();