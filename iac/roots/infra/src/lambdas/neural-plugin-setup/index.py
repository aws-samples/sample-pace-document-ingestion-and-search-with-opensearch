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
import json
import os
import boto3
import requests
import logging
from opensearchpy import AWSV4SignerAuth
from botocore.exceptions import BotoCoreError, ClientError

# Configuration
credentials = boto3.Session().get_credentials()
service = 'es'
endpoint = os.environ["OPENSEARCH_ENDPOINT"]
sage_maker_role = os.environ["SAGE_MAKER_IAM_ROLE"]
region = os.environ["AWS_REGION"]
account_id = os.environ["AWS_ACCOUNT"]
env_name = os.environ["ENV_NAME"]
app_name = os.environ["APP_NAME"]
ssm_prefix = f"{app_name}/{env_name}"

auth = AWSV4SignerAuth(credentials, region, service)
ssm = boto3.client('ssm')
host = f"https://{endpoint}"

# Logging setup
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# CORS headers
cors_headers_template = {
    'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,HEAD,PUT,DELETE,PATCH'
}

def cors_headers():
    return cors_headers_template

def options(event, context):
    return {'statusCode': 200, 'headers': cors_headers(), 'body': json.dumps('')}

def error_response(message, status_code=500):
    logger.error(message)
    return {'statusCode': status_code, 'headers': cors_headers(), 'body': json.dumps({'error': message})}

def save_to_ssm(name, value):
    try:
        ssm.put_parameter(Name=name, Value=value, Type='String', Overwrite=True)
        logger.info(f"Saved {name} to SSM with value: {value}")
    except (BotoCoreError, ClientError) as e:
        logger.error(f"Failed to save {name} to SSM: {str(e)}")
        raise

def make_request(method, url, payload=None):
    headers = {"Content-Type": "application/json"}
    try:
        response = requests.request(method, url, auth=auth, headers=headers, json=payload)
        response.raise_for_status()
        return response
    except requests.exceptions.RequestException as e:
        logger.error(f"HTTP request failed: {str(e)}")
        raise

def register_model_group():
    try:
        payload = {
            "name": f"SageMaker model groups {app_name}-{env_name}",
            "description": "A model group to host SageMaker models"
        }
        response = make_request("POST", f"{host}/_plugins/_ml/model_groups/_register", payload)
        model_group_id = response.json().get("model_group_id")
        if not model_group_id:
            raise ValueError("Model group ID not found in response")
        save_to_ssm(f"/{ssm_prefix}/opensearch/model-group-id", model_group_id)
        return model_group_id
    except Exception as e:
        logger.error(f"Failed to register model group: {str(e)}")
        raise

def create_connector(name, description, endpoint_name):
    try:
        payload = {
            "name": f"{name}-{app_name}-{env_name}",
            "description": description,
            "version": 1,
            "protocol": "aws_sigv4",
            "credential": {"roleArn": sage_maker_role},
            "parameters": {"region": region, "service_name": "sagemaker"},
            "actions": [{
                "action_type": "predict",
                "method": "POST",
                "headers": {"Content-Type": "application/json"},
                "url": f"https://runtime.sagemaker.{region}.amazonaws.com/endpoints/{endpoint_name}/invocations",
                "request_body": "${parameters.input}",
                "pre_process_function": "connector.pre_process.default.embedding",
                "post_process_function": "connector.post_process.default.embedding"
            }]
        }
        response = make_request("POST", f"{host}/_plugins/_ml/connectors/_create", payload)
        connector_id = response.json().get("connector_id")
        if not connector_id:
            raise ValueError(f"{name} connector ID not found in response")
        save_to_ssm(f"/{ssm_prefix}/opensearch/{name}-connector-id", connector_id)
        logger.info(f"Connector {name} created successfully with ID: {connector_id}")
        return connector_id
    except Exception as e:
        logger.error(f"Failed to create connector {name}: {str(e)}")
        raise

def create_rerank_connector(name, description):
    try:
        payload = {
            "name": f"{name}-{app_name}-{env_name}",
            "description": description,
            "version": 1,
            "protocol": "aws_sigv4",
            "credential": {"roleArn": sage_maker_role},
            "parameters": {"region": region, "service_name": "sagemaker"},
            "actions": [{
                "action_type": "predict",
                "method": "POST",
                "headers": {"Content-Type": "application/json"},
                "url": f"https://runtime.sagemaker.{region}.amazonaws.com/endpoints/{name}/invocations",
                "request_body": "{ \"documents\": ${parameters.documents}, \"query\": \"${parameters.query}\", \"top_n\": ${parameters.top_n} }",
                "pre_process_function": "connector.pre_process.cohere.rerank",
                "post_process_function": "connector.post_process.cohere.rerank"
            }]
        }
        response = make_request("POST", f"{host}/_plugins/_ml/connectors/_create", payload)
        connector_id = response.json().get("connector_id")
        if not connector_id:
            raise ValueError(f"Rerank connector ID not found in response")
        save_to_ssm(f"/{ssm_prefix}/opensearch/{name}-connector-id", connector_id)
        logger.info(f"Rerank connector {name} created successfully with ID: {connector_id}")
        return connector_id
    except Exception as e:
        logger.error(f"Failed to create rerank connector {name}: {str(e)}")
        raise

