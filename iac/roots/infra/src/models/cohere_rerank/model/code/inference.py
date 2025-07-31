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
import cohere

MODEL_ID = os.environ.get("MODEL_ID")
COHERE_API_KEY = os.environ.get("MODEL_API_KEY")

def model_fn(model_dir, context):
    """
    Load the model for inference.

    Args:
        model_dir (str): The directory where model files are stored.
        context (object): Additional context information.

    Returns:
        cohere.Client: An initialized Cohere client.

    Raises:
        ValueError: If the model import fails.
    """
    print(f"Event is {context}")
    print(f"Model directory is {model_dir}")
    print(f"Model id is {MODEL_ID}")

    try:
        cohere_client = cohere.Client(COHERE_API_KEY)
        print("Completed model_fn")
        return cohere_client
    except Exception as error:
        print(f"Model import failed with {error}")
        raise ValueError(f"Model import failed with: {error}")

def input_fn(input_data, content_type="application/json"):
    """
    Deserialize and prepare the prediction input.

    Args:
        input_data (str): The input data in serialized form.
        content_type (str): The MIME type of the input data.

    Returns:
        dict: The deserialized input data.

    Raises:
        ValueError: If the content type is not supported.
    """
    print(f"input_fn, input_data={input_data}, content_type={content_type}")

    if content_type == "application/json":
        return json.loads(input_data)
    else:
        raise ValueError(f"Unsupported content type: {content_type}")

def predict_fn(data, model):
    """
    Apply model to the incoming request.

    Args:
        data (dict): The input data for prediction.
        model (cohere.Client): The Cohere client to use for prediction.

    Returns:
        dict: The prediction results in a JSON-serializable format.
    """
    print(f"predict_fn, data={data}, model={model}")

    # Convert return_documents to boolean
    return_documents = data.get('return_documents', 'true').lower() == 'true'
    print(f"return_documents={return_documents}")

    rerank_hits = model.rerank(
        query=data['query'],
        documents=data['documents'],
        top_n=data['top_n'],
        model=MODEL_ID,
        return_documents=return_documents,
    )

    # Convert RerankResponse to a dictionary
    result = {
        'id': rerank_hits.id,
        'results': [
            {
                'index': item.index,
                'relevance_score': item.relevance_score,
                'document': item.document.text if return_documents else None
            }
            for item in rerank_hits.results
        ],
        'meta': {
            'api_version': {
                'version': rerank_hits.meta.api_version.version,
                'is_deprecated': rerank_hits.meta.api_version.is_deprecated,
                'is_experimental': rerank_hits.meta.api_version.is_experimental
            },
            'billed_units': {
                'search_units': rerank_hits.meta.billed_units.search_units
            }
        }
    }

    print(f"Prediction result: {result}")
    return result

def output_fn(prediction, content_type="application/json"):
    """
    Serialize and prepare the prediction output.

    Args:
        prediction (dict): The prediction result to be serialized.
        content_type (str): The MIME type of the output data.

    Returns:
        str: The serialized form of the prediction output.

    Raises:
        ValueError: If the content type is not supported.
    """
    print(f"output_fn, prediction={prediction}, content_type={content_type}")

    if content_type == "application/json":
        return json.dumps(prediction)
    else:
        raise ValueError(f"Unsupported content type: {content_type}")