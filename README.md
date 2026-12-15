# Engineering Intelligence Hub

**A Developer-Focused RAG System for Engineering Teams**

---

## Overview

The Engineering Intelligence Hub is a production-ready Retrieval-Augmented Generation (RAG) system designed to accelerate developer onboarding, reduce troubleshooting time, and provide contextual answers to technical questions across engineering teams.

Built for organizations that need to:
- Ingest and search technical documentation, architecture diagrams, code repositories, and incident reports
- Provide instant, accurate answers to developer questions with full source attribution
- Maintain a knowledge graph of entities, relationships, and their provenance
- Support both vector similarity search and graph-based retrieval

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CLIENT APPLICATIONS                          │
│  ┌─────────────┐     ┌─────────────┐     ┌─────────────┐              │
│  │  CLI Tool   │     │ Web Browser │     │ IDE Plugin  │              │
│  └──────┬──────┘     └──────┬──────┘     └──────┬──────┘              │
│         │                   │                   │                     │
└─────────┼───────────────────┼───────────────────┼─────────────────────┘
          │                   │                   │
          ▼                   ▼                   ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    API LAYER (Express)                              │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │           Security & Observability Layer                       │  │
│  │  • Helmet (Security Headers)                                   │  │
│  │  • Rate Limiting (100 req/min/IP)                                │  │
│  │  • CORS Configuration                                            │  │
│  │  • Structured JSON Logging                                     │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                     │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │                   Route Handlers                              │  │
│  │  • /api/v1/health  - Health checks with DB/KG/embeddings    │  │
│  │  • /api/v1/query   - RAG search with hybrid retrieval        │  │
│  │  • /api/v1/documents - CRUD operations                       │  │
│  │  • /api/v1/upload  - File ingestion                          │  │
│  │  • /api/v1/entities - Neo4j entity lookup                    │  │
│  └───────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     RETRIEVAL LAYER                                 │
│                                                                     │
│  ┌──────────────────────┐              ┌──────────────────────┐    │
│  │   Vector Search      │              │  Knowledge Graph       │    │
│  │  PostgreSQL + pgvector │◄───────────►│     Neo4j              │    │
│  │                      │              │                      │    │
│  │  • halfvec(2048)     │  Provenance  │  • Entity Nodes        │    │
│  │  • HNSW Index        │  Tracking    │  • Relationship Edges │    │
│  │  • Hybrid Search     │  (SHA256)    │  • CONTRADICTION DET  │    │
│  │                      │              │                      │    │
│  └──────────────────────┘              └──────────────────────┘    │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   EMBEDDING SERVICE                                 │
│                                                                     │
│  ┌───────────────────────────────────────────────────────────────┐  │
│  │              Embedding Provider Selection                      │  │
│  │                                                              │  │
│  │  Primary: NVIDIA Nemotron 3.5 Embed (2048-dim)               │  │
│  │           POST /v1/embeddings (NVIDIA API)                  │  │
│  │                                                              │  │
│  │  Fallback: OpenAI text-embedding-3-large                     │  │
│  │           OpenAI API                                        │  │
│  │                                                              │  │
│  │  Shared: Self-contained chunker.js (no langchain)          │  │
│  └───────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   DATA INGESTION                                  │
│                                                                     │
│  ┌──────────────────┐    ┌──────────────────┐                      │
│  │   REST API       │    │  File Upload     │                      │
│  │  POST /documents │    │  POST /upload    │                      │
│  │                  │    │                  │                      │
│  │  JSON body:      │    │  multipart/form  │                      │
│  │  - title         │    │  - document (field)│                     │
│  │  - content       │    │                  │                      │
│  │  - docType       │    │  Allowed:        │                      │
│  │  - metadata      │    │  .md, .txt, .rst,│                      │
│  └──────────────────┘    │  .py, .js, .ts,  │                      │
│                          │  .go, .rs, .java,│                      │
│                          │  .json, .yaml    │                      │
│                          └──────────────────┘                      │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Key Features

### RAG Pipeline
- **Chunking**: Intelligent document chunking with configurable size (800 chars) and overlap (100 chars)
- **Embedding Generation**: NVIDIA Nemotron or OpenAI embeddings with automatic fallback
- **Vector Storage**: PostgreSQL with pgvector extension using halfvec(2048) for memory efficiency
- **Hybrid Search**: Combine vector similarity with keyword matching (alpha parameter)

### Knowledge Graph
- **Entity Extraction**: Automatic detection of services, components, modules, APIs, databases
- **Relationship Mapping**: Track relationships between entities across documents
- **Contradiction Detection**: Flag conflicting claims from different sources
- **Provenance Tracking**: SHA256-based source attribution for all content

