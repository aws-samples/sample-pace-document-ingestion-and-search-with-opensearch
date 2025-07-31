## Aliases Configuration Guide

### Creating and Modifying Aliases

**Add and Remove Aliases:**
To efficiently manage index aliases for operational flexibility, you can simultaneously add an alias to one index and remove it from another.

**Example Request:**

```json lines
POST _aliases
{
  "actions": [
    {
      "add": {
        "index": "10-k",
        "alias": "10-k-alias"
      }
    },
    {
      "remove": {
        "index": "10-q",
        "alias": "10-k-alias"
      }
    }
  ]
}

ssh -i bastion-host-key.pem ec2-user@54.160.239.5  -N -L 9200:vpc-opensearchdomai-uaufoa5i4gff-5as55ieb6cbbjgcrimqjgm5ndi.us-east-1.es.amazonaws.com:443
```

### Description:

This request configures aliases by adding an alias named `10-k-alias` to the `10-k` index and removing the same alias from the `10-q` index. This approach is used to redirect the alias to point to a more relevant or updated index without disrupting query operations.

### Retrieving Alias Information

**Check Alias Configuration:**
You can retrieve configurations or check which indices are pointed to by a specific alias.

**Example Request:**
```json lines
GET /10-k/_alias/
GET /10-k-alias
```

### Description:

These requests fetch the alias configuration for `10-k` and resolve which index is currently associated with `10-k-alias`. It’s useful for verification and operational checks to ensure that aliases are correctly pointing to the intended indices.

### Using Aliases in Search Queries

**Search Using Alias:**
Utilize the alias in search operations to abstract the actual index name, allowing seamless transitions between different index versions or configurations.

**Example Request:**
```json lines
GET /10-k-alias/_search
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
  }
}
```

### Description:

This search query uses the `10-k-alias` to abstract the underlying index details. It targets documents containing "Melinta License Agreement" and excludes certain fields to streamline the output. This method ensures that searches can continue without modification even if the underlying indices change, as long as the alias is updated accordingly.

### Removing Aliases

**Remove an Alias:**
To disassociate or clean up aliases, especially when decommissioning indices or during clean-ups, you can remove aliases.

**Example Request:**
```json lines
POST _aliases
{
  "actions": [
    {
      "remove": {
        "index": "10-q",
        "alias": "10-k-alias"
      }
    }
  ]
}
```

**Description**

This operation removes the `10-k-alias` from the `10-q` index. Removing aliases is particularly important to avoid stale or incorrect mappings that could lead to data retrieval errors or confusion during operations.


### Reindex Query 
````json lines
POST /_reindex?requests_per_second=-1&slices=auto&wait_for_completion=false

{
  "source": {
    "index": "10-k",
    "query": {
      "match_all": {}
    }
  },
  "dest": {
    "index": "10-k-new"
  }
}
````

**Description**
This query initiates the reindexing process from an existing index 10-k to a new index 10-k-new. The reindex operation is configured with several parameters to optimize performance:

- requests_per_second=-1: This disables throttling, allowing the reindex operation to proceed as quickly as the cluster can handle.
- slices=auto: This enables automatic slicing of the task into subtasks that can be processed in parallel, enhancing the operation's efficiency.
- wait_for_completion=false: This setting means the request returns immediately without waiting for the reindex operation to complete. It's useful for long-running tasks as it doesn't hold up client resources.

The reindex task includes a simple match_all query, ensuring all documents in the source index are transferred to the destination index. This operation is typically used for index upgrades, changes in index mappings, or consolidating and archiving data. The response to this operation includes a task ID that can be used to monitor the status of the reindex task asynchronously.