/**
 * Neo4j Knowledge Graph Integration
 * Entity extraction, relationship mapping, provenance tracking
 * 
 * Based on Knowledge Graph Engineer methodology:
 * - MERGE operations for append-only
 * - SHA256 provenance for source tracking
 * - Contradiction detection and flagging
 * - Subgraph retrieval for RAG context
 */

import neo4j from 'neo4j-driver';
import { sha256 } from '../rag/embedding.js';

const driver = neo4j.driver(
  process.env.NEO4J_URI || 'bolt://localhost:7687',
  neo4j.auth.basic(
    process.env.NEO4J_USER || 'neo4j',
    process.env.NEO4J_PASSWORD || 'password'
  )
);

/**
 * Initialize schema and constraints
 */
export async function initSchema() {
  const session = driver.session();
  
  try {
    // Create uniqueness constraints
    await session.run(`
      CREATE CONSTRAINT entity_unique IF NOT EXISTS
      FOR (e:Entity) REQUIRE e.entity_id IS UNIQUE;
      
      CREATE CONSTRAINT source_unique IF NOT EXISTS
      FOR (s:Source) REQUIRE s.sha256 IS UNIQUE;
      
      CREATE INDEX entity_type IF NOT EXISTS FOR (e:Entity) ON (e.type);
      CREATE INDEX entity_confidence IF NOT EXISTS FOR (e:Entity) ON (e.confidence);
      CREATE INDEX source_date IF NOT EXISTS FOR (s:Source) ON (s.date);
    `);
    
    console.log('Neo4j schema initialized');
  } finally {
    await session.close();
  }
}

/**
 * MERGE extraction with provenance (append-only)
 */
export async function mergeExtraction(extraction, source) {
  const session = driver.session();
  
  try {
    // Create source node
    await session.run(`
      MERGE (src:Source {sha256: $source.sha256})
      ON CREATE SET src.title = $source.title,
                    src.url = $source.url,
                    src.date = $source.date,
                    src.raw_path = $source.raw_path,
                    src.created = datetime()
      ON MATCH SET src.updated = datetime()
    `, { source });

    // MERGE entities
    await session.run(`
      UNWIND $entities AS ent
      MERGE (e:Entity {entity_id: ent.name})
      ON CREATE SET e.type = ent.type,
                    e.confidence = ent.confidence,
                    e.contested = false,
                    e.needs_review = false,
                    e.source_count = 1,
                    e.created = datetime(),
                    e.updated = datetime()
      ON MATCH SET e.confidence = CASE WHEN ent.confidence > e.confidence 
                                        THEN ent.confidence ELSE e.confidence END,
                    e.source_count = e.source_count + 1,
                    e.updated = datetime()
    `, { 
      entities: extraction.entities.map(e => ({
        name: e.name,
        type: e.type,
        confidence: e.confidence || 0.5
      }))
    });

    // MERGE relationships
    await session.run(`
      UNWIND $rels AS r
      MATCH (a:Entity {entity_id: r.subject})
      MATCH (b:Entity {entity_id: r.object})
      MERGE (a)-[rel:RELATES {type: r.type, source_sha: r.source_sha}]->(b)
      ON CREATE SET rel.confidence = r.confidence,
                    rel.claim = r.claim,
                    rel.created = datetime()
    `, { 
      rels: extraction.relationships.map(r => ({
        subject: r.subject,
        object: r.object,
        type: r.type,
        confidence: r.confidence || 0.5,
        claim: r.claim,
        source_sha: source.sha256
      }))
    });

    // Update needs_review for single-source entities
    await session.run(`
      MATCH (e:Entity)
      OPTIONAL MATCH (e)<-[:MENTIONS]-(other_src:Source)
      WITH e, count(DISTINCT other_src) AS source_count
      SET e.needs_review = CASE WHEN source_count < 2 THEN true ELSE false END
    `);

  } finally {
    await session.close();
  }
}

/**
 * Detect contradictions in relationships
 */
