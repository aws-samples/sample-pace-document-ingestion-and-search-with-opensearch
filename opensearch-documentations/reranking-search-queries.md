# Vector Search Queries with Rerank

## Reranking with Neural Plugin

### Rerank Processor Setup with Neural Plugin

**Query:**

```json lines
PUT /_search/pipeline/rerank_pipeline
{
  "response_processors": [
    {
      "rerank": {
        "ml_opensearch": {
          "model_id": "{YOUR RERANK MODEL ID}"
        },
        "context": {
          "document_fields": ["content_text"]
        }
      }
    }
  ]
}
```

**Description:**

This pipeline setup introduces a rerank processor that applies a machine learning model *"{YOUR RERANK MODEL ID}"* to rerank search results based on the content text of documents. This is particularly useful for enhancing the relevance of search results in scenarios where initial rankings might not fully capture user intent or document quality.

### Lexical Search with Reranking

**Query:**

```json lines
POST /10-k/_search?search_pipeline=rerank_pipeline
{
  "query": {
    "match": {
      "content_text": "Amazon Web Services impact in 2024"
    }
  },
}
```

**Description:**

This query utilizes the rerank_pipeline to conduct a text search within the 10-k index. It targets documents containing the phrase "Melinta Licensed Product for all uses in humans and non-human animals". The use of the rerank_pipeline enhances the initial search results by applying a machine learning model that reevaluates and adjusts the ranking based on additional relevance criteria determined by the pipeline. This approach is aimed at improving the precision and contextual relevance of the search results, ensuring that the most pertinent documents are returned at the top of the search output.

### Vector query with reranking

**Query:**

```json lines
GET /10-k/_search?search_pipeline=rerank_pipeline
{
  "_source": {
    "excludes": ["content_vector_titan_v1", "content_vector_titan_v2:0", "metadata_fields"]
  },
  "query": {
    "neural": {
      "content_vector_gte_large": {
        "query_text": "Our failure to stock or restock popular products in sufficient amounts such that we fail to meet customer demand could significantly affect our revenue and our future growth.",
        "k": 5
      }
    }
  },
  "ext": {
    "rerank": {
      "query_context": {
        "query_text": "Our failure to stock or restock popular products in sufficient amounts such that we fail to meet customer demand could significantly affect our revenue and our future growth.",
      }
    }
  }
}
```

**Description:**

This query leverages the rerank_pipeline to enhance the accuracy of vector search results in the 10-k index. By utilizing a combination of neural search and reranking, this query aims to refine the search outcomes based on semantic similarity and contextual relevance. The neural component focuses on finding documents whose vector representations specifically from the `content_vector_gte_large` field match a detailed semantic query. This is complemented by reranking, which reevaluates the initial search results to improve alignment with the specified query context, enhancing the precision of the final search results.