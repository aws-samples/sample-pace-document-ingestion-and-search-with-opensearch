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
import json
import logging
from langchain_community.document_loaders import TextLoader
from langchain.text_splitter import TokenTextSplitter
from langchain.text_splitter import RecursiveCharacterTextSplitter
from opensearchpy import OpenSearch, RequestsHttpConnection, AWSV4SignerAuth
import datetime
import psutil
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential
from opensearchpy.helpers import bulk
import urllib


# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Creating S3 client
s3 = boto3.client("s3")
sagemaker_runtime_client = boto3.client("sagemaker-runtime")

# Get environment variables
endpoint = os.environ["OPENSEARCH_ENDPOINT"]
region = os.environ["ENDPOINT_REGION"]
embedding_endpoint_dictionary = json.loads(os.environ["EMBEDDING_ENDPOINT_DICTIONARY"])
max_batch = int(os.environ["MAX_ENDPOINT_BATCH"])
port = 443
content_type = "application/json"

# Get AWS credentials
credentials = boto3.Session().get_credentials()
service = 'es'
auth = AWSV4SignerAuth(credentials, region, service)

# Creating Opensearch Client
try:
    opensearch = OpenSearch(
        hosts=[{"host": endpoint, "port": int(port)}],
        http_auth=auth,
        use_ssl=True,
        verify_certs=True,
        connection_class=RequestsHttpConnection,
        timeout=300,
    )
except Exception as e:
    logger.error(f"Error creating OpenSearch client: {e}")
    raise

# Define Hyper Parameters
chunk_size = 200
chunk_size_recursive = 29355
chunk_overlap = 100


def loading_file(bucket_name, object_key):
    filename = object_key.split('/')[-1]
    local_file_name = f'/tmp/{filename}' # nosec B108 Save to use tmp file, since there no sensible or customer data being uploaded
    logger.info(f"Downloading {urllib.parse.quote(object_key)} from bucket {urllib.parse.quote(bucket_name)} to {urllib.parse.quote(local_file_name)}")
    

    try:
        # Download the file to the local file name in /tmp directory
        s3.download_file(bucket_name, object_key, local_file_name)
    except Exception as e:
        logger.error(f"Error downloading file from S3: {e}")
        raise

    try:
        loader = TextLoader(local_file_name)
        content = loader.load()
    except Exception as e:
        logger.error(f"Error loading content from file: {e}")
        raise

    return content


def reading_metadata(bucket_name, object_key):
    # Modify the object key to point to the metadata file
    metadata_key = object_key.replace('content', 'metadata').replace('.txt', '.json')
    
    try:
        # Attempt to retrieve the metadata file from S3
        metadata_content = s3.get_object(Bucket=bucket_name, Key=metadata_key)['Body'].read()
        # Parse the metadata content as JSON
        metadata = json.loads(metadata_content)
        logger.info(f"Loaded metadata for {metadata_key}")
        return metadata

    except s3.exceptions.NoSuchKey as e:
        # Handle the case where the metadata file does not exist in S3
        logger.warning(f"Metadata file {urllib.parse.quote(metadata_key)} not found in bucket {urllib.parse.quote(bucket_name)}: {e}")
        return None

    except json.JSONDecodeError as e:
        # Handle errors related to JSON decoding
        logger.error(f"Error decoding JSON from metadata file {metadata_key}: {e}")
        return None

    except Exception as e:
        # Catch-all for other exceptions
        logger.error(f"Error retrieving or processing metadata file {metadata_key}: {e}")
        return None

def token_chunking(content):
    logger.info("Splitting document into chunks")
    text_splitter = TokenTextSplitter(chunk_size=chunk_size, chunk_overlap=chunk_overlap)
    chunks = text_splitter.split_text(content)
    return chunks


def recursive_chunking(content):
    logger.info("Splitting document into chunks")
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=chunk_size_recursive, chunk_overlap=chunk_overlap)
    chunks = text_splitter.split_text(content)
    return chunks


# Define the retry condition
retry_condition = retry_if_exception_type(Exception)

# Define the stop condition
stop_condition = stop_after_attempt(5)

# Define the wait strategy for exponential backoff
wait_strategy = wait_exponential(multiplier=1, min=2, max=60)

@retry(retry=retry_condition, wait=wait_strategy, stop=stop_condition)
def get_embedding(chunk_list):
    result = []
    for chunk in chunk_list:
        result.append({
            'content': chunk
        })
    for model_id, endpoint_name in embedding_endpoint_dictionary.items():
        for i in range(0, len(chunk_list), max_batch):
            try:
                batch = chunk_list[i:i + max_batch]
            except:
                batch = chunk_list[i:]

            for text in batch:
                data = [text]
                json_data = json.dumps(data)

                try:
                    response = sagemaker_runtime_client.invoke_endpoint(
                        EndpointName=endpoint_name,
                        ContentType=content_type,
                        Body=json_data,
                    )

                    if response["ResponseMetadata"]["HTTPStatusCode"] != 200:
                        logger.error(f"Error invoking endpoint {endpoint_name}: {response}")
                        raise RuntimeError(f"Error invoking endpoint {endpoint_name}")

                    embeddings = json.loads(response["Body"].read().decode("utf-8"))
                    result[i + batch.index(text)][model_id] = embeddings
                except Exception as e:
                    logger.info(f"Error invoking endpoint {endpoint_name}: {e}")
                    raise

    return result


