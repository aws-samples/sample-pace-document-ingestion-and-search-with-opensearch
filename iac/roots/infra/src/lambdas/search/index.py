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
from opensearchpy import OpenSearch, RequestsHttpConnection, AWSV4SignerAuth
import json
import requests

# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Global Variables
endpoint = os.environ["OPENSEARCH_ENDPOINT"]
region = os.environ["ENDPOINT_REGION"]
ssmPrefix = os.environ["SSM_PREFIX"]
port = 443
credentials = boto3.Session().get_credentials()
service = 'es'
auth = AWSV4SignerAuth(credentials, region, service)
headers = {"Content-Type": "application/json"}
cors_headers_template = {
    'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,HEAD,PUT,DELETE,PATCH'
}

# Creating clients once
s3_client = boto3.client("s3")
ssm_client = boto3.client('ssm', region_name=region)
opensearch = OpenSearch(
    hosts=[{"host": endpoint, "port": port}],
    http_auth=auth,
    use_ssl=True,
    verify_certs=True,
    connection_class=RequestsHttpConnection,
    timeout=300,
    max_retries=3,
    pool_maxsize=10  # Customize the pool size
)

# Utility to get SSM parameter
def get_ssm_parameter(parameter_name):
    try:
        response = ssm_client.get_parameter(Name=parameter_name, WithDecryption=True)
        return response['Parameter']['Value']
    except Exception as e:
        logger.error(f"Error retrieving SSM parameter {parameter_name}: {str(e)}")
        raise

gte_model_id = get_ssm_parameter(f"{ssmPrefix}/opensearch/gte-large-endpoint-model-id")
bge_model_id = get_ssm_parameter(f"{ssmPrefix}/opensearch/bge-large-endpoint-model-id")
rerank_model_id = get_ssm_parameter(f"{ssmPrefix}/opensearch/rerank-multilingual-v2-endpoint-model-id")
rerank_pipeline_name = get_ssm_parameter(f"{ssmPrefix}/opensearch/rerank-pipeline-name")
search_pipeline_name = get_ssm_parameter(f"{ssmPrefix}/opensearch/search-pipeline-name")


# CORS Headers utility
def cors_headers():
    return cors_headers_template

# Simplified SSM and handler setup
def options(event, context):
    return {'statusCode': 200, 'headers': cors_headers(), 'body': json.dumps('')}

# List OpenSearch indices
def list_indices_handler(event, context):
    try:
        indices_list = opensearch.cat.indices(format="json")
        return {'statusCode': 200, 'headers': cors_headers(), 'body': json.dumps({'results': indices_list})}
    except Exception as e:
        return error_response(f"Error retrieving indices: {str(e)}")

# Error response
def error_response(message):
    logger.error(message)
    return {'statusCode': 500, 'headers': cors_headers(), 'body': json.dumps({'error': message})}

# Reusable filter response function
def filter_response(response):
    def remove_fields(obj):
        if isinstance(obj, dict):
            return {k: remove_fields(v) for k, v in obj.items() if k not in ['content_vector_bge_large', 'content_vector_gte_large', 'metadata_fields']}
        elif isinstance(obj, list):
            return [remove_fields(item) for item in obj]
        return obj
    return remove_fields(response)

# Scroll handler
def scroll_handler(event, context):
    try:
        body = json.loads(event["body"])
        scroll_id = body["scroll_id"]
        scroll = body["scroll"]
        response = opensearch.scroll(scroll_id=scroll_id, scroll=scroll)
        return {'statusCode': 200, 'headers': cors_headers(), 'body': json.dumps({'results': response})}
    except Exception as e:
        return error_response(f"Error during scroll: {str(e)}")

def parse_event_body(event):
    """Helper function to parse the body from an event."""
    if 'body' not in event:
        logger.error("No body found in the event")
        return None, {
            'statusCode': 400,
            'headers': cors_headers(),
            'body': json.dumps({"error": "Bad user input, missing body in the request"})
        }

    try:
        body = json.loads(event['body'])
        return body, None
    except json.JSONDecodeError:
        logger.error("Failed to parse event body as JSON")
        return None, {
            'statusCode': 400,
            'headers': cors_headers(),
            'body': json.dumps({"error": "Invalid JSON in request body"})
        }

