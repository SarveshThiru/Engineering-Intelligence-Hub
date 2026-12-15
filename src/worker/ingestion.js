/**
 * Document Ingestion Worker
 * Processes documents, extracts chunks, generates embeddings,
 * and populates both vector store and knowledge graph
 */

import fs from 'fs';
import path from 'path';
import chokidar from 'chokidar';
import { v4 as uuidv4 } from 'uuid';
import { sha256 } from '../rag/embedding.js';
import { embedBatch } from '../rag/embedding.js';
import { chunkDocument } from '../rag/chunker.js';
import { ingestChunks, getDocument } from '../db/postgres.js';
import { mergeExtraction, detectContradictions } from '../kg/neo4j.js';

// Source directories to watch
const SOURCE_DIRS = [
  './docs',
  './examples',
  process.env.SOURCE_DIRS || './docs'
].filter(Boolean);

// Document extensions to process
const WATCH_EXTENSIONS = [
  '.md', '.txt', '.rst',           // Documentation
  '.json', '.yaml', '.yml',        // Config
  '.py', '.js', '.ts', '.java', '.go', '.rs', // Code
  '.pdf', '.png', '.jpg', '.svg'   // Docs/diagrams
];

// In-memory job queue
const jobQueue = [];
const running = false;

/**
 * Main ingestion pipeline
 */
export async function ingestDocument(filePath) {
  console.log(`Ingesting: ${filePath}`);
  
  try {
    // 1. Read document
    const rawContent = fs.readFileSync(filePath, 'utf-8');
    const fileHash = sha256(rawContent);
    
    // Check if already ingested
    const existing = await checkExistingDocument(fileHash);
    if (existing) {
      console.log(`Already ingested: ${filePath}`);
      return;
    }
    
    // Determine document type
    const docType = detectDocType(filePath, rawContent);
    
    // 2. Extract text content
    const text = await extractText(filePath, docType);
    
    // 3. Chunk document
    const chunks = chunkDocument(text, { docType, chunkSize: getOptimalSize(docType) });
    
    // 4. Generate embeddings
    const embeddings = await embedBatch(chunks.map(c => c.content));
    
    if (embeddings.length !== chunks.length) {
      throw new Error('Embedding count mismatch');
    }
    
    // 5. Create document record
    const documentId = uuidv4();
    const docRecord = {
      id: documentId,
      title: path.basename(filePath, path.extname(filePath)),
      path: filePath,
      doc_type: docType,
      metadata: { language: detectLanguage(filePath) }
    };
    
    // 6. Insert into vector store with embeddings
    const chunksWithEmbeddings = chunks.map((chunk, idx) => ({
      ...chunk,
      embedding: embeddings[idx]
    }));
    
    await ingestChunks(documentId, chunksWithEmbeddings, {
      source: filePath,
      doc_type: docType
    });
    
    // 7. Extract entities for knowledge graph
    const extraction = await extractEntitiesAndRelationships(text, docType);
    
    // 8. Merge into knowledge graph
    await mergeExtraction(extraction, {
      sha256: fileHash,
      title: docRecord.title,
      url: `file://${filePath}`,
      date: new Date().toISOString(),
      raw_path: filePath
    });
    
    console.log(`Ingested: ${filePath} (${chunks.length} chunks, ${extraction.entities?.length || 0} entities)`);
    
  } catch (error) {
    console.error(`Error ingesting ${filePath}:`, error);
  }
}

/**
 * Check if document already exists
 */
async function checkExistingDocument(hash) {
  try {
    const { pool } = await import('../db/postgres.js');
    const result = await pool.query(
      'SELECT id FROM documents WHERE sha256 = $1',
      [hash]
    );
    return result.rows[0];
  } catch {
    return null;
  }
}

/**
 * Detect document type from file extension and content
 */
function detectDocType(filePath, content) {
  const ext = path.extname(filePath).toLowerCase();
  
  // Code extensions
  if (['.py', '.js', '.ts', '.go', '.rs', '.java', '.cpp', '.h'].includes(ext)) {
    return 'code';
  }
  
  // Incident reports
  if (content.toLowerCase().includes('incident') || content.toLowerCase().includes('post-mortem')) {
    return 'incident';
  }
  
  // Architecture docs
  if (content.toLowerCase().includes('architecture') || content.toLowerCase().includes('component diagram')) {
    return 'architecture';
  }
  
  // PDF/image files - treat as structured
  if (['.pdf', '.png', '.jpg', '.svg'].includes(ext)) {
    return 'diagram';
  }
  
  // Default to markdown/text
  return 'markdown';
}

/**
 * Extract text content from file
 */