export async function detectContradictions() {
  const session = driver.session();
  
  try {
    const result = await session.run(`
      MATCH (a:Entity)-[r1:RELATES {type: $relType}]->(b:Entity)
      MATCH (a)-[r2:RELATES {type: $relType}]->(b)
      WHERE r1.source_sha <> r2.source_sha
        AND r1.claim <> r2.claim
      MERGE (a)-[c:CONTRADICTS]->(b)
      ON CREATE SET c.detected = datetime(),
                    c.sources = [r1.source_sha, r2.source_sha],
                    c.claims = [r1.claim, r2.claim]
      SET a.contested = true, b.contested = true
      RETURN a.entity_id AS subject, b.entity_id AS object, collect(c.claims) AS claims
    `, { relType: 'RELATES' });

    return result.records.map(r => ({
      subject: r.get('subject'),
      object: r.get('object'),
      claims: r.get('claims')
    }));
  } finally {
    await session.close();
  }
}

/**
 * Query: Get entity with neighborhood and provenance
 */
export async function getEntity(entityId, hops = 2) {
  const session = driver.session();
  
  try {
    const result = await session.run(`
      MATCH (e:Entity {entity_id: $entityId})
      OPTIONAL MATCH path = (e)-[:RELATES|:SUPPORTS|:CONTRADICTS*1..$hops]-(neighbor)
      MATCH (e)-[:DERIVED_FROM]->(s:Source)
      RETURN e, 
             collect(DISTINCT neighbor) AS neighborhood,
             collect(DISTINCT s) AS sources
    `, { entityId, hops });

    if (result.records.length === 0) {
      return null;
    }

    const record = result.records[0];
    return {
      entity: record.get('e').properties,
      neighborhood: record.get('neighborhood').map(n => n.properties),
      sources: record.get('sources').map(s => s.properties)
    };
  } finally {
    await session.close();
  }
}

/**
 * Hybrid retrieval: Vector similarity + graph traversal
 */
export async function hybridRetrieval(queryEmbedding, queryText, metadataFilter, topK = 10) {
  const session = driver.session();
  
  try {
    // Neo4j vector search would require Neo4j with embeddings plugin
    // For now, use graph-based retrieval with metadata filtering
    
    const cypherParams = {
      queryText,
      topK,
      filter: metadataFilter || {}
    };

    const result = await session.run(`
      CALL db.index.vector.queryNodes('entity_embeddings', $topK, $queryEmbedding, 'cosine')
      YIELD node, score
      WHERE node:Entity
      RETURN node.entity_id AS entity_id, 
             node.type AS type,
             node.confidence AS confidence,
             node.created AS created,
             score
      ORDER BY score DESC
    `, cypherParams);

    return result.records.map(r => ({
      entity_id: r.get('entity_id'),
      type: r.get('type'),
      confidence: r.get('confidence'),
      score: r.get('score')
    }));
  } finally {
    await session.close();
  }
}

/**
// Graph health monitoring queries
* */
export async function healthCheck() {
  const session = driver.session();
  
  try {
    // Check for dangling references
    const dangling = await session.run(`
      MATCH (s:Source)-[r:MENTIONS]->(e:Entity)
      WHERE NOT (e:Entity)
      RETURN count(r) AS count
    `);

    // Check for orphan entities
    const orphans = await session.run(`
      MATCH (e:Entity)
      WHERE NOT ()-[:RELATES|MENTIONS|CONTRADICTS]->(e)
      RETURN count(e) AS count
    `);

    // Check contested entities
    const contested = await session.run(`
      MATCH (e:Entity {contested: true})
      RETURN count(e) AS count
    `);

    return {
      dangling_references: dangling.records[0].get('count').toNumber(),
      orphan_entities: orphans.records[0].get('count').toNumber(),
      contested_entities: contested.records[0].get('count').toNumber(),
      healthy: dangling.records[0].get('count').toNumber() === 0
    };
  } finally {
    await session.close();
  }
}

/**
 * Close driver connection
 */
export async function close() {
  await driver.close();
}

export { driver };