# Engineering Intelligence Hub - Multi-stage Build
# Production-ready Docker image for RAG API

# Build stage
FROM node:18-alpine AS builder

WORKDIR /app

# Install dependencies (including dev dependencies for build)
COPY package*.json ./
RUN npm ci --only=build && npm cache clean --force

# Production stage
FROM node:18-alpine AS production

WORKDIR /app

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nextjs -u 1001

# Copy package files and install production dependencies only
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application
COPY --chown=nextjs:nodejs . .

# Create upload directory
RUN mkdir -p ./uploads && chown -R nextjs:nodejs ./uploads

# Switch to non-root user
USER nextjs

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('dotenv').config(); const fetch = require('node-fetch'); fetch('http://localhost:3001/api/v1/health').then(r=>r.json()).then(d=>process.exit(d.status==='healthy'?0:1)).catch(()=>process.exit(1))"

# Start server
ENV NODE_ENV=production
CMD ["node", "src/api/index.js"]