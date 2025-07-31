# /*
# * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# * SPDX-License-Identifier: MIT-0
# *
# * Permission is hereby granted, free of charge, to any person obtaining a copy of this
# * software and associated documentation files (the "Software"), to deal in the Software
# * without restriction, including without limitation the rights to use, copy, modify,
# * merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
# * permit persons to whom the Software is furnished to do so.
# *
# * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
# * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
# * PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
# * HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
# * OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
# * SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
# */

import boto3
import os
import logging
import json
import requests
from opensearchpy import OpenSearch, RequestsHttpConnection, AWSV4SignerAuth
from botocore.exceptions import ClientError

# ---------------------------- Setup and Configuration ---------------------------- #

# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize a single AWS session for reusability
session = boto3.Session()
credentials = session.get_credentials()
# Retrieve and parse environment variables
endpoint = os.environ["OPENSEARCH_ENDPOINT"]
ssm_prefix = os.environ["SSM_PREFIX"]
port = 443
region = os.environ["ENDPOINT_REGION"]

# Initialize AWS clients
try:
    ssm_client = session.client("ssm", region_name=region)
    bedrock_runtime = session.client(
        "bedrock-runtime",
        region_name=region,
        endpoint_url=f"https://bedrock-runtime.{region}.amazonaws.com"
    )
    logger.info("Successfully initialized AWS clients")
except Exception as e:
    logger.error(f"Error initializing AWS clients: {e}")
    raise

# Initialize OpenSearch client with AWS V4 signing
auth = AWSV4SignerAuth(credentials, region, "es")

# ---------------------------- Helper Functions ---------------------------- #

def cors_headers():
    """Return CORS headers for HTTP responses."""
    return {
        'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,HEAD,PUT,DELETE,PATCH'
    }

def get_ssm_parameter(parameter_name):
    """Retrieve a single parameter from AWS SSM with caching."""
    try:
        response = ssm_client.get_parameter(Name=parameter_name, WithDecryption=True)
        logger.info(f"Successfully retrieved SSM parameter: {parameter_name}")
        return response['Parameter']['Value']
    except ClientError as e:
        logger.error(f"Error retrieving SSM parameter {parameter_name}: {e}")
        raise

def determine_search_strategy(question):
    """Determine which index and query type to use based on the question."""
    logger.info(f"Determining search strategy for question: {question}")

    prompt = f"""Human: You are an expert in financial filings, reporting, and information retrieval. Your task is to determine:
    1. Which index (10-K, 10-Q, or both) to use for answering a given question.
    2. Which query type is most appropriate for retrieving the relevant information.
    
    Here's detailed information about each index:
    
    10-K Index (Annual Reports):
    - Covers a company's full-year performance
    - Includes comprehensive financial statements
    - Provides detailed management discussion and analysis
    - Outlines company-wide risks and long-term strategies
    - Offers in-depth insights into the company's overall health and direction
    - Typically contains historical data and year-over-year comparisons
    
    10-Q Index (Quarterly Reports):
    - Covers a company's performance over a three-month period
    - Includes condensed financial statements
    - Provides updates on the company's short-term performance and immediate challenges
    - Focuses on recent developments and changes since the last report
    - Offers insights into seasonal trends and short-term fluctuations
    - Typically compares current quarter to the same quarter of the previous year
    
    Now, here's information about the available query types:
    
    1. Text Search: 
       - Uses the `match` query for full-text search on a specific document field
       - Performs lexical search for words that appear in the query
       - Best for exact keyword matches or when searching for specific terms
       - Use when the question contains specific financial terms, numbers, or dates
       - Examples: "What was the revenue reported in Q2 2023?"; "XYZ Financials"; "XYZ"
    
    2. Single Vector Search:
       - Finds vectors in the database most similar to the query vector
       - Uses approximate k-NN (ANN) to return approximate nearest neighbors
       - Utilizes either the gte-large or bge-large embedding model
       - Best for semantic similarity searches when the question's intent is clear and focused
       - Use for questions that require understanding of context but don't rely on specific keywords
       - Example: "How has the company's market position changed recently?"
    
    3. Multi Vector Search:
       - Similar to single vector search, but runs the search query on both vector fields (gte-large and bge-large)
       - Best for more comprehensive semantic searches, capturing nuances that might be missed by a single model
       - Use for complex questions that may have multiple aspects or require a nuanced understanding
       - Example: "What are the potential impacts of recent regulatory changes on the company's long-term strategy?"
    
    4. Hybrid Search:
       - Combines keyword (text) and neural (vector) search
       - Best for questions that might benefit from both exact keyword matching and semantic understanding
       - Use only when the question clearly requires both specific term matching and contextual understanding
       - Example: "How did the acquisition of XYZ Corp in 2022 affect the company's revenue growth strategy?"
    
    Given this information, analyze the following question and determine which index or indices and which query type would be most appropriate to answer it:
    
    Question: {question}
    
    In your analysis, consider:
    1. The time frame implied by the question (annual, quarterly, or both)
    2. The depth of information required (comprehensive, recent updates, or a combination)
    3. Whether the question relates to long-term strategies, short-term developments, or both
    4. If the question requires historical context, recent trends, or a comparison between the two
    5. Whether the question is looking for exact keyword matches or semantic understanding
    6. The complexity of the question and whether it might benefit from multiple search approaches
    
    Important: Do not default to Hybrid Search unless the question explicitly requires both keyword matching and semantic understanding. Choose the most appropriate search type based on the specific needs of the question.
    
    Respond with a JSON object in the following format:
    {{
        "index": "10-K" or "10-Q" or "10-K,10-Q",
        "query": "Text Search" or "Single Vector Search" or "Multi Vector Search" or "Hybrid Search",
        "explanation": "Brief explanation of your choices"
    }}
    
    Ensure that your response is a valid JSON object and nothing else."""


    try:
        # Invoke the Bedrock model to determine the index
        response = bedrock_runtime.invoke_model(
            modelId="anthropic.claude-3-haiku-20240307-v1:0",
            contentType="application/json",
            accept="application/json",
            body=json.dumps({
                "anthropic_version": "bedrock-2023-05-31",
                "max_tokens": 200,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "text",
                                "text": prompt
                            }
                        ]
                    }
                ]
            })
        )
        
        response_body = json.loads(response['body'].read())
        logger.info(response_body)
        text = response_body['content'][0]['text']
        logger.info(text)

        # Parse the JSON response
        search_strategy = json.loads(text)

        # Validate the response structure
        if not all(key in search_strategy for key in ['index', 'query', 'explanation']):
            raise ValueError("LLM response is missing required fields")

        logger.info(f"Determined search strategy: {search_strategy}")
        return search_strategy

    except json.JSONDecodeError:
        logger.error("Failed to parse LLM response as JSON")
        raise
    except ValueError as e:
        logger.error(f"Invalid AI response structure: {e}")
        raise


