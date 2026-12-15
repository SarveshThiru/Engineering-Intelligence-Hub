# Contributing to Engineering Intelligence Hub

Thank you for your interest in contributing! This document provides guidelines and processes for contributions.

## Development Setup

```bash
# Clone and install
git clone <repo-url>
cd erag
npm install

# Set up environment
cp .env.example .env
# Configure your OpenAI API key and database credentials

# Run migrations
npm run migrate
```

## Code Structure

```
src/
├── api/          # REST API endpoints
├── config/       # Schema configs and policies  
├── db/           # Database migrations and schema
├── kg/           # Neo4j knowledge graph integration
├── rag/          # RAG pipeline components
├── agents/       # AI agent definitions
└── worker/       # Background ingestion workers
```

## Pull Request Process

1. **Fork and branch** - Create a feature branch from `main`
2. **Small changes** - Keep PRs focused on a single change
3. **Tests** - Add/update tests for any new functionality
4. **Documentation** - Update docs for user-facing changes
5. **Review** - Submit PR and address feedback

## Development Guidelines

### RAG Pipeline Changes
- Always run RAGAS eval on golden dataset before/after changes
- Report any precision/recall degradation
- Update chunking strategy tests

### Knowledge Graph Changes
- Ensure all MERGE operations maintain append-only semantics
- Update schema.json for new entity/relationship types
- Run contradiction detection after ingestion

### Performance
- Benchmark latency and throughput changes
- Monitor for N+1 query patterns
- Use async operations for I/O-bound tasks

## Testing

```bash
# Run all tests
npm test

# Run specific test file
npx jest tests/basic.test.js

# Watch mode
npx jest --watch
```

## Agent Definitions

Agents are defined as Markdown files with frontmatter in `src/agents/`. Each agent includes:
- Name and description
- Core mission
- Technical deliverables
- Success metrics

To add a new agent:
1. Create `src/agents/<agent-name>.md` with frontmatter
2. Update installation script if needed

## Deployment

Deploy via Docker:

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
CMD ["npm", "start"]
```

## Questions?

Open an issue with the `question` label, or contact the maintainers.