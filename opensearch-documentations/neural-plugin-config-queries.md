# OpenSearch Neural Plugin Configuration

## Step-by-Step Configuration Guide

### 1. Register Model Group

Create a model group to organize the SageMaker models under a single umbrella in OpenSearch.

**Create Model Group:**
```json lines
POST /_plugins/_ml/model_groups/_register
{
  "name": "SageMaker model groups",
  "description": "A model group to host SageMaker models"
}
```

### 2. Create SageMaker ML Connectors

Set up connectors to communicate with the SageMaker endpoints. These connectors handle the data flow between SageMaker and OpenSearch.

**Create BGE Model Connector:**
```json lines
POST /_plugins/_ml/connectors/_create
{
  "name": "bge-large-endpoint",
  "description": "Hugging face BGE model endpoint hosted on SageMaker",
  "version": 1,
  "protocol": "aws_sigv4",
  "credential": {
    "roleArn": "arn:aws:iam::XXXXXXXXXXXX:role/gsos-dev-opensearch-sagemaker-role"
  },
  "parameters": {
    "region": "us-east-1",
    "service_name": "sagemaker"
  },
  "actions": [
    {
      "action_type": "predict",
      "method": "POST",
      "headers": {"Content-Type": "application/json"},
      "url": "https://runtime.sagemaker.<REGION>.amazonaws.com/endpoints/bge-large-endpoint/invocations",
      "request_body": "${parameters.input}",
      "pre_process_function": "connector.pre_process.default.embedding",
      "post_process_function": "connector.post_process.default.embedding"
    }
  ]
}
```

**Create GTE Model Connector:**
```json lines
POST /_plugins/_ml/connectors/_create
{
  "name": "gte-large-endpoint",
  "description": "Hugging face GTE model endpoint hosted on SageMaker",
  "version": 1,
  "protocol": "aws_sigv4",
  "credential": {
    "roleArn": "arn:aws:iam::XXXXXXXXXXXX:role/gsos-dev-opensearch-sagemaker-role"
  },
  "parameters": {
    "region": "us-east-1",
    "service_name": "sagemaker"
  },
  "actions": [
    {
      "action_type": "predict",
      "method": "POST",
      "headers": {"Content-Type": "application/json"},
      "url": "https://runtime.sagemaker.<REGION>.amazonaws.com/endpoints/gte-large-endpoint/invocations",
      "request_body": "${parameters.input}",
      "pre_process_function": "connector.pre_process.default.embedding",
      "post_process_function": "connector.post_process.default.embedding"
    }
  ]
}
```

### 3. Register ML Models

After setting up the connectors, register the machine learning models in OpenSearch to use them for inference tasks.

**Register BGE Model:**
```json lines
POST /_plugins/_ml/models/_register
{
  "name": "bge-large-endpoint-embedding",
  "function_name": "remote",
  "model_group_id": "Y78FFo8B5wTC3z9BcZUB",
  "description": "Hugging Face BGE Large model SageMaker endpoint for creating vector embedding",
  "connector_id": "aL8wFo8B5wTC3z9BM5Wb"
}
```

**Register GTE Model:**
```json lines
POST /_plugins/_ml/models/_register
{
  "name": "gte-large-endpoint-embedding",
  "function_name": "remote",
  "model_group_id": "Y78FFo8B5wTC3z9BcZUB",
  "description": "Hugging Face GTE Large model SageMaker endpoint for creating vector embedding",
  "connector_id": "Z78tFo8B5wTC3z9BdpUV"
}
```

### 4. Deploy Models for Inference

Once registered, deploy the models to make them available for performing inference tasks.

**Deploy BGE Model:**
```json lines
POST /_plugins/_ml/models/gMYzFo8BA_vHW2k9GQm1/_deploy
```

**Deploy GTE Model:**
```json lines
POST /_plugins/_ml/models/gsYzFo8BA_vHW2k9Zgmo/_deploy
```

### 5. Convert Text to Vector Embeddings

Utilize the deployed models to convert text sentences into vector embeddings for advanced search functionalities.

**Query for Text Embedding:**
```json lines
POST /_plugins/_ml/_predict/text_embedding/gsYzFo8BA_vHW2k9Zgmo
{
  "text_docs": ["today is sunny"],
  "return_number": true,
  "target_response": ["sentence_embedding"]
}
```

### 6. Undeploy and Delete Existing Models

Before setting up new models, ensure that any previous deployments are cleared.

