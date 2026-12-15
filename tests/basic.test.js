/**
 * Basic tests for Engineering Intelligence Hub
 * Uses Node.js built-in test runner (node:test)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { chunkDocument } from '../src/rag/chunker.js';
import { sha256 } from '../src/rag/embedding.js';

describe('Chunker', () => {
  describe('chunkDocument', () => {
    it('should chunk markdown documents', async () => {
      const text = `# Header 1

This is a paragraph with some content.

## Header 2

This is another paragraph in a section.
`;
      const chunks = chunkDocument(text, { docType: 'markdown' });
      
      assert.ok(Array.isArray(chunks));
      assert.ok(chunks.length > 0);
      assert.ok(chunks[0].hasOwnProperty('content'));
      assert.ok(chunks[0].hasOwnProperty('metadata'));
    });

    it('should chunk code documents with smaller chunks', async () => {
      const code = `function hello() {
  console.log('Hello, World!');
  return true;
}

function goodbye() {
  console.log('Goodbye!');
  return false;
}`;
      
      const chunks = chunkDocument(code, { docType: 'code' });
      
      assert.ok(Array.isArray(chunks));
      for (const chunk of chunks) {
        assert.strictEqual(chunk.metadata.chunking_strategy, 'code_lines');
      }
    });

    it('should set header metadata for markdown sections', async () => {
      const text = `## API Reference

This section documents the API.
`;
      const chunks = chunkDocument(text, { docType: 'markdown' });
      
      const apiSection = chunks.find(c => c.metadata.header === 'API Reference');
      assert.ok(apiSection, 'Should have API Reference header chunk');
    });
  });
});

describe('Embedding', () => {
  describe('sha256', () => {
    it('should generate consistent SHA256 hashes', async () => {
      const text = 'test content';
      const hash1 = sha256(text);
      const hash2 = sha256(text);
      
      assert.strictEqual(hash1, hash2);
      assert.strictEqual(hash1.length, 64); // SHA256 hex digest length
    });

    it('should generate different hashes for different content', async () => {
      const hash1 = sha256('content 1');
      const hash2 = sha256('content 2');
      
      assert.notStrictEqual(hash1, hash2);
    });
  });
});

describe('Schema', () => {
  it('should have valid entity types', async () => {
    const schema = JSON.parse(
      fs.readFileSync('./src/config/schema.json', 'utf-8')
    );
    
    assert.ok(schema.hasOwnProperty('entity_types'));
    assert.ok(schema.hasOwnProperty('relationship_types'));
    assert.ok(schema.entity_types.service !== undefined);
  });
});