# Engineering Intelligence Hub - Architecture Overview

## System Components

The Engineering Intelligence Hub consists of five main components:

### 1. RAG Pipeline (`src/rag/`)
- **Chunking Module**: Implements semantic + structural chunking
- **Embedding Service**: Batch embedding with OpenAI text-embedding-3-small
- **Hybrid Search**: Combines dense vector similarity with BM25 full-text search

### 2. Knowledge Graph (`src/kg/`)
- **Neo4j Integration**: Entity-relationship graph with provenance tracking
- **Contradiction Detection**: Identifies conflicting claims in source documents
- **Subgraph Retrieval**: Returns only relevant context for queries

### 3. Vector Store (`src/db/`)
- **pgvector Extension**: HNSW index for cosine similarity search
- **Metadata Filtering**: Scopes retrieval to specific document types or sources
- **Full-Text Search**: BM25 index for keyword-based retrieval

### 4. Ingestion Worker (`src/worker/`)
- **File Watching**: Detects new/changed documents in source directories
- **Async Processing**: Non-blocking document ingestion pipeline
- **LLM Extraction**: Entity and relationship extraction for knowledge graph

### 5. API Server (`src/api/`)
- **REST Endpoints**: Query, entity lookup, document management
- **Health Checks**: Database and knowledge graph status
- **Analytics**: Query patterns and ingestion metrics

## Data Flow

1. **Ingestion**
   ```
   Document File → Read → Text Extract → Chunk → Embed → Vector Store
   ```

2. **Knowledge Graph Population**
   ```
   Document → LLM Extract → Entities/Relationships → Neo4j MERGE
   ```

3. **Query Processing**
   ```
   Query → Embed → Hybrid Search → Re-rank → Context Assembly → LLM Generation
   ```

## Dependencies

- **OpenAI API**: For embedding generation and LLM responses
- **PostgreSQL with pgvector**: For vector similarity search
- **Neo4j**: For knowledge graph storage and traversal
- **Express.js**: For HTTP API server

## Configuration

See `.env.example` for all configurable options:

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENAI_API_KEY` | - | OpenAI API key (required) |
| `DATABASE_URL` | postgresql://... | PostgreSQL connection |
| `NEO4J_URI` | bolt://localhost:7687 | Neo4j connection |
| `PORT` | 3000 | API server port |
| `CHUNK_SIZE` | 800 | Tokens per chunk |
| `HYBRID_ALPHA` | 0.7 | Semantic vs keyword weight |