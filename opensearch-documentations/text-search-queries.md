# Text Search Queries

### Match All Query

**Query:**

```json lines
GET /*/_search
{
  "query": {
    "match_all": {}
  }
}
```

**Description:**

This query retrieves all documents from all indices within the OpenSearch cluster. It is useful for debugging or initial data exploration when you want to view all available data without any filters.


### Simple Text Search Query

**Query:**

```json lines
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_titan_v1", "content_vector_titan_v2:0", "metadata_fields"]
  },
  "query": {
    "match": {
      "content_text": {
        "query": "Amazon revenue contribution from North America 2023"
      }
    }
  }
}
```

**Description:**

This query performs a text search in the `10-k` index specifically looking for documents containing the phrase "Melinta License Agreement". It excludes vector fields from the source results to focus on textual content.


### Fuzzy Search Query

**Query:**
```json lines
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_titan_v1", "content_vector_titan_v2:0", "metadata_fields"]
  },
  "query": {
      "fuzzy": {
          "content_text": {
              "value": "cstumer",
              "fuzziness": "AUTO"
          }
      }
  }
}
```

**Description:**

This fuzzy search query in the `10-k` index targets approximate matches to the term "animas" within the `content_text` field, using an `AUTO` fuzziness setting to handle slight misspellings or similar variations. It excludes vector and metadata fields to simplify the output, focusing solely on the textual content to efficiently identify relevant documents.

### Match Phrase Query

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
          "match": {
            "content_text": "Our business is affected by seasonality"
          }
        }
      ]
    }
  }
}
```

**Description:**

This query performs a precise search in the `10-k` index, targeting documents that explicitly contain the phrase "Pursuant to the Melinta License Agreement" within the `content_text` field. It utilizes a `bool` query with a `must` clause for exact matching, ensuring that only documents containing this specific phrase are returned. The search excludes vector fields and metadata to streamline the results, focusing solely on relevant textual information. This setup is ideal for retrieving documents where exact text relevance is critical.



### Boost Query Search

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
          "match": {
              "metadata_fields.exchange_id": {
                  "query": "NYSE",
                  "boost": 3
              }
          }
        },
        {
          "range": {
              "metadata_fields.document_period_end_date_d": {
                  "gte": "Dec 01 2021",
                  "lte": "Dec 31 2023"
              }
          }
        },
        {
          "match": {
              "content_text": {
                  "query": "financial statements",
                  "boost": 1
              }
          }
        }
      ]
    }
  }
}
```

**Description:**

This query conducts a targeted search within the `10-k` index to find documents related to the biotechnology sector between the years 2020 and 2022 and containing the term "financial statements." It uses a `bool` query with multiple `must` conditions: a boosted match for the biotechnology sub-industry, a date range filter for document years, and a standard match for financial statements in the text. The use of boosting emphasizes the relevance of the sub-industry over the content text. Exclusions of vector fields and metadata ensure the focus remains on the most pertinent textual data. This structured approach is ideal for detailed sector-specific financial analysis.



### Metadata Search Query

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
          "match": {
            "metadata_fields.form_type_s": "10-K"
          }
        },
        {
          "range": {
            "metadata_fields.filed_as_of_date_d": {
              "gte": "Dec 01 2021",
              "lte": "Aug 31 2024"
            }
          }
        }
      ]
    }
  }
}
```

**Description:**

This query targets documents within the `10-k` index that are specifically of the "10-K" document type and were published between the years 2020 and 2022. It employs a `bool` query with two `must` conditions: a `match` condition ensuring only documents classified under "10-K" are selected, and a `range` condition that filters documents based on their year of publication. This combination allows for precise retrieval of annual financial statements required for compliance reviews, historical analysis, or investment decision-making.