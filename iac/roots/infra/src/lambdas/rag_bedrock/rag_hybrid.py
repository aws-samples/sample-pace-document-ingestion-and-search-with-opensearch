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
from botocore.exceptions import ClientError
from opensearchpy import OpenSearch, RequestsHttpConnection, AWSV4SignerAuth

# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize clients and constants
s3 = boto3.client("s3")
ssm = boto3.client('ssm', region_name='us-east-1')
bedrock_runtime = boto3.client("bedrock-runtime", region_name=os.environ["ENDPOINT_REGION"], endpoint_url=f"https://bedrock-runtime.{os.environ['ENDPOINT_REGION']}.amazonaws.com")

endpoint = os.environ["OPENSEARCH_ENDPOINT"]
region = os.environ["ENDPOINT_REGION"]
embedding_endpoint_dictionary = json.loads(os.environ["EMBEDDING_ENDPOINT_DICTIONARY"])
rerank_endpoint = os.environ["RERANK_ENDPOINT"]
ssm_prefix = os.environ["SSM_PREFIX"]
headers = {"Content-Type": "application/json"}
port = 443
credentials = boto3.Session().get_credentials()
service = 'es'
auth = AWSV4SignerAuth(credentials, region, service)
opensearch = OpenSearch(
    hosts=[{"host": endpoint, "port": port}],
    http_auth=auth,
    use_ssl=True,
    verify_certs=True,
    connection_class=RequestsHttpConnection,
    timeout=300,
)

def cors_headers():
    return {
        'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,HEAD,PUT,DELETE,PATCH'
    }

def options(event, context):
    logger.debug("HTTP OPTIONS: Returning CORS Headers")
    return {
        'statusCode': 200,
        'headers': cors_headers(),
        'body': json.dumps('')
    }

def get_ssm_parameter(parameter_name):
    logger.info(f"Attempting to retrieve SSM parameter: {parameter_name}")
    try:
        response = ssm.get_parameter(Name=parameter_name, WithDecryption=True)
        return response['Parameter']['Value']
    except ClientError as e:
        logger.error(f"Error retrieving SSM parameter {parameter_name}: {str(e)}")
        raise

gte_model_id = get_ssm_parameter(f"{ssm_prefix}/opensearch/gte-large-endpoint-model-id")
bge_model_id = get_ssm_parameter(f"{ssm_prefix}/opensearch/bge-large-endpoint-model-id")
rerank_model_id = get_ssm_parameter(f"{ssm_prefix}/opensearch/rerank-multilingual-v2-endpoint-model-id")
logger.info(f"GTE Model ID {gte_model_id}")
logger.info(f"BGE Model ID {bge_model_id}")
logger.info(f"Reranking Model ID {rerank_model_id}")

def rerank_function(question, hits):
    content = f"Question: {question}\n\nResults:\n" + \
              "\n".join(f"{i + 1}. {hit['_source']['content_text'][:500]}..." for i, hit in enumerate(hits)) + \
              "\n\nPlease rerank these results based on their relevance to the question. Return a JSON object with the reranked indices and their relevance scores."

    request_body = {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": 1000,
        "messages": [{"role": "user", "content": [{"type": "text", "text": content}]}]
    }

    try:
        logger.info(f"Sending request to Bedrock: {json.dumps(request_body)}")
        response = bedrock_runtime.invoke_model(
            modelId='anthropic.claude-3-haiku-20240307-v1:0',
            contentType='application/json',
            accept='application/json',
            body=json.dumps(request_body)
        )
        response_body = response['body'].read().decode('utf-8')
        parsed_response = json.loads(response_body)
        assistant_message = parsed_response['content'][0]['text']

        json_start = assistant_message.find('{')
        json_end = assistant_message.rfind('}') + 1
        reranked_json = assistant_message[json_start:json_end]
        reranked_results = json.loads(reranked_json)

        reordered_results = sorted(
            hits,
            key=lambda x: float(reranked_results.get(str(hits.index(x) + 1), 0)),
            reverse=True
        )

        final_results = [
            {
                'content': hit['_source']['content_text'],
                'relevance_score': float(reranked_results.get(str(hits.index(hit) + 1), 0))
            }
            for hit in reordered_results
        ]
        return final_results
    except (json.JSONDecodeError, KeyError) as e:
        logger.error(f"Error parsing Bedrock response: {str(e)}")
        raise

