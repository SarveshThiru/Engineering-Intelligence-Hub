# Engineering Intelligence Hub Documentation

## Overview

The Engineering Intelligence Hub (ERAG) is a developer-focused RAG system that ingests technical documentation, architecture diagrams, code repositories, and incident reports to provide contextual answers, accelerate developer onboarding, and reduce troubleshooting time.

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Source Files   │────▶│  Ingestion      │────▶│  Knowledge      │
│  (docs, code,   │     │  Worker         │     │  Graph (Neo4j)  │
│  incidents)     │     │                 │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                │                         ▲
                                ▼                         │
                       ┌─────────────────┐              │
                       │  Vector Store   │              │
                       │  (PostgreSQL    │──────────────┘
                       │   with pgvector)│
                       └─────────────────┘
                                │
                                ▼
                       ┌─────────────────┐
                       │  API Server     │
                       │  (Express.js)   │
                       └─────────────────┘
```

## Components

### 1. RAG Pipeline (`src/rag/`)
- **Chunking**: Semantic + structural chunking (800 tokens default)
- **Embedding**: OpenAI text-embedding-3-small with caching
- **Search**: Hybrid BM25 + vector similarity with HNSW index

### 2. Knowledge Graph (`src/kg/`)
- **Schema**: Entity types (service, component, database, etc.)
- **Relationships**: Typed edges with provenance
- **Contradictions**: Automatic detection and flagging

### 3. Vector Store (`src/db/`)
- PostgreSQL with pgvector extension
- HNSW index for fast similarity search
- Metadata filtering for scoping

### 4. Ingestion Worker (`src/worker/`)
- File system monitoring
- Batch embedding generation
- Async processing

### 5. AI Agents (`src/agents/`)
- **RAG Pipeline Engineer**: Optimizes retrieval quality
- **Knowledge Graph Engineer**: Manages entity relationships
- **Incident Response Commander**: Processes incident reports
- **Codebase Onboarding Engineer**: Accelerates developer onboarding

## Quick Start

```bash
# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your API keys

# Run migrations
npm run migrate

# Start the API server
npm start

# Ingest documents
npm run ingest ./docs
```

## API Usage

### Search Queries
```bash
curl "http://localhost:3000/api/v1/query?q=how%20does%20authentication%20work%3F&top_k=10"
```

### Get Entity Details
```bash
curl "http://localhost:3000/api/v1/entities/PaymentService"
```

### Health Check
```bash
curl "http://localhost:3000/api/v1/health"
```

## Agent Integration

Activate agents in your AI coding tool:

```bash
# OpenCode
opencode --agent rag-pipeline-engineer

# Claude Code  
claude 'activate RAG Pipeline Engineer mode'

# Cursor
# Agents available in the sidebar
```

## Success Metrics

| Metric | Target |
|--------|--------|
| Context Precision | > 0.80 |
| Context Recall | > 0.75 |
| Faithfulness | > 0.85 |
| Retrieval Latency | < 200ms |
| Ingestion Throughput | > 500 docs/hr |

## Extending

### Adding New Document Sources
1. Create source handler in `src/worker/ingestion.js`
2. Update chunking rules in `src/rag/chunker.js`
3. Register entities in `src/config/schema.json`

### Tuning Retrieval
1. Adjust `HYBRID_ALPHA` for semantic vs keyword weight
2. Modify `ef_construction` for HNSW index building time
3. Fine-tune chunking strategy per document type