def index_document(index_name, embeddings, object_key, metadata=None):
    file_name = object_key.split('/')[-1]
    file_base_name = file_name.split('.')[0]
    clean_file_base_name = file_base_name.replace('content', '')
    logger.info(f"Indexing content and vector-embedding into OpenSearch index {index_name} for file {file_name}")
    print("LEN CHUNKS in index_document ", len(embeddings))
    documents = []
    # Create a document for each chunk of content and vector-embedding
    for i, embeddings_dictionary in enumerate(embeddings):
        document = {
            '_op_type': 'index',
            # '_index': index_name,
            'file_name': clean_file_base_name,
            'chunk_id': i,
            'content_text': embeddings_dictionary['content'],
        }
        for model_id, endpoint_name in embedding_endpoint_dictionary.items():
            vector_embedding = embeddings_dictionary[model_id][0]
            # logger.info(f"Data type of vector embedding for {model_id}: {type(vector_embedding)}")
            document[f'content_vector_{"_".join(model_id.split("/")[-1].split("-")[:2])}'] = vector_embedding


        # Process and add metadata fields to the document
        # amazonq-ignore-next-line
        if metadata and "fields" in metadata:
            metadata_fields = {}
            for field in metadata["fields"]:
                if 'name' in field:
                    if 'value' in field:
                        metadata_fields[field['name']] = field['value']
                    elif 'values' in field:  # Handle list of values
                        metadata_fields[field['name']] = field['values']
                    else:
                        logger.warning(f"Field missing 'value' or 'values': {field}")
                else:
                    logger.warning(f"Field missing 'name': {field}")

            document['metadata_fields'] = metadata_fields
        # Add the document to the list of documents to be indexed
        documents.append(document)

    logger.info(f"Complete document to be indexed: {len(documents)}")

    try:
        logger.info(f"Indexing document into OpenSearch index {index_name}")
        # Bulk index the documents into the OpenSearch index
        success, failed = bulk(opensearch, documents, index=index_name)
        logger.info(f'Indexed {success} documents successfully.')
        if failed:
            logger.warning(f'Failed to index {len(failed)} documents.')
            retry_documents = []
            for item in failed:
                logger.error(f'Failed to index document: {item}')
                retry_documents.append(item)
            
            # Retry failed documents
            if retry_documents:
                logger.info(f"Retrying {len(retry_documents)} failed documents")
                retry_success, retry_failed = bulk(opensearch, retry_documents, index=index_name)
                logger.info(f'Retry: Indexed {retry_success} documents successfully.')
                if retry_failed:
                    logger.error(f'Retry: Failed to index {len(retry_failed)} documents after retry.')
    except Exception as e:
        logger.error(f"Error indexing document: {e}")


def lambda_handler(event, context):

    # Get CPU information
    cpu_count = psutil.cpu_count()
    cpu_count_logical = psutil.cpu_count(logical=True)

    print(f"Number of physical CPUs: {cpu_count}")
    print(f"Number of logical CPUs (vCPUs): {cpu_count_logical}")

    start_time_all = datetime.datetime.now()

    logger.info(f"Received event: {event}")

    # Parse the SQS event
    batch_item_failures = []
    sqs_batch_response = {}

    records = event['Records']
    for record in records:
        try:
            # Parse the S3 event from the SQS message
            body = json.loads(record['body'])
            if 'Records' in body and len(body['Records']) > 0:
                s3_event = body['Records'][0].get('s3')
                if s3_event:
                    bucket_name = s3_event['bucket']['name']
                    object_key = s3_event['object']['key']

                    # Check if the file is not a .json file
                    if not object_key.lower().endswith('.json'):
                        # Process the file
                        logger.info(f"Processing file: {urllib.parse.quote(object_key)}")

                        # Derive the content file name and metadata file name
                        content_file_name = object_key
                        base_name, _ = os.path.splitext(object_key)
                        metadata_file_name = base_name.replace('content', 'metadata') + '.json'
                        logger.info(f"Metadata file name: {metadata_file_name}")

                        index_name = object_key.split('/')[0].lower()
                        logger.info(f"Index name: {index_name}")

                        # Load metadata
                        metadata = reading_metadata(bucket_name, metadata_file_name)

                        # Load content file
                        start_time = datetime.datetime.now()
                        text = loading_file(bucket_name, content_file_name)
                        end_time = datetime.datetime.now()
                        logger.info(f"TOTAL TIME TO LOAD FILE: {(end_time - start_time).total_seconds()} seconds")
                        content = text[0].page_content
                        logger.info(f"Length of page content: {len(content)}")

                        # Chunk content
                        start_time = datetime.datetime.now()
                        chunks = token_chunking(content)
                        end_time = datetime.datetime.now()
                        logger.info(f'Chunking file into {len(chunks)} chunks')
                        logger.info(f"TOTAL TIME TO CHUNK FILE: {(end_time - start_time).total_seconds()} seconds")

                        # Get embeddings
                        start_time = datetime.datetime.now()
                        embeddings_result = get_embedding(chunks)
                        end_time = datetime.datetime.now()
                        logger.info(f"TOTAL EMBEDDING TIME: {(end_time - start_time).total_seconds()} seconds")

                        # Upload to OpenSearch
                        logger.info("Upload to OS")
                        start_time = datetime.datetime.now()
                        index_document(index_name, embeddings_result, object_key, metadata)
                        end_time = datetime.datetime.now()
                        logger.info(f"TOTAL OS UPLOAD TIME: {(end_time - start_time).total_seconds()} seconds")

                        end_time_all = datetime.datetime.now()
                        logger.info(f"Total processing time: {(end_time_all - start_time_all).total_seconds()} seconds")

                    else:
                        logger.info(f"Skipping .json file: {urllib.parse.quote(object_key)}")

        except Exception as e:
            logger.error(f"Error processing record {urllib.parse.quote(record['messageId'])}: {str(e)}")
            batch_item_failures.append({"itemIdentifier": record['messageId']})
            
    sqs_batch_response["batchItemFailures"] = batch_item_failures
    return sqs_batch_response
