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
import magic
import urllib.parse
from bs4 import BeautifulSoup
from defusedxml import ElementTree as ET

# Set up AWS clients
s3 = boto3.client("s3")

# Get environment variables
destination_bucket_name = os.environ["TEXT_BUCKET"] 

def process_html_file(file_path):
    with open(file_path, 'r', encoding='utf-8') as f:
        html = f.read()
    soup = BeautifulSoup(html, 'html.parser')
    return soup.get_text()

def process_xml_file(file_path):
    tree = ET.parse(file_path)
    root = tree.getroot()
    return ET.tostring(root, method='text', encoding='utf-8').decode('utf-8')

def upload_text_to_s3(bucket_name, folder_name, file_name, text):
    text_object_key = f"{folder_name}/{file_name}.txt"

    # Upload the text object
    s3.put_object(
        Bucket=bucket_name,
        Key=text_object_key,
        Body=text.encode('utf-8')
    )
    print(f"Extracted text uploaded to s3://{bucket_name}/{text_object_key}")

def lambda_handler(event, context):
    print(event)

    # Load document locally
    s3_records = event['Records']
    for record in s3_records:
        source_bucket_name = record['s3']['bucket']['name']
        source_object_key = urllib.parse.unquote_plus(record['s3']['object']['key'])

        # Split the object key to get the folder name and the file name
        object_full_name = source_object_key.split("/")
        folder_name = object_full_name[0]
        file_name = object_full_name[-1]

        local_file_name = '/tmp/' + file_name # nosec B108 Save to use tmp file, since there no sensible or customer data being uploaded

        # Download the file from S3
        s3.download_file(source_bucket_name, source_object_key, local_file_name)

        # Determine file type
        file_type_mime = magic.from_file(local_file_name, mime=True)

        if file_type_mime in ['text/html', 'text/xml']:
            # Process and convert to text
            if file_type_mime == 'text/html':
                text_content = process_html_file(local_file_name)
            elif file_type_mime == 'text/xml':
                text_content = process_xml_file(local_file_name)

            # Upload the processed text to S3
            upload_text_to_s3(destination_bucket_name, folder_name, file_name, text_content)

        elif file_type_mime in ['text/plain', 'application/json']:
            # Directly upload the file to the destination bucket without reading/modifying
            destination_object_key = f"{folder_name}/{file_name}"
            s3.upload_file(local_file_name, destination_bucket_name, destination_object_key)
            print(f"File uploaded directly to s3://{destination_bucket_name}/{destination_object_key}")

        else:
            print(f"Unsupported file type: {file_type_mime}")
