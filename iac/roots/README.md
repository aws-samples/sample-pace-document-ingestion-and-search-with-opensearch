# Deployment

## Prerequisites

Before deploying, make sure you satisfy the following requirements:

1. Docker: Install [Docker](https://docs.docker.com/engine/install)
2. Node.js: Install [npm](https://docs.npmjs.com/cli/v10/commands/npm-install) to run CDK commands
3. AWS CLI: Install [AWS-CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) and configure the appropriate permissions.
4. Make: Ensure `make` is installed on your system.

## Deployment Steps

Before starting deployment, we need to set up our deployment environment variables. There is 2 path to take to setting up this enviroment.
You must only choose one path

#### PACE automation scripts setup

in the `build-scripts` and `environment` folder from the root project, we have provided a set of script that launches a wizard to walk you through the environment setup. Simply run `make create-environment` and follow the prompt. Example has been provided bellow

```bash
make create-environment

#Welcome to the Create/Update App Environment Wizard!

Would you like to load default selections from previous run (y/n)? [y] y

Enter the AWS account number used to host the environment or enter all 0s if you do not have an account yet: XXXXXXXXXX         

What is the default AWS region for the application environment? #? 22

What is the secondary AWS region for the application environment? #? 21

#The deployment environment name should be short since it is often used as part of an AWS resource identifier.
#Use your initials if the environment is just for you or use traditional names like "dev" or "qa" for shared environments
Enter an environment name: test

#Your application may or may not have resources that should only be deployed once per AWS account (as opposed to once per application environment). For example, you might want to deploy an RDS database once in an account and then deploy a "dev" and "qa" application environment to that same account, where both application environments share the same RDS database.
#To make this work, you must read the "ENABLE_ONCE_PER_ACCOUNT_RESOURCES" setting in your IaC code (Terraform\CDK\Cloudformation) so that your IaC code knows whether or not to create the RDS database. "Once-per-account" resources will be named with the application name as a qualifier. This is in contrast to the default resource name qualifier that includes both the application name and the environment name.

Do you want to use the "test" environment for deploying "once per AWS account" application resources? (y/n)? n

Do you want to use your environment from a CICD pipeline (y/n)? n

#You can optionally store your environment variables remotely for reference by your teammates.

Where do you want to store remote environment variables? #? 3

#The AWS CDK needs to be bootstrapped once per AWS account.
Do you want to run "cdk bootstrap" (y/n)? y

Enter a value for HF_MODEL_IDS: model_id_1 model_id_2

Enter a value for COHERE_RERANK_MODEL_ID: rerank_id_1
```

A successful setup should complete with the following message
```shell
Congratulations! Your "test" application environment has been created.

You can open the "environment/.environment-test.json" file to see what settings were generated.
This file can be modified by you as necessary or you can always rerun this wizard.
```

### Manual Environment setup
To manually set up environment, open the `Makefile` from the root project and update the `"###REPLACE_ME###"` with the correct value for the target environment 

```shell
AWS_ACCOUNT_ID = "###REPLACE_ME###"
AWS_DEFAULT_REGION = "###REPLACE_ME###"
ENV_NAME = "###REPLACE_ME###"
CREATED_BY = "###REPLACE_ME###"
AWS_PRIMARY_REGION = "###REPLACE_ME###"
AWS_SECONDARY_REGION = "###REPLACE_ME###"
HF_MODEL_IDS = "###REPLACE_ME###"
COHERE_RERANK_MODEL_ID = "###REPLACE_ME###"
CONFIGURE_MULTI_TENANT = "###REPLACE_ME###"
CONFIGURE_CUSTOM_DOMAIN = "###REPLACE_ME###"
CONFIGURE_CUSTOM_DOMAIN_IP_MONITOR = "###REPLACE_ME###"
CUSTOM_DOMAIN_HOSTED_ZONE_ID = "###REPLACE_ME###"
CUSTOM_DOMAIN_ZONE_NAME = "###REPLACE_ME###"
```
example 

```shell
"AWS_ACCOUNT_ID" = "XXXXXXXXXXXX",
"AWS_DEFAULT_REGION" = "us-west-2",
"ENV_NAME" = "test",
"CREATED_BY" = "blank",
"AWS_PRIMARY_REGION" = "us-west-2",
"AWS_SECONDARY_REGION" = "us-west-1",
"HF_MODEL_IDS" = "BAAI/bge-large-en-v1.5 thenlper/gte-large",
"COHERE_RERANK_MODEL_ID" = "rerank-multilingual-v2.0",
"CONFIGURE_MULTI_TENANT" = "false",
"CONFIGURE_CUSTOM_DOMAIN" = "true",
"CONFIGURE_CUSTOM_DOMAIN_IP_MONITOR" = "true",
"CUSTOM_DOMAIN_HOSTED_ZONE_ID" = "X00000000XXX0X0X0XX00",
"CUSTOM_DOMAIN_ZONE_NAME" = "dashboard.domain.dev"
```

```bash
make deploy-cdk2-bootstrap-cf-stack
```

### Deploy Infrastructure Components
Deploy individual infrastructure components using the following commands:

- **Network Infrastructure:**
Deploys VPC configuration spanning 3 availability zone. `<region>-a`, `<region>-b`, `<region>-c` with 3 subnets
  `(private subnets, protected subnets, public subnets)`
```bash
make deploy-network-infra
```

- **Cognito IDP Infrastructure:**
Deploys Cognito IDP with Hosted UI to manage users
```bash
make deploy-cognito-idp-infra
```

- **OpenSearch Cluster Infrastructure:**
Deploys an OpenSearch cluster in a private subnets
```bash
make deploy-os-cluster-infra
```

- **Nginx Proxy Server Infrastructure:**
Deploys an EC2 server that serves as an Nginx proxy server to access the OpenSearch cluster dashboard
```bash
make deploy-nginx-proxy-server-infra
```

- **Endpoint Infrastructure:**
Deploys a SageMaker inference endpoints that hosts Hugging Face model `GTE-Large` and `BGE-Large` to create vectors embeddings
```bash
make deploy-endpoint-infra
```

- **Ingestion Infrastructure:**
```bash
make deploy-ingestion-infra
```

- **Search Infrastructure:**
```bash
make deploy-search-infra
```

- **WAF Infrastructure:**
```bash
make deploy-waf-infra
```

- **Dashboard Web UI Infrastructure:**
```bash
make deploy-dashboard-web-ui-infra
```

### Access Dashboard UI
#### **Configuration Steps for Amazon Cognito Users in OpenSearch**
**Note:** Only do these steps if you set `"CONFIGURE_MULTI_TENANT": true`
Follow these steps to configure Amazon Cognito users associated with the Master and Limited users for OpenSearch:

**Admin User Configuration:**
1. Navigate to the user pool associated with your OpenSearch domain (starts with OpenSearchCognitoUserPool).
2. Under the "Users" tab, create a user without sending an invitation.
3. Name the user `master_user@<example.com>` (e.g., `master_user@amazon.com`).
4. Set a temporary password for the user (to be reset upon first login).
5. Go to the "Groups" tab and add `master_user@<example.com>` to the **Admin** group.

**Limited User Configuration:**
1. Navigate to the user pool associated with your OpenSearch domain (starts with OpenSearchCognitoUserPool).
2. Under the "Users" tab, create a user without sending an invitation.
3. Name the user `limited_user@<example.com>` (e.g., `limited_user@amazon.com`).
4. Set a temporary password for the user (to be reset upon first login).
5. Go to the "Groups" tab and add `limited_user@<example.com>` to the **Limited** group.

#### **Role Mapping to OpenSearch Dashboard**

Please nagivate to **EC2** in the AWS Console, UNDER YOUR **Instances** select **nginx-proxy-server** and click **open address** under the **Public IPv4 DNS** and follow the next steps. 

1. In the browser window that opens, please select **Advanced** and **Proceed** to the EC2 instance url. 
2. Sign in with the **admin** user login credentials and reset your password.

Onced logged into OpenSearch, a few windows are going to pop off but you only have to configure this once.

3. In the first window, you will click **Explore on my own**.
4. Next window you will click **Dismiss**.
5. Finally you will select your tenant as **Global** and **Confirm**.
6. In your OpenSearch Dashboard, click on the left side menu and under **Managment** select **Security**.
7. In the new menu display, select **Roles** and look for the **all_access** role. 
8. Once inside the **all_access** role, click on **Mapped users** followed by **Manage Mapping**.
9. From your AWS Console, in **SSM Parameter Store** retrieve the following roles:
    - ***/os/dev/iam-role/ingestion-lambda*** 
    - ***/os/dev/iam-role/search-lambda***

    Click **Map** when done.

10. Go back to **Roles** and look for **ml_full_access**. Map the following IAM roles to it, you can find them in **SSM Parameter Store**:
    - ***/os/dev/iam-role/opensearch-sagemaker-role***
    - ***/os/dev/iam-role/ingestion-lambda*** 
    - ***/os/dev/iam-role/search-lambda***

    Click **Map** when done.

### Configure ML Common Connector Role
Before learning how to do vector search queries in OpenSearch, we need to create a connection between the third-party models that we have hosted in SageMaker endpoints and the ones from Bedrock, and OpenSearch itself. 

1. On your AWS Console go to **Lambda Console** and look for **ingestion-search-stack-SetupNeuralPluginConnectorXXXXXXXX**

2. Under the **Test** tab, click on the **Test**.

3. When it finishes running, you should get a **200** status code. 

This must be run only once per deployment. 

4. To prove that it worked, in your OpenSearch Dashboard under **OpenSearch Plugins** click on **Machine Learning**

5. This will take you to a screen where you should see all of your models as **Responding**.

Here is some [documentation](https://opensearch.org/docs/latest/ml-commons-plugin/remote-models/index/) of what is happening on the back when setting it up.

3. After you have sucesfully set it up, go to you AWS console and retrieve the values from the following **SSM Parameters**:
  - ***/os/dev/opensearch/titan-embed-text-v1-model-id***
  - ***/os/dev/opensearch/titan-embed-text-v2-model-id***
  - ***/os/dev/opensearch/rerank-multilingual-v3-endpoint-model-id***

You will need them during the vector search queries. 

### Ingestion

#### **Index Creation**

1. Go to the OpenSearch Dashboard and on the left side menu, under **Management** click **Dev Tools**

2. You will see a screen where you can perform different types of tasks in OpenSearch through queries. Copy the following code on the left side panel: 

```python
PUT /10-k
{
  "settings": {
    // Enable KNN search functionality for vector similarity search
    "index.knn": true,
    // ef_search controls the accuracy vs. speed tradeoff during search
    // Higher values (512) give more accurate but slower searches
    "index.knn.algo_param.ef_search": 512,
    // Number of primary shards - affects how the index is distributed across the cluster
    // 5 is a common choice for medium-sized indices
    "number_of_shards": 5,
    
    "analysis": {
      "analyzer": {
        // Standard analyzer with English stopwords removal
        // Good for general text analysis but keeps common English word forms
        "default": {
          "type": "standard",
          "stopwords": "_english_"
        },
        // Custom analyzer for more aggressive text processing
        "content_analyzer": {
          "type": "custom",
          "tokenizer": "standard", // Splits text on word boundaries
          "filter": [
            "lowercase",     // Converts all terms to lowercase for case-insensitive search
            "stop",         // Removes common words like "the", "and", "is"
            "snowball"      // Reduces words to their root form (e.g., "running" -> "run")
          ]
        }
      }
    }
  },
  "mappings": {
    "properties": {
      // Field for document filenames with both full-text and exact matching capabilities
      "file_name": {
        "type": "text",
        "fields": {
          "keyword": {
            "type": "keyword",    // Enables exact matches and aggregations
            "ignore_above": 256   // Ignores terms longer than 256 characters
          }
        }
      },
      // Sequential identifier for document chunks
      "chunk_id": {
        "type": "long"
      },
      // Main field for document content
      "content_text": {
        "type": "text",
        "analyzer": "content_analyzer",
        "norms": true,           // Enables length normalization for relevance scoring
        "index_options": "positions"  // Stores position info for phrase queries and highlighting
      },
      // Vector field for Titan-v1 embeddings
      "content_vector_titan_v1": {
        "type": "knn_vector",
        "dimension": 1536, // Size of the vector - must match model output
        "method": {
          "name": "hnsw", // Hierarchical Navigable Small World algorithm
                          // Efficient approximate nearest neighbor search
          "space_type": "l2", // Euclidean distance metric for similarity calculation
          "engine": "nmslib", // Non-Metric Space Library - high-performance similarity search
          "parameters": {
            "ef_construction": 256, // Controls index quality - higher values = better accuracy
                                    // but slower indexing
            "m": 16 // Max number of connections per node in HNSW graph
                    // Higher values = better accuracy but more memory
          }
        }
      },
      // Vector field for Titan-v2 embeddings
      "content_vector_titan_v2:0": {
        "type": "knn_vector",
        "dimension": 1024,
        "method": {
          "name": "hnsw",
          "space_type": "l2",
          "engine": "nmslib",
          "parameters": {
            "ef_construction": 256,
            "m": 16
          }
        }
      }
    },
    // Dynamic templates for automatic mapping of metadata fields
    "dynamic_templates": [
      {
        // Maps ID fields (e.g., "user_id", "document_id")
        "strings_id_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*", // Only applies to fields under metadata_fields
          "match": ".*_id$", // Matches fields ending in _id
          "mapping": {
            "type": "keyword", // Stored as exact values for filtering
            "ignore_above": 128 // Reasonable limit for ID lengths
          }
        }
      },
      {
        // Maps string fields (e.g., "title_s", "description_s")
        "strings_s_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*",
          "match": ".*_s$",
          "mapping": {
            "type": "text" // Full-text search enabled
          }
        }
      },
      {
        // Maps timestamp fields (e.g., "created_t", "modified_t")
        "strings_t_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*",
          "match": ".*_t$",
          "mapping": {
            "type": "date",
            "format": "MMM dd yyyy hh:mm:ss a || MMM dd yyyy HH:mm:ss" // Supports both 12h and 24h formats
          }
        }
      },
      {
        // Maps date fields (e.g., "publish_d", "expiry_d")
        "strings_d_suffix": {
          "match_pattern": "regex",
          "path_match": "metadata_fields.*",
          "match": ".*_d$",
          "mapping": {
            "type": "date",
            "format": "MMM dd yyyy || yyyy/MM/dd" // Supports multiple date formats
          }
        }
      }
    ]
  }
}
```

3. Run the query by clicking on the ***play*** button.

#### **Upload Files**

1. On you AWS Console, navigate to S3 and search for the bucket named **os-dev-XXXXXXXXXXXX-raw-files** and create a folder named **10K**.

2. Inside your folder click **Upload**, and upload the files that are on the **documents_10k** folder of this repo. 

This will trigger the Lambda function **ingestion-search-stack-TextExtractionLambdaXXXXXXXXXX**. This function extracts the text from the file if it is not .txt, passing the result to the next Lambda function for further processing **ingestion-search-stack-IngestionLambdaFunctionXXXXXXXXXX**. 


### Search Queries Example
A variety of search query scenarios have been provided to run against the OpenSearch cluster
- [READ ONLY] Index Creation and Configuration. [here](../../opensearch-documentations/create-index-queries.md)
- [READ ONLY] Index Alias Configuration. [here](../../opensearch-documentations/alias-config-queries.md)
- Text Search Queries. [here](../../opensearch-documentations/text-search-queries.md)
- Vector Search Queries. [here](../../opensearch-documentations/vector-search-queries.md)
- Search with Pagination. [here](../../opensearch-documentations/pagination-search-queries.md)
- Search Query with Reranking. [here](../../opensearch-documentations/reranking-search-queries.md)


### Multi-tenancy security

#### **Creating tenants**

1. In OpenSearch Dashboards, click the hamburger menu in the top left and under the **Management** section, click **Dev Tools**.

2. In the console, copy over the following code:

```python
PUT _plugins/_security/api/tenants/investment_banking
{
  "description": "A tenant for the Investment Banking BU"
}
```

4. Press the run button. 

5. Now we have a new custom tenant where our Investment Banking users can store their various indexes and documents.

#### **Creating roles**

1. Copy over the following code:

```python
PUT _plugins/_security/api/roles/investment_banking_role
{
  "cluster_permissions": [
    ],
    "index_permissions": [{
      "index_patterns": [
        "10-k"
        ],
        "dls": "",
        "fls": [
          "~chunk_id"
          ],
        "masked_fields": [
          "file_name"
          ],
        "allowed_actions": [
          "read"
          ]
    }],
    "tenant_permissions": [
      {
      "tenant_patterns": ["investment_banking"],
      "allowed_actions": ["kibana_all_write"]
      },
      {
      "tenant_patterns": ["global_tenant"],
      "allowed_actions": ["kibana_all_write"]
    }]
}
```

For this role, we define no cluster level permissions. For the index permissions, we only give our user access to the 10-k index. We define no document level security. For field level security, we deny our users access to chunk_id field, denoted by the **~**. We can also define only the fields we want the user to see by adding them without the **~**. We mask the file_name field, meaning that the data in these fields will be obfuscated and instead show a crypto graphic hash. This role gives read only permissions to the 10-k index. For tenant permissions, we define that the user has read and write permissions for the Global and Investment Banking Tenant. 

2. Press the run button.

3. We have now created the role for our investment banking users. 

#### **Mapping Roles**

Now that we have create a role for our investment banking user, we have to map that role back to the IAM role for our Investment Banking Cognito User Group. This way, when a user logs into OpenSearch Dashboards with the investment banking login, they will be authorized with the permissions of the role we just created. 

1. Copy over the following code: 

```python
PUT _plugins/_security/api/rolesmapping/investment_banking_role
{
  "backend_roles" : ["arn:aws:iam::XXXXXXXXXX:role/os-dev-limited-opensearch-role"]
}
```

Replace the X's with the ARN of the IAM role that is associated with the Investment Banking User Group. 

![IB Group IAM Role ARN](/static/security/role_arn.png)

2. Press the run button. 

#### **Testing Queries**

Let's run a simple query as the admin user:

1. Copy over the following code: 

```py
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_gte_large", "content_vector_bge_large"]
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

Please review the results of the query. 

![Admin Query Results](/static/security/admin_query.png)

2. Now, please log out of the admin user and log in as the investment banking user, utilizing the credentials you created at the start. 

3. Reset your password as prompted.

4. Navigate back to **Dev Tools** and run the following query again: 

```python
GET /10-k/_search
{
  "_source": {
    "excludes": ["content_vector_gte_large", "content_vector_bge_large"]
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

![Limited query](/static/security/limited_query.png)

As we can see from our results, our investment banking user cannot view the chunk_id and the file_name has been masked by a cryptographic hash. 

5. Let's try running a query against the 10-q index, copy over the following code:

```python
GET /10-q/_search
{
  "query": {
    "match_all": {}
  }
}
```

As you can see from the results returned, we get no information from the query because our permissions for the investment banking role don't give us permission to access that index.

## Clean Up Deployment Steps

### Destroy Infrastructure Components
If needed, you can destroy individual infrastructure components using the following commands:

Note: orders of destruction matters. 

- **Destroy Dashboard Web UI Infrastructure:**
```bash
make destroy-dashboard-web-ui-infra
```

- **Destroy WAF Infrastructure:**
```bash
make destroy-waf-infra
```

- **Destroy Search Infrastructure:**
```bash
make destroy-search-infra
```

- **Destroy Ingestion Infrastructure:**
```bash
make destroy-ingestion-infra
```

- **Destroy Endpoint Infrastructure:**
```bash
make destroy-endpoint-infra
```

- **Destroy Nginx Proxy Server Infrastructure:**
```bash
make destroy-nginx-proxy-server-infra
```

- **Destroy OpenSearch Cluster Infrastructure:**
```bash
make destroy-os-cluster-infra
```

- **Destroy Cognito IDP Infrastructure:**
```bash
make destroy-cognito-idp-infra
```

- **Destroy Network Infrastructure:**
```bash
make destroy-network-infra
```


## Deploy/Destroy All Components (Not Recommended)
Use the following commands to deploy or destroy all infrastructure components at once. Note that this approach is not recommended due to potential complexity and dependencies between components.

- **Deploy All:**
```bash
make deploy-all
```

- **Destroy All:**
```bash
make destroy-all
``` 

Ensure you have reviewed the deployment and destruction steps carefully before proceeding, especially when using the `deploy-all` or `destroy-all` commands.

```shell
opensearch-benchmark create-workload \
--workload="10-k-load-testing" \
--target-hosts="vpc-opensearchdomai-n5rpmryimgzj-umixk6tiwjggn24zjgw3hn2zpm.us-west-2.es.amazonaws.com:443" \
--client-options="use_ssl:true,timeout:300,basic_auth_user:'admin',basic_auth_password:'QazWsx2024.'" \
--indices="10-k" \
--output-path="./"
```