def register_model(name, description, model_group_id, connector_id):
    try:
        payload = {
            "name": f"{name}-{app_name}-{env_name}",
            "function_name": "remote",
            "model_group_id": model_group_id,
            "description": description,
            "connector_id": connector_id
        }
        response = make_request("POST", f"{host}/_plugins/_ml/models/_register", payload)
        model_id = response.json().get("model_id")
        if not model_id:
            raise ValueError(f"{name} model ID not found in response")
        save_to_ssm(f"/{ssm_prefix}/opensearch/{name}-model-id", model_id)
        return model_id
    except Exception as e:
        logger.error(f"Failed to register model {name}: {str(e)}")
        raise

def deploy_model(model_id):
    try:
        payload = {"model_id": model_id}
        make_request("POST", f"{host}/_plugins/_ml/models/{model_id}/_deploy", payload)
        logger.info(f"Model {model_id} deployed successfully")
    except Exception as e:
        logger.error(f"Failed to deploy model {model_id}: {str(e)}")
        raise

def create_neural_search_pipeline(gte_model_id, bge_model_id):
    try:
        pipeline_name = f"default_vector_embedding_pipeline_{app_name}_{env_name}"
        payload = {
            "request_processors": [{
                "neural_query_enricher": {
                    "tag": pipeline_name,
                    "description": "Sets the default model ID at field levels for vector embeddings creations",
                    "neural_field_default_id": {
                        "content_vector_gte_large": gte_model_id,
                        "content_vector_bge_large": bge_model_id
                    }
                }
            }]
        }
        make_request("PUT", f"{host}/_search/pipeline/{pipeline_name}", payload)
        save_to_ssm(f"/{ssm_prefix}/opensearch/search-pipeline-name", pipeline_name)
        logger.info(f"Neural search pipeline {pipeline_name} created successfully")
    except Exception as e:
        logger.error(f"Failed to create neural search pipeline: {str(e)}")
        raise

def create_rerank_pipeline(cohere_model_id):
    try:
        pipeline_name = f"rerank_pipeline_cohere_{app_name}_{env_name}"
        payload = {
            "description": "Pipeline for reranking with Cohere Rerank model",
            "response_processors": [{
                "rerank": {
                    "ml_opensearch": {"model_id": cohere_model_id},
                    "context": {"document_fields": ["content_text"]}
                }
            }]
        }
        make_request("PUT", f"{host}/_search/pipeline/{pipeline_name}", payload)
        save_to_ssm(f"/{ssm_prefix}/opensearch/rerank-pipeline-name", pipeline_name)
        logger.info(f"Rerank pipeline {pipeline_name} created successfully")
    except Exception as e:
        logger.error(f"Failed to create rerank pipeline: {str(e)}")
        raise

def lambda_handler(event, context):
    try:
        model_group_id = register_model_group()

        bge_connector_id = create_connector("bge-large-endpoint", "Hugging face BGE model endpoint hosted on SageMaker", "bge-large-endpoint")
        gte_connector_id = create_connector("gte-large-endpoint", "Hugging face GTE model endpoint hosted on SageMaker", "gte-large-endpoint")
        cohere_rerank_connector_id = create_rerank_connector("rerank-multilingual-v2-endpoint", "Cohere rerank multilingual v2 model endpoint hosted on SageMaker")

        bge_model_id = register_model("bge-large-endpoint", "Hugging Face BGE Large model SageMaker endpoint for creating vector embedding", model_group_id, bge_connector_id)
        gte_model_id = register_model("gte-large-endpoint", "Hugging Face GTE Large model SageMaker endpoint for creating vector embedding", model_group_id, gte_connector_id)
        cohere_rerank_model_id = register_model("rerank-multilingual-v2-endpoint", "Cohere rerank multilingual v2 model endpoint hosted on SageMaker", model_group_id, cohere_rerank_connector_id)

        deploy_model(bge_model_id)
        deploy_model(gte_model_id)
        deploy_model(cohere_rerank_model_id)

        create_neural_search_pipeline(gte_model_id, bge_model_id)
        create_rerank_pipeline(cohere_rerank_model_id)

        logger.info(">>>>> All operations completed successfully <<<<<")
        return {
            'statusCode': 200,
            'headers': cors_headers(),
            'body': json.dumps({
                'model_group_id': model_group_id,
                'bge_connector_id': bge_connector_id,
                'gte_connector_id': gte_connector_id,
                'cohere_rerank_connector_id': cohere_rerank_connector_id,
                'bge_model_id': bge_model_id,
                'gte_model_id': gte_model_id,
                'cohere_rerank_model_id': cohere_rerank_model_id,
            })
        }

    except Exception as e:
        logger.error(f"Error occurred while setting up neural plugin: {str(e)}")
        return error_response(f"Error occurred while setting up neural plugin: {str(e)}")