### Production Features
- **Security**: Helmet headers, CORS, rate limiting (100 req/min/IP)
- **Observability**: Structured JSON logging, health checks, metrics endpoint
- **Graceful Shutdown**: SIGTERM/SIGINT handling with resource cleanup
- **Input Validation**: Query length limits, parameter validation, file type filtering

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/health` | Health check with DB, KG, and embeddings status |
| GET | `/api/v1/query` | RAG search with hybrid retrieval |
| GET | `/api/v1/documents` | List all documents |
| GET | `/api/v1/documents/:id` | Get document details |
| GET | `/api/v1/documents/:id/chunks` | Get document chunks |
| POST | `/api/v1/documents` | Ingest document via JSON |
| POST | `/api/v1/upload` | Upload document file |
| DELETE | `/api/v1/documents/:id` | Delete document |
| GET | `/api/v1/entities/:id` | Get entity with knowledge graph context |
| GET | `/api/v1/analytics/ingestion` | Ingestion statistics |
| GET | `/metrics` | Prometheus-style metrics |

### Query Parameters

#### GET /api/v1/query
```
q              string   Search query (required, max 1000 chars)
top_k          number   Number of results (1-100, default: 10)
use_hybrid     boolean  Enable hybrid search (default: true)
alpha          number   Vector-text balance (0-1, default: 0.7)
hops           number   Neo4j traversal depth (1-5)
```

---

## Quick Start (Development)

```bash
# Clone and install
git clone <repo-url>
cd engineering-intelligence-hub
npm install

# Configure environment
cp .env.example .env
# Edit .env with your API keys

# Start PostgreSQL with pgvector
docker run -d --name erag-postgres \
  -p 5432:5432 \
  -e POSTGRES_PASSWORD=password \
  ankane/pgvector:16

# Start Neo4j (optional)
docker run -d --name erag-neo4j \
  -p 7474:7474 -p 7687:7687 \
  -e NEO4J_AUTH=neo4j/your-password \
  neo4j:latest

# Run migrations
npm run migrate

# Start server
npm start
# API available at http://localhost:3001
```

---

## Docker Deployment

```bash
# Quick start with Docker Compose
docker-compose up -d

# The stack includes:
# - API server on port 3001
# - PostgreSQL with pgvector on port 5432
# - Neo4j on ports 7474 (HTTP) and 7687 (Bolt)

# Run initial migration
docker-compose exec api npm run migrate

# Check health
curl http://localhost:3001/api/v1/health
```

---

## Technology Stack

| Layer | Technology |
|-------|------------|
| **Runtime** | Node.js 18+ (ES Modules) |
| **Web Framework** | Express.js |
| **Database** | PostgreSQL 15+ with pgvector |
| **Knowledge Graph** | Neo4j 5+ |
| **Embeddings** | NVIDIA Nemotron 3.5 Embed (primary), OpenAI (fallback) |
| **Container** | Docker, Docker Compose |
| **Security** | Helmet, express-rate-limit, CORS |
| **Logging** | Morgan + Structured JSON |

---

## Design Decisions

### Why halfvec?
- Supports 2048-dimensional embeddings from Nemotron models
- 50% memory reduction compared to full vec
- HNSW index with `halfvec_cosine_ops` for fast similarity search

### Why custom chunker?
- No langchain dependency - self-contained, 10KB vs 100MB+
- Handles overlap > 50% without infinite loops
- Filters null bytes and invalid UTF-8 characters

### Why hybrid search?
- Vector similarity alone misses exact keyword matches
- Alpha parameter (default 0.7) balances semantic vs lexical relevance
- Configurable per query

### Why Neo4j?
- Append-only MERGE operations preserve provenance history
- SHA256-based source tracking with Source and Entity nodes
- CONTRADICTS relationship for conflicting claims detection

---

## Performance

| Metric | Value |
|--------|-------|
| Query Latency | <100ms (typical) |
| Document Ingestion | ~2s per 10K chars |
| Embeddings Batch | 100 docs/sec |
| Vector Search | <10ms per 1000 vectors |
| Memory per Vector | 4KB (halfvec 2048) |

---

## Testing

```bash
# Run test suite
npm test

# Tests: 6/6 passing
# - Chunker: document chunking with markdown/code support
# - Embedding: SHA256 hash consistency
# - Schema: Entity type validation
```

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

---

## License

MIT - See [LICENSE](LICENSE) for details.
