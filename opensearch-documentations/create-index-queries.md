# Index Creation and Configuration

## Overview
This README provides guidance on creating and configuring an Elasticsearch index named "10-k" to ensure fault tolerance and availability in case of an availability zone (AZ) failure. Each shard is configured to have a replica in a different AZ for redundancy and high availability.

## Step 1: Delete Existing Index
```
DELETE 10-k
```

## Step 2: Create New Index
```json lines
PUT /10-k
{
  "settings": {
    "index.knn": true,
    "index.knn.algo_param.ef_search": 256,
    "number_of_shards": 3,
    "analysis": {
      "analyzer": {
        "default": {
          "type": "standard",
          "stopwords": "_english_"
        }
      }
    }
  },
  "mappings": {
    "properties": {
      "file_name": {
        "type": "text"
      },
      "chunk_id": {
        "type": "long"
      },
      "content_text": {
        "type": "text"
      },
      "content_vector_gte_large": {
        "type": "knn_vector",
        "dimension": 1024,
        "method": {
          "name": "hnsw",
          "space_type": "l2",
          "engine": "faiss",
          "parameters": {
            "ef_construction": 128,
            "m": 16,
            "encoder": {
              "name": "sq"
            }
          }
        }
      },
      "content_vector_bge_large": {
        "type": "knn_vector",
        "dimension": 1024,
        "method": {
          "name": "hnsw",
          "space_type": "l2",
          "engine": "faiss",
          "parameters": {
            "ef_construction": 128,
            "m": 16,
            "encoder": {
              "name": "sq"
            }
          }
        }
      }
    },
    "dynamic_templates": [
      {
        "strings_id_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*",
          "match": ".*_id$",
          "mapping": {
            "type": "keyword",
            "ignore_above": 128
          }
        }
      },
      {
        "strings_s_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*",
          "match": ".*_s$",
          "mapping": {
            "type": "text"
          }
        }
      },
      {
        "strings_t_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*",
          "match": ".*_t$",
          "mapping": {
            "type": "date",
            "format": "MMM dd yyyy hh:mm:ss a || MMM dd yyyy HH:mm:ss"
          }
        }
      },
      {
        "strings_d_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*",
          "match": ".*_d$",
          "mapping": {
            "type": "date",
            "format": "MMM dd yyyy || yyyy/MM/dd"
          }
        }
      }
    ]
  }
}
```

## Step 3: Get New Index Config or Mapping
```json lines
GET 10-k/_settings

GET 10-k/_mapping
```