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
import datetime
import io
import logging
from langchain.text_splitter import TokenTextSplitter, RecursiveCharacterTextSplitter
import psutil
import concurrent.futures
from boto3.s3.transfer import TransferConfig
import sys
import json
import os
import magic
from bs4 import BeautifulSoup
from defusedxml import ElementTree as ET
import tenacity
from tenacity import retry, wait_exponential, stop_after_attempt

# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Creating S3 client
s3 = boto3.client("s3")
sagemaker_runtime_client = boto3.client("sagemaker-runtime")

# Get environment variables
region = os.environ["ENDPOINT_REGION"]
embedding_endpoint_dictionary = json.loads(os.environ["EMBEDDING_ENDPOINT_DICTIONARY"])
max_batch = int(os.environ["MAX_ENDPOINT_BATCH"])
json_files_bucket = os.environ["JSON_FILES_BUCKET"]
port = 443

# Define Hyper Parameters
chunk_size = 200
chunk_size_recursive = 29355
chunk_overlap = 100


def get_bedrock_client():
    region_name = region
    endpoint_url = f"https://bedrock-runtime.{region_name}.amazonaws.com"
    return boto3.client(
        "bedrock-runtime",
        region_name=region_name,
        endpoint_url=endpoint_url
    )


def process_html_file(file_path):
    with open(file_path, 'r', encoding='utf-8') as f:
        html = f.read()
    soup = BeautifulSoup(html, 'html.parser')
    return soup.get_text()


def process_xml_file(file_path):
    tree = ET.parse(file_path)
    root = tree.getroot()
    return ET.tostring(root, method='text', encoding='utf-8').decode('utf-8')


def reading_metadata(bucket_name, object_key):
    try:
        metadata_content = s3.get_object(Bucket=bucket_name, Key=object_key)['Body'].read()
        metadata = json.loads(metadata_content)
        print(f"Loaded metadata for {object_key}")
        return metadata
    except Exception as e:
        logger.error(f"Error loading metadata from {object_key} in bucket {bucket_name}: {e}")
        return None


def token_chunking(content):
    print("Splitting document into chunks")
    text_splitter = TokenTextSplitter(chunk_size=chunk_size, chunk_overlap=chunk_overlap)
    chunks = text_splitter.split_text(content)
    return chunks


def recursive_chunking(content):
    print("Splitting document into chunks")
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=chunk_size_recursive, chunk_overlap=chunk_overlap)
    chunks = text_splitter.split_text(content)
    return chunks

# Define the retry conditions
retry_conditions = (
    tenacity.retry_if_exception_type(Exception),  
    stop_after_attempt(5)  
)

# Define the wait strategy for exponential backoff
wait_strategy = wait_exponential(
    multiplier=1,  
    min=2,  
    max=60  
)

@retry(*retry_conditions, wait=wait_strategy)
def get_embedding(chunk_list):
    result = []
    print("LEN CHUNKS in get_embedding ", len(chunk_list))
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

                response = sagemaker_runtime_client.invoke_endpoint(
                    EndpointName=endpoint_name,
                    ContentType="application/json",
                    Body=json_data,
                )

                embeddings = json.loads(response["Body"].read().decode("utf-8"))
                result[i + batch.index(text)][model_id] = embeddings
    return result


def upload_file_to_s3(file_obj, bucket_name, key, config):
    s3_resource = boto3.resource('s3')
    s3_resource.meta.client.upload_fileobj(file_obj, bucket_name, key, Config=config)