**Undeploy Existing Model:**
```json lines
POST /_plugins/_ml/models/Zr8SFo8B5wTC3z9BMZXi/_undeploy
```

**Delete Existing Model:**
```json lines
DELETE /_plugins/_ml/models/Zr8SFo8B5wTC3z9BMZXi
```

**Test Model Embeddings**

```json lines
// BGE
POST /_plugins/_ml/_predict/text_embedding/xfSMgY8BZgBtEVlWCFrC
{
  "text_docs": ["best-in-class CD73 inhibitor that combines the attributes of small molecule inhibitors and monoclonal antibody, or mAb, inhibitors that are currently in clinical trials"],
  "return_number": true,
  "target_response": ["sentence_embedding"]
}

// GTE
POST /_plugins/_ml/_predict/text_embedding/2meMgY8B1cu9vN0bM2sQ
{
  "text_docs": ["best-in-class CD73 inhibitor that combines the attributes of small molecule inhibitors and monoclonal antibody, or mAb, inhibitors that are currently in clinical trials"],
  "return_number": true,
  "target_response": ["sentence_embedding"]
}
```

**GET Model Details**
```json lines
GET /_plugins/_ml/models/xfSMgY8BZgBtEVlWCFrC
```

### 7. Create Reranking Pipeline

Set up a reranking pipeline to improve search result relevance using the Cohere rerank model.

**Create Rerank Model Connector:**
```json lines
POST /_plugins/_ml/connectors/_create
{
  "name": "rerank-multilingual-v2-endpoint",
  "description": "Cohere rerank mulitlingual v2 model endpoint hosted on SageMaker",
  "version": 1,
  "protocol": "aws_sigv4",
  "credential": {
    "roleArn": "arn:aws:iam::XXXXXXXXXXXX:role/gsos-dev-opensearch-sagemaker-role"
  },
  "parameters": {
    "region": "us-east-1",
    "service_name": "sagemaker"
  },
  "actions": [
    {
      "action_type": "predict",
      "method": "POST",
      "headers": {"Content-Type": "application/json"},
      "url": "https://runtime.sagemaker.us-east-1.amazonaws.com/endpoints/rerank-multilingual-v2-endpoint/invocations",
      "request_body": "{ \"documents\": ${parameters.documents}, \"query\": \"${parameters.query}\", \"top_n\": ${parameters.top_n} }",
      "pre_process_function": "connector.pre_process.cohere.rerank",
      "post_process_function": "connector.post_process.cohere.rerank"
    }
  ]
}
```

**Register and Deploy Rerank Model:**
```json lines
POST /_plugins/_ml/models/_register?deploy=true
{
    "name": "rerank-multilingual-v2-rerank-gsos-dev",
    "function_name": "remote",
    "description": "Cohere rerank mulitlingual v2 model endpoint hosted on SageMaker",
    "connector_id": "XWOuJZIBNEnrxcmdbsVl"
}
```

**Test Rerank Model:**
```json lines
POST /_plugins/_ml/models/gqPeL5IBz90l8rovbfy2/_predict
{
  "parameters": {
    "documents": [
      "Carson City is the capital city of the American state of Nevada.",
      "The Commonwealth of the Northern Mariana Islands is a group of islands in the Pacific Ocean. Its capital is Saipan.",
      "Washington, D.C. (also known as simply Washington or D.C., and officially as the District of Columbia) is the capital of the United States. It is a federal district.",
      "Capital punishment (the death penalty) has existed in the United States since beforethe United States was a country. As of 2017, capital punishment is legal in 30 of the 50 states."
    ],
    "query": "What is the capital of the United States?",
    "top_n": 4
  }
}
```

**Create Rerank Pipeline:**
```json lines
PUT /_search/pipeline/rerank_pipeline_cohere
{
    "description": "Pipeline for reranking with Cohere Rerank model",
    "response_processors": [
        {
            "rerank": {
                "ml_opensearch": {
                    "model_id": "QnsYL5IBvGEjh8AtVMYs"
                },
                "context": {
                    "document_fields": ["content_text"]
                }
            }
        }
    ]
}
```

### Using the Rerank Pipeline

To use the rerank pipeline in your searches, include the `ext` parameter in your search query:

```json lines
GET /your_index/_search
{
  "query": {
    "match": {
      "content_text": "your search query"
    }
  },
  "ext": {
    "rerank": {
      "query_context": {
        "query_text": "your search query"
      }
    }
  }
}
```

This will apply the reranking pipeline to your search results, potentially improving their relevance.

