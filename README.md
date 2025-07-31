# Documents Ingestion and Search using Amazon OpenSearch Text and Vector Search Capabilities

## Project Overview

This repository demonstrates a comprehensive solution for document ingestion and search using Amazon OpenSearch, showcasing both text and vector search capabilities. The solution provides:

- Dual document ingestion paths:
  - Synchronous processing for immediate results
  - Asynchronous processing for handling large volumes
  
- Advanced search features powered by:
  - Amazon OpenSearch for text and vector search
  - SageMaker endpoints for text embeddings using Hugging Face models
  - Bedrock API calls for Amazon Titan Embeddings
  - Cohere model integration for search result re-ranking

- Secure access and management through:
  - Amazon Cognito authentication
  - AWS WAF protection
  - Fine-grained access control

- User-friendly interfaces:
  - Web UI for search operations
  - OpenSearch Dashboard access via Nginx proxy
  - REST APIs for programmatic access

The infrastructure is deployed using AWS CDK with modular stacks for networking, authentication, search, and other components, making it highly scalable and maintainable.

### Key Features

**Document Ingestion:** The project supports two routes for ingesting documents into OpenSearch:
- **Sync Route:** This route involves the extraction and processing of text from various file formats synchronously, followed by uploading the documents to OpenSearch.
- **Async Route:** Documents are processed asynchronously, creating JSON documents for ingestion into OpenSearch.

**Embedding Model Integration:** Leveraging SageMaker endpoints and Bedrock API calls, the project embeds text using Hugging Face models, re-ranking with the Cohere model and Amazon Titan Embedding models. 

**User Authentication:** Amazon Cognito is utilized for secure user access, ensuring authentication and authorization for accessing OpenSearch data.

**OpenSearch Dashboard:** Access to the OpenSearch Dashboard is facilitated via an Nginx proxy server, providing users with visualization and interaction capabilities for the indexed data.

**Search Interface:** A user-friendly web interface allows for easy querying of OpenSearch data, with interactions facilitated through APIs and Lambdas.

**Security:** AWS WAF is employed for application protection, ensuring the security of the deployed resources.

### Solution Architecture Diagram

![Architecture Diagram](./images/solution-architecture.png)

The prototype offers two ingestion routes:

#### Sync Route
![Sync Route](./images/sync.png)

#### Async Route
![Async Route](./images/async.png)

#### Vector Embeddings Model Hosting

![SageMaker Endpoint Architecture](./images/sm-endpoint.png)

## Infrastructure Components

The project includes scripts for deploying environment-specific settings to one or more AWS accounts/regions.

1. **Network Infrastructure Stack:** Deploys VPC, subnets, and security groups to support the project's networking requirements.

2. **Cognito IDP Infrastructure:** Sets up user authentication with Cognito IDP, ensuring secure access to OpenSearch.

3. **OpenSearch Infrastructure Stack:** Deploys the OpenSearch cluster across multiple availability zones with encryption and node configurations.

4. **Nginx Proxy Server Infrastructure:** Facilitates access to the OpenSearch Dashboard via an EC2 instance serving as an Nginx proxy server.

5. **Endpoint Infrastructure:** Sets up SageMaker endpoints for embedding models, enhancing the project's capabilities for text processing.

6. **Ingestion Infrastructure:** Deploys resources for document ingestion, including Lambda functions, SQS queues, and S3 buckets.

7. **Preprocess Infrastructure Stack:** Manages resources for asynchronous ingestion, enabling efficient processing of large volumes of documents.

8. **Search Infrastructure:** Sets up Lambdas and APIs for querying OpenSearch data, providing a seamless search experience for users.

9. **WAF Infrastructure:** Implements security measures with AWS WAF to protect the application and monitor incoming traffic.

10. **Dashboard Web UI Infrastructure:** Hosts the UI for interacting with OpenSearch data, leveraging CloudFront for content delivery and S3 for static site hosting.

### Deployment
For instruction on the project deployment, see [deployment steps](iac/roots/README.md)

### Search Queries Example
A variety of search query scenarios have been provided to run against the OpenSearch cluster
- Index Creation and Configuration. [here](opensearch-documentations/create-index-queries.md)
- Index Alias Configuration. [here](opensearch-documentations/alias-config-queries.md)
- Text Search Queries. [here](opensearch-documentations/text-search-queries.md)
- Vector Search Queries. [here](opensearch-documentations/vector-search-queries.md)
- Search with Pagination. [here](opensearch-documentations/pagination-search-queries.md)
- Search Query with Reranking. [here](opensearch-documentations/reranking-search-queries.md)
- Security & Fine Grain Access - Roles. [here](opensearch-documentations/create-role.md)
- Security & Fine Grain Access - Map Roles. [here](opensearch-documentations/map-role.md)
- Security & Fine Grain Access - Create Tenant. [here](opensearch-documentations/create-tenant.md)

## Conclusion

The Goldman Sachs OpenSearch Project showcases the potential of OpenSearch and AWS services for building scalable and secure search solutions. With features such as document ingestion, SageMaker integration, user authentication, and a user-friendly search interface, the project provides a robust foundation for leveraging OpenSearch capabilities in an AWS environment.