def opensearch_document(folder_name, index_name, embeddings, object_key, metadata=None):
    file_name = object_key.split('/')[-1]
    file_base_name = file_name.split('.')[0]
    clean_file_base_name = file_base_name.replace('content', '')
    print(f"Indexing content and vector-embedding into OpenSearch index {index_name} for file {file_name}")
    print("TOTAL NUMBER OF CHUNKS ", len(embeddings))

    documents = []

    # Create a document for each chunk of content and vector-embedding
    for i, embeddings_dictionary in enumerate(embeddings):
        document = {
            'file_name': clean_file_base_name,
            'chunk_id': i,
            'content_text': embeddings_dictionary['content'],
        }
        for model_id, endpoint_name in embedding_endpoint_dictionary.items():
            document[f'content_vector_{"_".join(model_id.split("/")[-1].split("-")[:2])}'] = embeddings_dictionary[model_id]

        # Process and add metadata fields to the document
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

    print(f"Complete documents to be indexed: {len(documents)}")

    try:
        start_time_big_file = datetime.datetime.now()
        timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        custom_file_name = f"{clean_file_base_name}_{timestamp}.json"
        s3_bucket = dump_bucket
        s3_key = f"{folder_name}/{custom_file_name}"

        MB = 1024 * 1024

        # Create a file-like object from the JSON data
        file_obj = io.BytesIO(json.dumps(documents).encode('utf-8'))

        # Set the desired multipart threshold and chunk size
        config = TransferConfig(multipart_threshold=1 * MB, multipart_chunksize=1 * MB)

        # Get the number of vCPUs available
        vcpus = psutil.cpu_count(logical=True)

        # Create a thread pool with the number of vCPUs
        with concurrent.futures.ThreadPoolExecutor(max_workers=vcpus) as executor:
            # Submit the upload task to the thread pool
            future = executor.submit(upload_file_to_s3, file_obj, s3_bucket, s3_key, config)
            # Wait for the upload to complete
            future.result()

        end_time_big_file = datetime.datetime.now()
        print(f"Total time to upload the big file into S3: {end_time_big_file - start_time_big_file}")

    except Exception as e:
        logger.error(f"Error indexing document: {e}")


def process_file(bucket_name, object_key, folder_name, metadata):
    object_full_name = object_key.split("/")
    file_name = object_full_name[-1]

    # Skip processing if the file is a metadata JSON file
    if file_name.endswith('.json'):
        print(f"Skipping processing for metadata file: {file_name}")
        return

    local_file_name = '/tmp/' + file_name # nosec B108 Save to use tmp file, since there no sensible or customer data being uploaded

    # Download the file from S3
    print("Downloading file from S3")
    s3.download_file(bucket_name, object_key, local_file_name)

    # Determine file type
    print("Determining file type")
    file_type_mime = magic.from_file(local_file_name, mime=True)

    text_content = ""

    if file_type_mime in ['text/html', 'text/xml']:
        # Process and convert to text
        if file_type_mime == 'text/html':
            text_content = process_html_file(local_file_name)
        elif file_type_mime == 'text/xml':
            text_content = process_xml_file(local_file_name)
    elif file_type_mime == 'text/plain':
        # Read and process text file
        with open(local_file_name, 'r', encode='utf-8') as txt_file:
            text_content = txt_file.read()

    index_name = object_key.split('/')[0].lower()

    text = text_content
    content = text
    print(f"Length of page content: {len(content)}")
    start_time = datetime.datetime.now()
    chunks = token_chunking(content)
    end_time = datetime.datetime.now()
    print(f'Chunking file into {len(chunks)} chunks')
    print(f"TOTAL TIME FOR CHUNKING:  {(end_time - start_time).total_seconds()} SECONDS")

    start_time = datetime.datetime.now()
    embeddings_result = get_embedding(chunks)
    end_time = datetime.datetime.now()
    print(f"TOTAL EMBEDDING TIME: {(end_time - start_time).total_seconds()} SECONDS")

    print("Upload to S3")
    opensearch_document(folder_name, index_name, embeddings_result, object_key, metadata)

    end_time = datetime.datetime.now()
    print(f"Total processing time: {(end_time - start_time).total_seconds()} seconds")


def main(event):
    start_time = datetime.datetime.now()
    event_payload = json.loads(event)
    print(event_payload)

    # Extract the event name, bucket name, and object key from the event payload
    bucket_name = event_payload['bucketName']
    object_key = event_payload['objectKey']

    if object_key.endswith('.json'):
        print(f"Skipping processing for JSON file: {object_key}")
        return

    folder_name = object_key.split('/')[0]

    base_name, _ = os.path.splitext(object_key)
    metadata_file_name = base_name.replace('content', 'metadata')

    metadata = reading_metadata(bucket_name, metadata_file_name)

    print(f"Processing object: {object_key}")
    process_file(bucket_name, object_key, folder_name, metadata)

    end_time = datetime.datetime.now()
    print(f"TOTAL TIME TO PROCESS FILE:  {(end_time - start_time).total_seconds()} SECONDS")


if __name__ == "__main__":
    event = sys.argv[1] 
    main(event)