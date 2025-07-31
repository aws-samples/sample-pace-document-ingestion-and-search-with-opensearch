# Pagination Search Queries

This query retrieves documents from the 10-k index that contain the term "Melinta License Agreement" within the content_text. The search is structured to focus solely on the text content by excluding vector and metadata fields, which simplifies the results and enhances readability.

### From and Size

**Query:**
```json lines
GET /10-k/_search
{
  "_source": {
    "excludes": [
      "content_vector_gte_large",
      "content_vector_bge_large",
      "metadata_fields"
    ]
  },
  "query": {
    "match": {
      "content_text": {
        "query": "Melinta License Agreement"
      }
    }
  },
  "from": 3,
  "size": 5
}
```

**Description:**

This method involves specifying from and size parameters in the query to control the starting point and the number of documents returned in the response. For example, to retrieve the first 10 documents, set from to 0 and size to 10. To get the next 10 documents, set from to 10 and size to 10, and so on.

### Search After

**Query:**
```json lines
{
  "size": 10,
  "sort": [
    {"_id": "asc"}
  ],
  "search_after": ["last_id_value_from_previous_page"],
  "_source": {
    "excludes": [
      "content_vector_gte_large",
      "content_vector_bge_large",
      "metadata_fields"
    ]
  },
  "query": {
    "match": {
      "content_text": {
        "query": "Melinta License Agreement"
      }
    }
  }
}

```

**Description:**

The search_after method provides a way to paginate through results using a cursor-like mechanism. It is particularly useful for deep pagination. This method requires a sort field to determine the document order, typically a field like a timestamp or a unique identifier.

To use search_after, you must sort by at least one field and provide the last value(s) of the sort field(s) from the previous page as the starting point for the next page.


### Scroll Query

**Query:**
```json lines
GET /10-k/_search?scroll=1m
{
  "_source": {
    "excludes": [
      "content_vector_gte_large",
      "content_vector_bge_large",
      "metadata_fields"
    ]
  },
  "query": {
    "hybrid": {
      "queries": [
        {
          "match": {
            "content_text": {
              "query": "Melinta License Agreement"
            }
          }
        },
        {
          "neural": {
            "content_vector_bge_large": {
              "query_text": "register and commercialize the Melinta Licensed Product for all uses in humans and non-human animals in the Melinta Territory, subject to our retained right",
              "model_id": "Yr84B48B5wTC3z9Bi5Xp",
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
This query initiates a hybrid search on the 10-k index with a scroll window of 1 minute. It excludes specific fields from the source, combines textual and neural search, and uses a normalization processor for result aggregation. The match query targets documents containing the phrase "Melinta License Agreement," while the neural query seeks vector-based similarities related to the licensing of Melinta's products.


**Query:**
```json lines
GET _search/scroll
{
  "scroll_id": "FGluY2x1ZGVfY29udGV4dF91dWlkDnF1ZXJ5VGhlbkZldGNoBRZWOXBPazN1eVJDdWxjRkY3Y2Y3Qm9RAAAAAAABOIIWQzRpa25vWU9SQk84Ql9sX29DdFNyURZWOXBPazN1eVJDdWxjRkY3Y2Y3Qm9RAAAAAAABOIMWQzRpa25vWU9SQk84Ql9sX29DdFNyURZWOXBPazN1eVJDdWxjRkY3Y2Y3Qm9RAAAAAAABOIQWQzRpa25vWU9SQk84Ql9sX29DdFNyURZpNXJ2dnV6eFRmYUV0MVlFSEQ0eTBRAAAAAAAA0OwWTHg3VFhHN21RWW1ldHpjalRQYnFZdxZWOXBPazN1eVJDdWxjRkY3Y2Y3Qm9RAAAAAAABOIUWQzRpa25vWU9SQk84Ql9sX29DdFNyUQ=="
}

```

**Description:**
This query uses the provided scroll_id to continue fetching documents from a previously initiated search. It ensures that a consistent snapshot of data is obtained without the risk of results changing during pagination. This method is suitable for deep pagination scenarios such as data exports or processing large datasets.