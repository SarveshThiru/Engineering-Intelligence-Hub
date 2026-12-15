/**
 * Basic tests for Engineering Intelligence Hub
 */

import { describe, it, expect, beforeAll, afterAll } from 'jest';
import { chunkDocument } from '../src/rag/chunker.js';
import { sha256 } from '../src/rag/embedding.js';

describe('Chunker', () => {
  describe('chunkDocument', () => {
    it('should chunk markdown documents', () => {
      const text = `# Header 1

This is a paragraph with some content.

## Header 2

This is another paragraph in a section.
`;
      const chunks = chunkDocument(text, { docType: 'markdown' });
      
      expect(Array.isArray(chunks)).toBe(true);
      expect(chunks.length).toBeGreaterThan(0);
      expect(chunks[0]).toHaveProperty('content');
      expect(chunks[0]).toHaveProperty('metadata');
    });

    it('should chunk code documents with smaller chunks', () => {
      const code = `function hello() {
  console.log('Hello, World!');
  return true;
}

function goodbye() {
  console.log('Goodbye!');
  return false;
}`;
      
      const chunks = chunkDocument(code, { docType: 'code' });
      
      expect(Array.isArray(chunks)).toBe(true);
      chunks.forEach(chunk => {
        expect(chunk.metadata.chunking_strategy).toBe('code_lines');
      });
    });

    it('should set header metadata for markdown sections', () => {
      const text = `## API Reference

This section documents the API.
`;
      const chunks = chunkDocument(text, { docType: 'markdown' });
      
      const apiSection = chunks.find(c => c.metadata.header === 'API Reference');
      expect(apiSection).toBeDefined();
    });
  });
});

describe('Embedding', () => {
  describe('sha256', () => {
    it('should generate consistent SHA256 hashes', () => {
      const text = 'test content';
      const hash1 = sha256(text);
      const hash2 = sha256(text);
      
      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64); // SHA256 hex digest length
    });

    it('should generate different hashes for different content', () => {
      const hash1 = sha256('content 1');
      const hash2 = sha256('content 2');
      
      expect(hash1).not.toBe(hash2);
    });
  });
});

describe('Schema', () => {
  it('should have valid entity types', () => {
    const schema = JSON.parse(
      require('fs').readFileSync('./src/config/schema.json', 'utf-8')
    );
    
    expect(schema).toHaveProperty('entity_types');
    expect(schema).toHaveProperty('relationship_types');
    expect(schema.entity_types.service).toBeDefined();
  });
});