def call_claude(question, index_name, relevant_content):
    """Generate an answer using Claude based on the question and relevant content."""
    prompt = f"""You are an expert financial advisor analyzing a company's performance based on their {index_name} filing. Your task is to provide a comprehensive and insightful analysis in response to the following question:

    Question: {question}
    
    Use the following relevant content from the {index_name} filing to inform your response:
    
    {relevant_content}
    
    In your analysis, please:
    
    1. Directly address the user's question with specific information from the provided content.
    2. Identify and explain key financial metrics relevant to the question, such as revenue, net income, EPS, or any industry-specific KPIs mentioned in the filing.
    3. Highlight any significant trends or changes in the company's performance, comparing current data to previous periods if available.
    4. Provide context on how these metrics and trends compare to industry standards or competitors, if such information is available.
    5. Discuss any notable risks, challenges, or opportunities mentioned in the filing that are relevant to the question.
    6. If appropriate, offer insights on the potential implications of this information for investors or the company's future prospects.
    7. Use financial terminology accurately, but also provide brief explanations of complex concepts for clarity.
    8. If the provided information is insufficient to fully answer the question, clearly state what additional information would be needed.
    
    Present your analysis in a clear, structured format, using bullet points or numbered lists where appropriate for readability. Ensure your response is balanced, considering both positive and negative aspects of the company's performance.
    
    If you're unsure about any part of your analysis, indicate this clearly and explain why. Do not make up information or speculate beyond what can be reasonably inferred from the provided content.
    
    Your response should be detailed and professional, suitable for a knowledgeable investor or financial professional."""

    try:
        # Invoke Claude to generate the answer
        response = bedrock_runtime.invoke_model(
            modelId="anthropic.claude-3-haiku-20240307-v1:0",
            body=json.dumps({
                "anthropic_version": "bedrock-2023-05-31",
                "max_tokens": 1500,
                "messages": [{"role": "user", "content": [{"type": "text", "text": prompt}]}]
            })
        )

        response_body = response['body'].read().decode('utf-8')
        logger.info("Claude response received successfully")
        return json.loads(response_body)['content'][0]['text']

    except Exception as e:
        logger.error(f"Error calling Claude: {e}")
        raise


