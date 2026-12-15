# Engineering Intelligence Hub - Production Ready

A developer-focused RAG system with PostgreSQL/pgvector, optional Neo4j knowledge graph, NVIDIA Nemotron embeddings, and Express API.

## 🚀 Quick Start (Development)

```bash
# Install dependencies
npm install

# Set up environment
cp .env.example .env
# Edit .env with your API keys and configuration

# Run migrations
npm run migrate

# Start development server
npm start
# API available at http://localhost:3001
```

## 📦 Production Deployment

### Prerequisites
- Docker and Docker Compose
- NVIDIA API key for embeddings
- Neo4j password configured

### Environment Variables

Copy `.env.example` to `.env` and set:

```bash
# Required
NVIDIA_API_KEY=nvapi-your-key-here
NEO4J_PASSWORD=your-secure-password
POSTGRES_PASSWORD=your-secure-password

# Optional
CORS_ORIGINS=https://your-domain.com
PORT=3001
```

### Deploy with Docker Compose

```bash
# Build and start all services
docker-compose up -d

# Check health
docker-compose logs -f api

# Run migrations (first time only)
docker-compose exec api npm run migrate
```

### Single Container (Without Docker Compose)

```bash
# Build
docker build -t erag-api .

# Run (ensure PostgreSQL and Neo4j are accessible)
docker run -d \
  -p 3001:3001 \
  -e NVIDIA_API_KEY=$NVIDIA_API_KEY \
  -e DATABASE_URL=postgresql://postgres:password@localhost:5432/postgres \
  -e NEO4J_PASSWORD=Sarvesh23 \
  erag-api
```

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Engineering Intelligence Hub              │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │   Client    │──│   API       │──│   PostgreSQL        │  │
│  │  (Browser)  │  │  (Express)  │  │   (pgvector)        │  │
│  └─────────────┘  └─────────────┘  ├─────────────────────┤  │
│                                     │  Documents Table    │  │
│                                     │  Chunks Table       │  │
│                                     │  Embeddings (halfvec)│  │
│                                     └─────────────────────┘  │
│                         │                                     │
│                         ▼                                     │
│                   ┌─────────────┐                             │
│                   │   Neo4j     │                             │
│                   │ (Knowledge  │                             │
│                   │  Graph)     │                             │
│                   │  - Entities │                             │
│                   │  - Sources │                             │
│                   │  - Relats  │                             │
│                   └─────────────┘                             │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## 📚 API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/health` | GET | Health check with DB and KG status |
| `/api/v1/query` | GET | RAG search with hybrid vector + text |
| `/api/v1/documents` | GET | List all documents |
| `/api/v1/documents/:id` | GET | Get document details |
| `/api/v1/documents/:id` | DELETE | Delete document |
| `/api/v1/documents` | POST | Ingest document via JSON |
| `/api/v1/upload` | POST | Upload document file |
| `/api/v1/entities/:id` | GET | Get entity with knowledge graph context |
| `/api/v1/analytics/ingestion` | GET | Ingestion statistics |
| `/metrics` | GET | Prometheus-style metrics |

## 🔧 Production Configuration

### Security

The API includes production-ready security by default:
- **Helmet**: Security headers (CSP, HSTS, X-Frame-Options, etc.)
- **Rate limiting**: 100 requests/minute per IP (configurable)
- **CORS**: Configurable origin whitelist
- **Body parsing limits**: 1MB for JSON, 10MB for file uploads

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | 3001 | API server port |
| `NODE_ENV` | production | Node environment |
| `CORS_ORIGINS` | * | Comma-separated allowed origins |
| `RATE_LIMIT_WINDOW_MS` | 60000 | Rate limit window (ms) |
| `RATE_LIMIT_MAX` | 100 | Max requests per window |
| `MAX_BODY_SIZE` | 1mb | Max JSON body size |
| `MAX_FILE_SIZE` | 10485760 | Max file upload size (bytes) |

### Logging

Structured JSON logging in production:

```json
{"timestamp":"2026-12-15T10:00:00Z","level":"info","message":"Search query processed","query_length":150,"result_count":5}
```

## 🧪 Testing

```bash
npm test
```

## 📊 Monitoring

### Health Check

```bash
curl http://localhost:3001/api/v1/health
```

Response:
```json
{
  "status": "healthy",
  "checks": {
    "database": true,
    "knowledge_graph": true,
    "embeddings": true
  },
  "timestamp": "2026-12-15T10:00:00Z",
  "version": "1.0.0"
}
```

### Metrics Endpoint

```bash
curl http://localhost:3001/metrics
```

## 🔄 Migration

```bash
# View current schema
npm run migrate

# The migration is idempotent and safe to run
```

## 🛠️ Development Scripts

```bash
npm start      # Start development server
npm run dev    # Start with nodemon (watch mode)
npm test       # Run tests
npm run lint   # ESLint
npm run build  # Build scripts
npm run migrate # Run database migrations
```

## 📖 Documentation

- [RAG Pipeline Overview](docs/rag-overview.md)
- [API Documentation](docs/ARCHITECTURE.md)

## 📄 License

MIT