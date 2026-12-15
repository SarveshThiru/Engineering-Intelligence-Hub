/**
 * RAG Chunking Strategy
 * Implements semantic + structural chunking for optimal retrieval precision
 * 
 * Based on RAG Pipeline Engineer methodology:
 * - Semantic chunking for prose
 * - Header-based chunking for structured docs
 * - Chunk size tuned for LLM context window
 * 
 * Self-contained implementation (no external dependencies).
 */

// Default chunk sizes in tokens (approximate chars per token = 4)
export const CHUNK_SIZES = {
  DEFAULT: 3200,      // General prose (~800 tokens)
  STRUCTURED: 2400,   // Markdown sections (~600 tokens)
  CODE: 400,          // Code snippets (~100 tokens)
  INCIDENT: 2000,     // Incident reports (~500 tokens)
  ARCHITECTURE: 4800  // Architecture diagrams/descriptions (~1200 tokens)
};

// Overlap for context preservation (in characters, ~100 tokens)
export const CHUNK_OVERLAP = 400;

// Document type handlers
const DOC_TYPE_HANDLERS = {
  markdown: chunkMarkdown,
  code: chunkCode,
  pdf: chunkStructured,
  incident: chunkIncident,
  diagram: chunkArchitecture,
  default: chunkDefault
};

/**
 * Main chunking entry point
 * @param {string} text - Raw document text
 * @param {Object} options - Chunking options
 * @returns {Array<{content: string, metadata: Object}>}
 */
export function chunkDocument(text, options = {}) {
  const {
    docType = 'default',
    chunkSize = CHUNK_SIZES.DEFAULT,
    chunkOverlap = CHUNK_OVERLAP,
    preserveHeaders = true
  } = options;

  const handler = DOC_TYPE_HANDLERS[docType] || DOC_TYPE_HANDLERS.default;
  return handler(text, { chunkSize, chunkOverlap, preserveHeaders });
}

/**
 * Recursive character-based text splitter
 * Self-contained implementation
 */
function RecursiveCharacterTextSplitter(options = {}) {
  this.chunkSize = options.chunkSize || 1000;
  this.chunkOverlap = options.chunkOverlap || 200;
  this.separators = options.separators || ['\n\n', '\n', '. ', '! ', '? ', ' ', ''];
}

RecursiveCharacterTextSplitter.prototype.splitText = function(text) {
  const chunks = [];
  let current = text;

  const separators = this.separators;

  // Ensure overlap doesn't exceed 50% of chunk size (prevents infinite loop)
  const maxOverlap = Math.floor(this.chunkSize * 0.5);
  const overlap = Math.min(this.chunkOverlap, maxOverlap);

  while (current.length > this.chunkSize) {
    if (current.length <= this.chunkSize) {
      if (current.trim()) chunks.push(current.trim());
      break;
    }

    // Find best split point from separators (prefer earlier splits)
    let splitPoint = -1;
    let usedSeparator = '';

    for (const sep of separators) {
      if (sep === '') continue; // Skip empty separator
      const idx = current.indexOf(sep);
      if (idx >= 0 && idx >= this.chunkSize * 0.5) {
        splitPoint = idx;
        usedSeparator = sep;
        break;
      }
    }

    if (splitPoint >= 0) {
      // Split at separator
      const chunk = current.substring(0, splitPoint).trim();
      if (chunk) chunks.push(chunk);

      const afterSep = splitPoint + usedSeparator.length;
      const rest = current.substring(afterSep);

      // Add overlap from the end of this chunk
      const overlapFromChunk = chunk.length > overlap ? chunk.substring(chunk.length - overlap) : chunk;

      current = overlapFromChunk + rest;
    } else {
      // Force break
      const chunk = current.substring(0, this.chunkSize).trim();
      if (chunk) chunks.push(chunk);

      current = current.substring(this.chunkSize - overlap);
    }
  }

  // Don't forget remaining text
  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
};

/**
 * Default chunking: recursive character-based
 */
export function chunkDefault(text, { chunkSize, chunkOverlap }) {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize,
    chunkOverlap,
    separators: ['\n\n', '\n', '. ', '! ', '? ', ' ']
  });

  return splitter.splitText(text)
    .filter(content => content && content.trim().length > 0)
    .map((content, idx) => ({
      content,
      metadata: {
        chunk_index: idx,
        chunking_strategy: 'default',
        chunk_size: content.length
      }
    }));
}

/**
 * Markdown: structural + semantic chunking
 * Preserves header hierarchy as metadata
 */
export function chunkMarkdown(text, { chunkSize, chunkOverlap, preserveHeaders }) {
  const chunks = [];
  const sections = splitByHeaders(text);

  for (const section of sections) {
    if (!section.header && !section.content) continue;

    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize,
      chunkOverlap,
      separators: ['\n\n', '\n', '. ', ' ', '']
    });

    if (section.content.length > chunkSize) {
      // Large section: chunk it, preserving header as first chunk
      const subChunks = splitter.splitText(section.content);
      
      // First chunk gets header metadata
      if (subChunks.length > 0) {
        chunks.push({
          content: subChunks[0],
          metadata: {
            chunk_index: chunks.length,
            chunking_strategy: 'markdown_structured',
            header: section.header,
            level: section.level,
            chunk_size: subChunks[0].length
          }
        });

        // Remaining chunks reference the section
        for (let i = 1; i < subChunks.length; i++) {
          chunks.push({
            content: subChunks[i],
            metadata: {
              chunk_index: chunks.length,
              chunking_strategy: 'markdown_continuation',
              header: section.header,
              level: section.level,
              chunk_size: subChunks[i].length
            }
          });
        }
      }
    } else {
      // Small section: keep as one chunk
      chunks.push({
        content: section.content,
        metadata: {
          chunk_index: chunks.length,
          chunking_strategy: 'markdown_section',
          header: section.header,
          level: section.level,
          chunk_size: section.content.length
        }
      });
    }
  }

  return chunks;
}