def query_opensearch(query, index, exclude_vectors=True, rerank_results=False, search_text=''):
    """Helper function to query OpenSearch."""
    if exclude_vectors:
        query["_source"] = {
            "excludes": ["content_vector_gte_large", "content_vector_bge_large", "metadata_fields"]
        }
    url = f"https://{endpoint}/{index}/_search"

    if rerank_results:
        query["ext"] = {
            "rerank": {
                "query_context": {
                    "query_text": search_text
                }
            }
        }
        url = f"https://{endpoint}/{index}/_search?search_pipeline={rerank_pipeline_name}"

    try:
        logger.info(f"URL: {url}")
        logger.info(f"Query: {query}")
        # suggested fix, add a timeout parameter
        response = requests.get(url, auth=auth, headers=headers, json=query, timeout=59)
        response.raise_for_status()
        response_json = response.json()
        logger.info(response_json)
        return filter_response(response_json), None
    except requests.exceptions.RequestException as e:
        logger.error(f"Error querying OpenSearch: {str(e)}")
        return None, {
            'statusCode': 500,
            'headers': cors_headers(),
            'body': json.dumps({"error": f"Error querying OpenSearch: {str(e)}"})
        }

def simple_text_search_handler(event, lambda_context):
    logger.info(f"Received event: {json.dumps(event)}")
    body, error_response = parse_event_body(event)
    if error_response:
        return error_response

    index = body.get('index')
    search_text = body.get('search_text')
    rerank_result = body.get('rerank_result', 'false').lower() == 'true'
    logger.info(f"Rerank Result: {rerank_result}")

    query = {
        "size": 10,
        "query": {
            "match": {
                "content_text": search_text
            }
        }
    }

    response, error_response = query_opensearch(query, index, rerank_results=rerank_result, search_text=search_text)
    if error_response:
        return error_response

    return {
        'statusCode': 200,
        'headers': cors_headers(),
        'body': json.dumps(response)
    }

def single_vector_handler(event, lambda_context):
    logger.info(f"Received event: {json.dumps(event)}")
    body, error_response = parse_event_body(event)
    if error_response:
        return error_response

    index = body.get('index')
    search_text = body.get('search_text')
    rerank_result = body.get('rerank_result', 'false').lower() == 'true'
    logger.info(f"Rerank Result: {rerank_result}")

    query = {
        "size": 5,
        "query": {
            "neural": {
                "content_vector_gte_large": {
                    "query_text": search_text,
                    "model_id": gte_model_id,
                    "k": 5
                }
            }
        }
    }

    response, error_response = query_opensearch(query, index, rerank_results=rerank_result, search_text=search_text)
    if error_response:
        return error_response

    return {
        'statusCode': 200,
        'headers': cors_headers(),
        'body': json.dumps(response)
    }

def m_vector_search_handler(event, lambda_context):
    logger.info(f"Received event: {json.dumps(event)}")
    body, error_response = parse_event_body(event)
    if error_response:
        return error_response

    index = body.get('index')
    search_text = body.get('search_text')
    rerank_result = body.get('rerank_result', 'false').lower() == 'true'
    logger.info(f"Rerank Result: {rerank_result}")

    query = {
        "size": 5,
        "query": {
            "bool": {
                "must": [
                    {
                        "neural": {
                            "content_vector_gte_large": {
                                "query_text": search_text,
                                "k": 5,
                                "model_id": gte_model_id,
                            }
                        }
                    },
                    {
                        "neural": {
                            "content_vector_bge_large": {
                                "query_text": search_text,
                                "k": 5,
                                "model_id": bge_model_id,
                            }
                        }
                    }
                ]
            }
        }
    }

    response, error_response = query_opensearch(query, index, rerank_results=rerank_result, search_text=search_text)
    if error_response:
        return error_response

    return {
        'statusCode': 200,
        'headers': cors_headers(),
        'body': json.dumps(response)
    }

def hybrid_search_handler(event, lambda_context):
    logger.info(f"Received event: {json.dumps(event)}")
    body, error_response = parse_event_body(event)
    if error_response:
        return error_response

    index = body.get('index')
    search_text = body.get('search_text')
    rerank_result = body.get('rerank_result', 'false').lower() == 'true'
    logger.info(f"Rerank Result: {rerank_result}")

    query = {
        "size": 5,
        "query": {
            "hybrid": {
                "queries": [
                    {
                        "match": {
                            "content_text": {
                                "query": search_text
                            }
                        }
                    },
                    {
                        "neural": {
                            "content_vector_gte_large": {
                                "query_text": search_text,
                                "k": 5,
                                "model_id": gte_model_id,
                            }
                        }
                    },
                    {
                        "neural": {
                            "content_vector_bge_large": {
                                "query_text": search_text,
                                "k": 5,
                                "model_id": bge_model_id,
                            }
                        }
                    }
                ]
            }
        }
    }

    response, error_response = query_opensearch(query, index, rerank_results=rerank_result, search_text=search_text)
    if error_response:
        return error_response

    return {
        'statusCode': 200,
        'headers': cors_headers(),
        'body': json.dumps(response)
    }
