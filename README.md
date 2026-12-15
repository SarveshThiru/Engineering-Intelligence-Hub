# Engineering Intelligence Hub

A developer-focused RAG system that ingests technical documentation, architecture diagrams, code repositories, and incident reports to provide contextual answers, accelerate developer onboarding, and reduce troubleshooting time across engineering teams.

## 🎯 Overview

Built on the [agency-agents](https://github.com/msitarzewski/agency-agents) framework, this system combines:

- **RAG Pipeline Engineering** - Production-grade retrieval with eval-driven iteration
- **Knowledge Graph Representation** - Structured entity-relationship networks for reduced hallucination
- **Agentic Search** - Dynamic context navigation instead of flat document dumping

## 🚀 Quick Start

```bash
# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Set your preferred embedding provider:
#   NVIDIA_API_KEY=your-nvidia-key   (recommended - faster, cheaper)
#   OPENAI_API_KEY=sk-your-key       (alternative)

# Run migrations
npm run migrate

# Start the API server
npm start
```

### NVIDIA vs OpenAI Embeddings

**NVIDIA AI Foundation** (recommended):
- Models: `NV-Embed-QA-01`, `NV-Embed-Claude-3`
- Faster inference, lower cost
- Set `NVIDIA_API_KEY` and `EMBEDDING_MODEL=NV-Embed-QA-01`

**OpenAI**:
- Models: `text-embedding-3-small`, `text-embedding-3-large`
- Set `OPENAI_API_KEY` and `EMBEDDING_MODEL`
- Higher quality for some domains

## 📁 Project Structure

```
erag/
├── src/
│   ├── api/           # REST API endpoints
│   ├── config/        # Schema configs and policies
│   ├── db/            # Database migrations and schema
│   ├── kg/            # Knowledge graph integration (Neo4j)
│   ├── rag/           # RAG pipeline components
│   ├── agents/        # AI agent definitions (from agency-agents)
│   └── worker/        # Background ingestion workers
├── embeddings/        # Cached embeddings and models
├── docs/              # Documentation and runbooks
├── tests/             # Test suites
└── examples/          # Usage examples
```

## 🏗️ Architecture

### Ingestion Pipeline

1. **Document Detection** - Monitors source directories, code repos, incident systems
2. **Preprocessing** - Extracts text from code, diagrams, PDFs, incident reports
3. **Chunking** - Semantic + structural chunking (800 tokens for prose, header-based for structured docs)
4. **Embedding** - Async batch embedding with OpenAI text-embedding-3-small
5. **Indexing** - pgvector HNSW index with metadata filtering
6. **Knowledge Graph** - Entity extraction and relationship mapping to Neo4j

### Query Pipeline

1. **Intent Classification** - Determines query type (entity lookup, comparison, topic search)
2. **Hybrid Search** - Dense vector + BM25 fusion (alpha=0.7 default)
3. **Re-ranking** - Optional cross-encoder for precision-critical queries
4. **Context Assembly** - Subgraph retrieval with provenance
5. **Answer Generation** - Prompt with citations, fallback to "graph has no information"

## 🔌 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/v1/query | Ask a question |
| POST | /api/v1/ingest | Manually trigger ingestion |
| GET | /api/v1/entities/:id | Get entity with provenance |
| GET | /api/v1/documents | List ingested documents |
| GET | /api/v1/status | System health |

## 🤖 AI Agents

This project uses agents from the agency-agents collection:

- **RAG Pipeline Engineer** - Optimized ingestion and retrieval
- **Knowledge Graph Engineer** - Entity extraction and relationship mapping
- **Incident Response Commander** - Post-mortem analysis and knowledge capture
- **Codebase Onboarding Engineer** - Accelerated developer onboarding

See `src/agents/` for agent definitions or install via:

```bash
# Install agents to OpenCode
./scripts/install.sh --tool opencode --division engineering
```

## 📊 Success Metrics

| Metric | Target |
|--------|--------|
| Context Precision | > 0.80 |
| Context Recall | > 0.75 |
| Faithfulness | > 0.85 |
| Retrieval Latency (p95) | < 200ms |
| Ingestion Throughput | > 500 docs/hr |

## 🔧 Configuration

### Environment Variables

```bash
# NVIDIA AI Foundation Embeddings (recommended)
NVIDIA_API_KEY=your-nvidia-key
EMBEDDING_MODEL=NV-Embed-QA-01

# OR OpenAI API
OPENAI_API_KEY=sk-...
EMBEDDING_MODEL=text-embedding-3-small

# Database
DATABASE_URL=postgresql://user:pass@localhost/erag
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=password

# API
PORT=3000

# RAG Pipeline
CHUNK_SIZE=800
CHUNK_OVERLAP=100
HYBRID_ALPHA=0.7
TOP_K=10
```

### Schema Configuration

See `src/config/schema.json` for entity types and metadata schema.

## 🎨 Customization

### Adding New Document Sources

1. Add source handler in `src/worker/ingestion.js`
2. Update chunking rules in `src/rag/chunker.js`
3. Register entities in `src/config/schema.json`

### Tuning Retrieval

1. Adjust `HYBRID_ALPHA` for semantic vs keyword weight
2. Modify `ef_construction` for HNSW index build time vs recall
3. Fine-tune chunking strategy per document type in `src/rag/chunker.js`

## 📈 Monitoring

- Query metrics: `/api/v1/analytics/queries`
- Ingestion metrics: `/api/v1/analytics/ingestion`
- Health check: `/api/v1/health`

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## 📄 License

MIT - See [LICENSE](LICENSE) for details.