async function extractText(filePath, docType) {
  const ext = path.extname(filePath).toLowerCase();
  
  // Code files - read as-is
  if (docType === 'code') {
    return fs.readFileSync(filePath, 'utf-8');
  }
  
  // Markdown/text files
  if (['.md', '.txt', '.rst'].includes(ext)) {
    return fs.readFileSync(filePath, 'utf-8');
  }
  
  // For images/PDFs, would need OCR/extraction lib
  if (['.pdf', '.png', '.jpg', '.svg'].includes(ext)) {
    return '[Extracted from diagram]'; // Placeholder
  }
  
  return fs.readFileSync(filePath, 'utf-8');
}

/**
 * Get optimal chunk size for document type
 * Based on eval studies
 */
function getOptimalSize(docType) {
  const sizes = {
    code: 100,
    incident: 500,
    architecture: 1200,
    diagram: 800,
    default: 800
  };
  return sizes[docType] || 800;
}

/**
 * Detect programming language from file
 */
function detectLanguage(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const langMap = {
    '.py': 'python',
    '.js': 'javascript',
    '.ts': 'typescript',
    '.go': 'go',
    '.rs': 'rust',
    '.java': 'java',
    '.c': 'c',
    '.cpp': 'cpp',
    '.java': 'java'
  };
  return langMap[ext] || 'unknown';
}

/**
 * Extract entities and relationships from text
 * Uses LLM for structured extraction
 */
async function extractEntitiesAndRelationships(text, docType) {
  // This would call an LLM for extraction
  // Based on Knowledge Graph Engineer approach
  
  // Simplified extraction for demo
  const entities = [];
  const relationships = [];
  
  // Extract potential entities (camelCase/PascalCase identifiers)
  const entityPattern = /[\w]{2,}(Service|Component|Module|Library|API|Database|Table)/gi;
  let match;
  const seenEntities = new Set();
  
  while ((match = entityPattern.exec(text)) !== null) {
    const name = match[0];
    if (!seenEntities.has(name)) {
      seenEntities.add(name);
      entities.push({
        name,
        type: detectEntityType(name, docType),
        confidence: 0.7
      });
    }
  }
  
  // Extract relationships (depends on, calls, owns patterns)
  const relPatterns = [
    { pattern: /(\w+)\s+depends\s+on\s+(\w+)/i, type: 'depends_on' },
    { pattern: /(\w+)\s+calls\s+(\w+)/i, type: 'calls' },
    { pattern: /(\w+)\s+owns\s+(\w+)/i, type: 'owns' }
  ];
  
  for (const { pattern, type } of relPatterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      relationships.push({
        subject: match[1],
        object: match[2],
        type,
        confidence: 0.8,
        claim: match[0]
      });
    }
  }
  
  return { entities, relationships };
}

/**
 * Detect entity type from name
 */
function detectEntityType(name, docType) {
  if (name.endsWith('Service') || name.endsWith('API')) return 'service';
  if (name.endsWith('Component') || name.endsWith('Module') || name.endsWith('Library')) return 'component';
  if (name.endsWith('Database') || name.endsWith('Table')) return 'database';
  if (name.endsWith('Client') || name.endsWith('SDK')) return 'component';
  return 'component';
}

/**
 * Watch directories for changes
 */
export function watchSources() {
  console.log(`Watching source directories: ${SOURCE_DIRS.join(', ')}`);
  
  for (const dir of SOURCE_DIRS) {
    if (!fs.existsSync(dir)) {
      console.log(`Creating directory: ${dir}`);
      fs.mkdirSync(dir, { recursive: true });
    }
    
    const watcher = chokidar.watch(dir, {
      ignored: /(?:\.git|\.cache|node_modules)/,
      persistent: true,
      ignoreInitial: true
    });
    
    watcher
      .on('add', filePath => {
        if (WATCH_EXTENSIONS.some(ext => filePath.endsWith(ext))) {
          console.log(`File added: ${filePath}`);
          ingestDocument(filePath);
        }
      })
      .on('change', filePath => {
        if (WATCH_EXTENSIONS.some(ext => filePath.endsWith(ext))) {
          console.log(`File changed: ${filePath}`);
          ingestDocument(filePath);
        }
      });
  }
}

/**
 * CLI interface for manual ingestion
 */
if (import.meta.url === `file://${process.argv[1]}`) {
  const command = process.argv[2];
  
  if (command === 'ingest') {
    const filePath = process.argv[3];
    if (!filePath) {
      console.error('Usage: node ingestion.js ingest <file-path>');
      process.exit(1);
    }
    await ingestDocument(filePath);
  } else if (command === 'watch') {
    watchSources();
  } else if (command === 'detect') {
    const contradictions = await detectContradictions();
    console.log('Contradictions detected:', contradictions);
  } else {
    console.log(`Usage: node ingestion.js [ingest <path>|watch|detect]`);
  }
  
  process.exit(0);
}