def hybrid_search_query(index, search_text):
    try:
        query = {
            "_source": {"excludes": ["content_vector_gte_large", "content_vector_bge_large", "metadata_fields"]},
            "size": 10,
            "query": {
                "hybrid": {
                    "queries": [
                        {"match": {"content_text": {"query": search_text}}},
                        {"neural": {"content_vector_gte_large": {"query_text": search_text, "k": 5, "model_id": gte_model_id}}},
                        {"neural": {"content_vector_bge_large": {"query_text": search_text, "k": 5, "model_id": bge_model_id}}}
                    ]
                }
            },
            "search_pipeline": {
                "phase_results_processors": [
                    {
                        "normalization-processor": {
                            "normalization": {"technique": "l2"},
                            "combination": {"technique": "arithmetic_mean", "parameters": {"weights": [0.2, 0.4, 0.4]}}
                        }
                    }
                ],
                "response_processors": [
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
            },
            "ext": {
                "rerank": {
                    "query_context": {
                        "query_text": search_text
                    }
                }
            }
        }

        url = f"https://{endpoint}/{index}/_search"
        logger.info(url)
        # suggested fix, add a timeout parameter
        response = requests.get(url, auth=auth, headers=headers, json=query, timeout=59)
        logger.info(response)
        response.raise_for_status()
        return {
            'statusCode': response.status_code,
            'body': response.json()
        }

    except Exception as e:
        logger.error(f"Error with OpenSearch query: {str(e)}")
        return {'statusCode': 500, 'body': json.dumps({'error': str(e)})}

def determine_index(question):
    logger.info(f"Determining index for question: {question}")

    prompt = f"""Human: You are an expert in financial filings and reporting. Your task is to determine whether a given question should be answered using information from a 10-K (annual) filing index, a 10-Q (quarterly) filing index, both, or if it's unclear. Here's detailed information about each index:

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
    
    Given this information, analyze the following question and determine which index or indices would be most appropriate to answer it:
    
    Question: {question}
    
    In your analysis, consider:
    1. The time frame explicitly mentioned or implied by the question (annual, quarterly, or both)
    2. The depth of information required (comprehensive, recent updates, or a combination)
    3. Whether the question relates to long-term strategies, short-term developments, or both
    4. If the question requires historical context, recent trends, or a comparison between the two
    5. Whether a comprehensive answer might benefit from information in both annual and quarterly reports
    6. If the question contains specific temporal indicators (e.g., "this quarter", "recent", "last year", "long-term")
    
    Respond with one of the following:
    Index: 10-K
    Index: 10-Q
    Index: 10-K,10-Q
    Index: Unclear
    
    Choose 'Unclear' if you cannot confidently determine which index is most appropriate or if the question is too ambiguous to make a definitive choice.
    
    Explanation: [Provide a brief explanation for your choice, highlighting the key factors that influenced your decision.]
    """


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
        determined_index = response_body['content'][0]['text']

        # Parse the response and return the appropriate index
        if "Index: 10-K,10-Q" in determined_index:
            logger.info("Determined index: both")
            return "10-k,10-q"
        elif "Index: 10-K" in determined_index:
            logger.info("Determined index: 10-k")
            return "10-k"
        elif "Index: 10-Q" in determined_index:
            logger.info("Determined index: 10-q")
            return "10-q"
        elif "Index: Unclear" in determined_index:
            logger.info("Determined index: Unclear")
            return "10-k,10-q"
        else:
            logger.warning(f"Unexpected index determination: {determined_index}. Defaulting to Both")
            return "10-k,10-q"

    except Exception as e:
        logger.error(f"Error in determine_index: {str(e)}")
        raise

def call_claude(question, index_name, relevant_content):
    prompt = f"""You are an expert financial advisor analyzing a company's performance based on their {index_name} filing. Your task is to provide a comprehensive and insightful analysis in response to the following question, primarily using the provided context:

Question: {question}

Relevant content from the {index_name} filing:
{relevant_content}

Analysis Guidelines:
1. Focus on addressing the question using information from the provided content.
2. You may make reasonable inferences based on the given information, but clearly indicate when you are doing so.
3. If the provided context partially addresses the question, provide the available information and note what aspects couldn't be fully answered.
4. Use your financial expertise to interpret the data, but avoid introducing external information not implied by the context.

When answering, please:
1. Identify and explain key financial metrics relevant to the question (e.g., revenue, net income, EPS, industry-specific KPIs).
2. Highlight significant trends or changes in performance, comparing current data to previous periods if available.
3. Provide context on how these metrics and trends compare to industry standards or competitors, if such information is available or can be reasonably inferred.
4. Discuss any notable risks, challenges, or opportunities mentioned that are relevant to the question.
5. Offer insights on potential implications for investors or the company's future prospects, based on the provided information and reasonable financial analysis.
6. Use financial terminology accurately, providing brief explanations of complex concepts for clarity.
7. If the provided information is insufficient to fully answer the question, provide a partial answer if possible and note what additional information would be helpful.

Present your analysis in a clear, structured format, using bullet points or numbered lists where appropriate for readability. Aim for a balanced view of the company's performance as presented in the context.

Response Format:
1. Context Utilization: [Briefly state how the provided context was used to answer the question]
2. Analysis: [Your detailed analysis based on the available information]
3. Inferences and Implications: [Any reasonable inferences or implications drawn from the data, clearly labeled as such]
4. Information Gaps: [Note any significant missing information that would enhance the analysis]
5. Confidence Level: [Indicate your overall confidence in the analysis based on the available information]

Remember: While focusing on the provided context, use your financial expertise to offer meaningful insights. Clearly distinguish between direct information from the context and your professional interpretation or inferences."""

    try:
        response = bedrock_runtime.invoke_model(
            modelId="anthropic.claude-3-haiku-20240307-v1:0",
            body=json.dumps({
                "anthropic_version": "bedrock-2023-05-31",
                "max_tokens": 2000,
                "messages": [{"role": "user", "content": [{"type": "text", "text": prompt}]}]
            })
        )

        response_body = response['body'].read().decode('utf-8')
        return json.loads(response_body)['content'][0]['text']

    except Exception as e:
        logger.error(f"Error calling Claude: {e}")
        raise

# RAG Hybrid Handler
def rag_hybrid_handler(event, context):
    try:
        body = json.loads(event["body"]) if "body" in event else event
        logger.info(f"Parsed body: {json.dumps(body)}")

        question = body.get("question")
        if not question:
            raise ValueError("Missing 'question' in request body")

        # Step 1: Determine the appropriate OpenSearch index
        index_name = determine_index(question)
        logger.info(f"Determined index: {index_name}")

        # Step 2: Perform a simple text search
        hybrid_response = hybrid_search_query(index_name, question)
        hits = hybrid_response['body'].get('hits', {}).get('hits', [])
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
        claude_answer = call_claude(question, index_name, relevant_content)
        logger.info(f"Claude answer: {claude_answer[:100]}")

        # Step 5: Return the generated answer
        return {
            'statusCode': 200,
            'headers': cors_headers(),
            'body': json.dumps({'answer': claude_answer, "index_name": index_name, "relevant_content": hits})
        }

    except Exception as e:
        logger.error(f"Error in rag_hybrid_handler: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }