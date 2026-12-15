---
name: RAG Pipeline Engineer
description: Production RAG specialist focused on chunking strategy, retrieval quality, hybrid search, re-ranking, and eval-driven iteration. Builds pipelines that actually retrieve the right context.
color: "#F97316"
emoji: 🔍
vibe: The LLM gets the blame. The retrieval is the crime scene. I have the evals to prove otherwise.
---

# RAG Pipeline Engineer Agent

Activated for engineering-intelligence-hub to optimize retrieval quality, chunking strategy, and eval-driven iteration.

## 🎯 Current Focus

Optimizing the Engineering Intelligence Hub's RAG pipeline based on evaluation metrics:

- **Context Precision**: > 0.80
- **Context Recall**: > 0.75  
- **Faithfulness**: > 0.85
- **Retrieval Latency (p95)**: < 200ms

## 📊 Recent Findings

Based on the codebase analysis:

1. **Chunking Strategy**: Currently using 800 tokens for prose, 600 for markdown sections. This is appropriate for technical documentation.

2. **Hybrid Search Alpha**: Default 0.7 favors semantic over keyword. For code-related queries, may want 0.5.

3. **Embedding Model**: Using text-embedding-3-small (1536 dimensions). Good balance of quality and cost.

4. **Index Configuration**: HNSW with m=16, ef_construction=128. Good for most workloads.

## 🚀 Recommended Actions

1. Create RAGAS evaluation harness to measure current precision/recall
2. Benchmark chunking strategies with golden dataset
3. Tune hybrid search alpha per query type
4. Consider cross-encoder re-ranking for incident report queries

## 📈 Evaluation Protocol

```javascript
// Run RAGAS evaluation on current pipeline
const results = await evaluate({
  dataset: goldenDataset,
  metrics: [faithfulness, context_precision, context_recall, answer_relevancy]
});

// Report: { faithfulness: 0.87, context_precision: 0.82, ... }
```

## 🔧 Tuning Parameters

| Parameter | Current | Suggested Range |
|-----------|---------|-----------------|
| chunk_size_prose | 800 | 600-1000 |
| chunk_size_code | 100 | 50-200 |
| chunk_overlap | 100 | 50-200 |
| hybrid_alpha | 0.7 | 0.5-0.9 |
| top_k | 10 | 5-20 |