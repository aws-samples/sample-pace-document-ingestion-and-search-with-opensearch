# Vector Search Queries

## Text to Vector Conversion

### Embedding Prediction Query

**Query:**

```json lines
POST /_plugins/_ml/_predict/text_embedding/"{Your TITAN v1 Model ID}"
{
  "text_docs": ["today is sunny"],
  "return_number": true,
  "target_response": ["sentence_embedding"]
}
```

**Description:**

This query sends a text sentence to a machine learning model to convert it into vector embeddings. This particular model *"{Your TITAN v1 Model ID}"* is used to generate sentence embeddings which can be used for semantic search applications or further machine learning tasks. The `return_number` indicates whether to return numerical values, and `target_response` specifies the type of embedding desired.

## Search Pipeline Configuration

### Creating a Neural Query Enrichment Pipeline

**Query:**

```json lines
PUT /_search/pipeline/default_vector_embedding_pipeline
{
  "request_processors": [
    {
      "neural_query_enricher": {
        "tag": "default_vector_embedding_pipeline",
        "description": "Sets the default model ID at field levels",
        "neural_field_default_id": {
          "content_vector_titan_v1": "{Your TITAN v1 Model ID}",
          "content_vector_titan_v2:0": "{Your TITAN v2 Model ID}"  
        }
      }
    }
  ]
}
```

**Description:**

This configuration sets up a search pipeline named `default_model_pipeline` with a `Neural Query Enricher`. This enricher pre-configures specific neural model IDs for two types of content vectors (`content_vector_gte_large` and `content_vector_bge_large`), allowing for automated neural enhancements during searches that utilize this pipeline.

### Setting the Pipeline for an Index

**Query:**

```json lines
PUT /10-k/_settings
{
  "index.search.default_pipeline": "default_vector_embedding_pipeline"
}
```

**Description:**

This setting applies the `default_model_pipeline` as the default search pipeline for the `10-k` index. This ensures that all searches performed against this index automatically use the neural enhancements defined in the pipeline.

### Vector Search Query Using Default Search Pipeline

**Query:**
```json lines
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_titan_v1", "content_vector_titan_v2:0", "metadata_fields"]
  },
  "query": {
    "neural": {
      "content_vector_titan_v1": {
        "query_text": "Amazon Web Services impact in 2024",
        "k": 5
      }
    }
  }
}
```

**Description:**

This vector search query utilizes the default search pipeline to find documents in the `10-k` index whose embeddings in the `content_vector_gte_large` field closely match the semantic content of the query text. It returns the top 5 most relevant documents, focusing on semantic similarity to identify the best matches for detailed and context-specific queries. The query excludes certain vector and metadata fields to streamline the response, emphasizing the most relevant textual content.

### Vector Search Query Overriding Default Search Pipeline Embedding Model ID

**Query:**
```json lines
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_titan_v1", "content_vector_titan_v2:0", "metadata_fields"]
  },
  "query": {
    "neural": {
      "content_vector_titan_v2": {
        "query_text": "In certain international market segments, we have relatively little operating experience and may not benefit from any first-to-market advantages or otherwise succeed.",
        "model_id": "{Your TITAN v2 Model ID}",
        "k": 5
      }
    }
  }
}
```

**Description:**

This query conducts a vector search in the `10-k` index, utilizing the `content_vector_bge_large` vector field to find documents semantically similar to the specified query. The search is enhanced by specifying a model (`Yr84B48B5wTC3z9Bi5Xp`) that processes embeddings to identify the top 5 documents closely matching the query context about commercializing the Melinta Licensed Product. Non-essential fields such as other vector fields and metadata are excluded from the results to focus on the most relevant textual content, optimizing clarity and relevance in the search outputs.

### Multi Embeddings Vector Search Query

**Query:**
```json lines
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_titan_v1", "content_vector_titan_v2:0", "metadata_fields"]
  },
  "query": {
    "bool": {
      "must": [
        {
          "neural": {
            "content_vector_titan_v1": {
              "query_text": "In certain international market segments, we have relatively little operating experience and may not benefit from any first-to-market advantages or otherwise succeed.",
              "k": 5
            }
          }
        },
        {
          "neural": {
            "content_vector_titan_v2:0": {
              "query_text": "In certain international market segments, we have relatively little operating experience and may not benefit from any first-to-market advantages or otherwise succeed.",
              "k": 5
            }
          }
        }
      ]
    }
  }
}
```

**Description:**

This query performs a multi-vector search within the `10-k` index, leveraging both `content_vector_gte_large` and `content_vector_bge_large` fields to find documents that match the semantic nuances of the specified query. By using a Boolean `must` clause, it ensures that results must be relevant according to both vector fields, enhancing the accuracy and relevancy of the search outcomes. The query focuses on documents related to the commercialization rights of the Melinta Licensed Product, and it seeks the top 5 matches from each vector field that best align with the query text. Fields unrelated to the core search intent, such as other vector and metadata fields, are excluded to streamline the output and focus on the essential content.

### Hybrid Search Query with Normalization

**Query:**
```json lines
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_titan_v1", "content_vector_titan_v2:0", "metadata_fields"]
  },
  "query": {
    "hybrid": {
      "queries": [
        {
          "match": {
            "content_text": {
              "query": "driven growth"
            }
          }
        },
        {
          "neural": {
            "content_vector_titan_v1": {
              "query_text": "Our failure to stock or restock popular products in sufficient amounts such that we fail to meet customer demand could significantly affect our revenue and our future growth.",
              "model_id": "{YOUR TITAN V1 Model ID}",
              "k": 5
            }
          }
        }
      ]
    }
  },
  "search_pipeline": {
    "phase_results_processors": [
      {
        "normalization-processor": {
          "normalization": {
            "technique": "l2"
          },
          "combination": {
              "technique": "arithmetic_mean",
              "parameters": {
                "weights": [0.3, 0.7]
              }
          }
        }
      }
    ]
  }
}
```

**Description:**

This hybrid search in the `10-k` index combines text and vector-based queries for comprehensive relevance. It matches documents containing "Melinta License Agreement" and simultaneously searches for semantic similarities in the `content_vector_bge_large` field related to the commercialization of the Melinta Licensed Product. The results are refined using L2 normalization and weighted arithmetic mean, prioritizing vector insights to enhance semantic accuracy. This approach is streamlined by excluding non-essential vector and metadata fields, focusing on the most relevant outcomes.