/**
 * Code: line-based chunking with language context
 */
export function chunkCode(text, { chunkSize }) {
  const lines = text.split('\n');
  const chunks = [];

  // Estimate: ~50 chars per line average
  const linesPerChunk = Math.max(10, Math.floor(chunkSize / 50));

  for (let i = 0; i < lines.length; i += linesPerChunk) {
    const chunkLines = lines.slice(i, i + linesPerChunk);
    chunks.push({
      content: chunkLines.join('\n'),
      metadata: {
        chunk_index: chunks.length,
        chunking_strategy: 'code_lines',
        start_line: i + 1,
        end_line: i + linesPerChunk,
        chunk_size: chunkLines.join('\n').length
      }
    });
  }

  return chunks;
}

/**
 * Incident reports: event-based chunking
 */
export function chunkIncident(text, { chunkSize, chunkOverlap }) {
  // Split by incident sections: Timeline, Impact, Root Cause, etc.
  const sections = [
    { pattern: /^##\s*Timeline/i, name: 'timeline' },
    { pattern: /^##\s*Impact/i, name: 'impact' },
    { pattern: /^##\s*Root Cause/i, name: 'root_cause' },
    { pattern: /^##\s*Resolution/i, name: 'resolution' },
    { pattern: /^##\s*Lessons Learned/i, name: 'lessons' }
  ];

  const chunks = [];
  let currentSection = '';
  let currentName = 'general';
  let chunkIndex = 0;

  for (const line of text.split('\n')) {
    const sectionMatch = sections.find(s => s.pattern.test(line));
    
    if (sectionMatch) {
      // Flush current section
      if (currentSection.trim()) {
        const subChunks = chunkDefault(currentSection, { chunkSize, chunkOverlap });
        subChunks.forEach(c => {
          c.metadata.incident_section = currentName;
          c.metadata.chunk_index = chunkIndex++;
          chunks.push(c);
        });
      }
      currentSection = line + '\n';
      currentName = sectionMatch.name;
    } else {
      currentSection += line + '\n';
    }
  }

  // Final section
  if (currentSection.trim()) {
    const subChunks = chunkDefault(currentSection, { chunkSize, chunkOverlap });
    subChunks.forEach(c => {
      c.metadata.incident_section = currentName;
      c.metadata.chunk_index = chunkIndex++;
      chunks.push(c);
    });
  }

  return chunks;
}

/**
 * Split text by headers (h1-h6)
 */
export function splitByHeaders(text) {
  const headerRegex = /^(#{1,6})\s+(.+)$/gm;
  const sections = [];
  let lastIndex = 0;
  let match;

  while ((match = headerRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const content = text.slice(lastIndex, match.index).trim();
      if (content) {
        sections.push({
          header: null,
          level: 0,
          content
        });
      }
    }
    sections.push({
      header: match[2],
      level: match[1].length,
      content: ''
    });
    lastIndex = match.index + match[0].length;
  }

  // Remainder
  if (lastIndex < text.length) {
    sections.push({
      header: null,
      level: 0,
      content: text.slice(lastIndex).trim()
    });
  }

  return sections;
}

/**
 * Architecture diagrams/text: conceptual chunking
 */
export function chunkArchitecture(text, { chunkSize, chunkOverlap }) {
  // Extract components, relationships, decisions
  const concepts = extractArchitectureConcepts(text);
  
  return concepts.map((concept, idx) => ({
    content: concept.text,
    metadata: {
      chunk_index: idx,
      chunking_strategy: 'architecture_concept',
      concept_type: concept.type,
      chunk_size: concept.text.length
    }
  }));
}

/**
 * Extract architectural concepts from text
 */
export function extractArchitectureConcepts(text) {
  const lines = text.split('\n');
  const concepts = [];
  
  // Patterns for architectural elements
  const patterns = [
    { type: 'component', regex: /\b(component|service|module|library)\b/i },
    { type: 'api', regex: /\b(api|endpoint|route)\b/i },
    { type: 'database', regex: /\b(database|table|collection|query)\b/i },
    { type: 'auth', regex: /\b(auth|token|oauth|sso)\b/i },
    { type: 'infrastructure', regex: /\b(server|container|kubernetes|aws|azure|gcp)\b/i }
  ];

  for (const line of lines) {
    for (const pattern of patterns) {
      if (pattern.regex.test(line)) {
        concepts.push({
          type: pattern.type,
          text: line.trim()
        });
        break;
      }
    }
  }

  // Fallback: semantic chunking if no patterns matched
  if (concepts.length === 0) {
    return chunkDefault(text, { chunkSize: CHUNK_SIZES.ARCHITECTURE, chunkOverlap: 50 })
      .map(c => ({ type: 'architecture', text: c.content }));
  }

  return concepts;
}

/**
 * Structured text chunking
 */
export function chunkStructured(text, { chunkSize, chunkOverlap }) {
  return chunkDefault(text, { chunkSize, chunkOverlap });
}

/**
 * Get optimal chunk size for document type
 * Based on eval studies: larger chunks for architectural docs, smaller for code
 */
export function getOptimalChunkSize(docType, avgDocLength) {
  if (docType === 'code') return CHUNK_SIZES.CODE;
  if (docType === 'incident') return CHUNK_SIZES.INCIDENT;
  if (docType === 'architecture') return CHUNK_SIZES.ARCHITECTURE;
  if (docType === 'markdown' && avgDocLength < 2000) return CHUNK_SIZES.STRUCTURED;
  return CHUNK_SIZES.DEFAULT;
}