def advanced_search(index, search_text, search_strategy):
    """Perform a search on OpenSearch based on the determined search strategy."""
    try:
        # Retrieve necessary parameters from SSM
        gte_model_id = get_ssm_parameter(f"{ssm_prefix}/opensearch/gte-large-endpoint-model-id")
        bge_model_id = get_ssm_parameter(f"{ssm_prefix}/opensearch/bge-large-endpoint-model-id")
        rerank_model_id = get_ssm_parameter(f"{ssm_prefix}/opensearch/rerank-multilingual-v2-endpoint-model-id")
        logger.info(f"GTE Model ID {gte_model_id}")
        logger.info(f"BGE Model ID {bge_model_id}")
        logger.info(f"Reranking Model ID {rerank_model_id}")

        # Base query structure
        query = {
            "_source": {"excludes": ["content_vector_gte_large", "content_vector_bge_large", "metadata_fields"]},
            "size": 20,
            "ext": {
                "rerank": {
                    "query_context": {
                        "query_text": search_text
                    }
                }
            }
        }

        # Adjust query based on search strategy
        if search_strategy['query'] == "Text Search":
            query["query"] = {"match": {"content_text": search_text}}
        elif search_strategy['query'] == "Single Vector Search":
            query["query"] = {
                "neural": {
                    "content_vector_gte_large": {
                        "query_text": search_text,
                        "model_id": gte_model_id,
                        "k": 5
                    }
                }
            }
        elif search_strategy['query'] == "Multi Vector Search":
            query["query"] = {
                "bool": {
                    "must": [
                        {"neural": {"content_vector_gte_large": {"query_text": search_text, "k": 5, "model_id": gte_model_id}}},
                        {"neural": {"content_vector_bge_large": {"query_text": search_text, "k": 5, "model_id": bge_model_id}}}
                    ]
                }
            }
        elif search_strategy['query'] == "Hybrid Search":
            query["query"] = {
                "hybrid": {
                    "queries": [
                        {"match": {"content_text": {"query": search_text}}},
                        {"neural": {"content_vector_gte_large": {"query_text": search_text, "k": 5, "model_id": gte_model_id}}},
                        {"neural": {"content_vector_bge_large": {"query_text": search_text, "k": 5, "model_id": bge_model_id}}}
                    ]
                }
            }
            query["search_pipeline"] = {
                "phase_results_processors": [
                    {
                        "normalization-processor": {
                            "normalization": {"technique": "l2"},
                            "combination": {"technique": "arithmetic_mean", "parameters": {"weights": [0.2, 0.4, 0.4]}}
                        }
                    }
                ]
            }

        # Add reranking for all query types
        query["search_pipeline"] = query.get("search_pipeline", {})
        query["search_pipeline"]["response_processors"] = [
            {
                "rerank": {
                    "ml_opensearch": {
                        "model_id": rerank_model_id
                    },
                    "context": {
                        "document_fields": ["content_text"]
                    }
                }
            }
        ]

        # Perform the search request
        url = f"https://{endpoint}/{index}/_search"
        logger.info(f"Search URL: {url}")
        logger.info("Performing search query")

        headers = {"Content-Type": "application/json"}
        # suggested fix, add a timeout parameter
        response = requests.get(url, auth=auth, headers=headers, json=query, timeout=59)
        logger.info(f"OpenSearch response status code: {response.status_code}")
        response.raise_for_status()

        return {
            'statusCode': 200,
            'body': response.json()
        }
    except requests.RequestException as e:
        logger.error(f"OpenSearch request failed: {e}")
        return {
            'statusCode': response.status_code if response else 500,
            'body': {'error': str(e)}
        }

# ---------------------------- Lambda Handlers ---------------------------- #

def options_handler(event, context):
    """Handle CORS preflight OPTIONS requests."""
    logger.debug("Handling HTTP OPTIONS request.")
    return {
        'statusCode': 200,
        'headers': cors_headers(),
        'body': ''
    }

def intelligent_search_handler(event, context):
    """Main handler for Intelligent RAG (Retrieve-Answer-Generate) text processing."""
    logger.info(json.dumps(event))

    try:
        # Parse the request body
        body = json.loads(event.get("body", "{}")) if isinstance(event.get("body"), str) else event.get("body", {})
        logger.debug(f"Parsed request body: {body}")

        question = body.get("question")
        if not question:
            raise ValueError("Missing 'question' in request body")

        # Step 1: Determine the appropriate OpenSearch index
        search_strategy = determine_search_strategy(question)
        index = search_strategy.get('index').lower()

        # Step 2: Perform a search
        search_response = advanced_search(index=index, search_text=question, search_strategy=search_strategy)
        hits = search_response['body'].get('hits', {}).get('hits', [])
        if not hits:
            logger.info("No relevant content found for the question.")
            return {
                'statusCode': 200,
                'headers': cors_headers(),
                'body': json.dumps({'answer': "No relevant information found to answer the question."})
            }

        # Step 3: Extract relevant content from the search hits
        relevant_content = " ".join(hit['_source'].get('content_text', '') for hit in hits)
        logger.info(f"Extracted relevant content (truncated): {relevant_content[:100]}...")

        # Step 4: Generate an answer using Claude
        claude_answer = call_claude(question, index, relevant_content)
        logger.info(f"Claude answer: {claude_answer[:100]}")

        # Step 5: Return the generated answer
        return {
            'statusCode': 200,
            'headers': cors_headers(),
            'body': json.dumps({'answer': claude_answer, "index_name": index, "relevant_content": hits, "search_strategy": search_strategy})
        }

    except json.JSONDecodeError:
        logger.error("Invalid JSON in request body.")
        return {
            'statusCode': 400,
            'headers': cors_headers(),
            'body': json.dumps({'error': "Invalid JSON in request body."})
        }

    except Exception as e:
        logger.error(f"Unhandled exception in Intelligent RAG handler: {e}")
        return {
            'statusCode': 500,
            'headers': cors_headers(),
            'body': json.dumps({'error': str(e)})
        }