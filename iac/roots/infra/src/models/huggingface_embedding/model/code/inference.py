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

import os
import json
import torch
import torch.multiprocessing as mp
from transformers import AutoTokenizer, AutoModel
from typing import List, Literal
from abc import ABC, abstractmethod

mp.set_start_method("spawn", force=True)

MODEL_ID = os.environ.get("MODEL_ID")
MAX_INPUT_LENGTH = int(os.environ.get("MAX_INPUT_LENGTH"))

print("In inference.py")
print("MODEl_ID: ", MODEL_ID)
print("MAX_INPUT_LENGTH: ", MAX_INPUT_LENGTH)

class PretrainedHandler(ABC):
    def __init__(self, model_id, device=None):
        self.model_id = model_id
        self.model = None
        self.tokenizer = None

        if device is None:
            self.device = "cuda" if torch.cuda.is_available() else "cpu"
        else:
            assert device in set( #nosec
                ["cuda", "cpu"]
            ), "Incorrect device chosen. Choose from [cuda, cpu]"
            self.device = device

        self.get_model(model_id = self.model_id)

    @abstractmethod
    def get_model(self, pretrained_path=None) -> None:
        """
        Instantiates self.model and self.tokenizer
        """
        raise NotImplementedError

    def encode(self, texts: List[str]):
        """encode texts"""
        return self._encode()(texts)

    def _encode(self):
        """return the encoding method for the target model
        Can differ between models (e.g. model.encode, model, model.forward)"""
        return self.model.encode


class HuggingFaceHandler(PretrainedHandler):
    def get_model(self, model_id):
        print("Loading model from HuggingFace Hub")
        tokenizer = AutoTokenizer.from_pretrained(model_id)
        tokenizer.model_max_length = MAX_INPUT_LENGTH
        model = AutoModel.from_pretrained(model_id)
        print("Successfully loaded tokenizer and model")
        model.eval()

        self.model = model
        self.tokenizer = tokenizer

        model.to(self.device)
        print("Successfully placed model on device")

    def encode(self, texts: List[str]):
        # Tokenize sentences
        # instruction = "Embed this passage for retrieval: "
        encoded_input = self.tokenizer(
            # use this instead of "texts" if we want to include instruction: [instruction + t for t in texts],
            texts,
            padding=True,
            truncation=True,
            max_length=MAX_INPUT_LENGTH,
            return_tensors="pt",
        )
        encoded_input.to(self.device)
        return self._encode()(encoded_input)

    def _encode(self):
        def forward(encoded_input):
            # Compute token embeddings
            with torch.no_grad():
                model_output = self.model(**encoded_input)
                # Perform pooling. In this case, cls pooling.
                sentence_embeddings = model_output[0][:, 0]

            # normalize embeddings
            sentence_embeddings = (
                torch.nn.functional.normalize(sentence_embeddings, p=2, dim=1)
                .to("cpu")
                .tolist()
            )
            return sentence_embeddings

        return forward

    
        
def model_fn(model_dir):
    print("Beginning model_fn")
    print("Model id is ", MODEL_ID)
    try:
        model_cls = HuggingFaceHandler(MODEL_ID)
    except Exception as error:
        print("Model import failed with ", error)
    print("Completed model_fn")
    return model_cls


def input_fn(input_data, content_type="application/json"):
    """A default input_fn that can handle JSON, CSV and NPZ formats.

    Args:
        input_data: the request payload serialized in the content_type format
        content_type: the request content_type

    Returns: input_data deserialized into torch.FloatTensor or torch.cuda.FloatTensor depending if cuda is available.
    """
    print(f"input_fn, input_data={input_data}, content_type={content_type}")

    if content_type == "application/json":
        data = json.loads(input_data)
        return data
    else:
        raise ValueError(f"Unsupported content type: {content_type}")



def predict_fn(data, model):
    """A default predict_fn for PyTorch. Calls a model on data deserialized in input_fn.
    Runs prediction on GPU if cuda is available.

    Args:
        data: input data (torch.Tensor) for prediction deserialized by input_fn
        model: PyTorch model loaded in memory by model_fn

    Returns: a prediction
    """
    print(f"predict_fn, data={data}, model={model}")

    embeddings = model.encode(data)
    # print(f"Embeddings: {type(embeddings)}, length: {len(embeddings)}")

    # [[vector embeddings]]
    return embeddings



def output_fn(prediction, content_type="application/json"):
    """A default output_fn for PyTorch. Serializes predictions from predict_fn to JSON, CSV or NPY format.

    Args:
        prediction: a prediction result from predict_fn
        content_type: type which the output data needs to be serialized

    Returns: output data serialized
    """
    print(f"output_fn, prediction={prediction}, content_type={content_type}")

    if content_type == "application/json":
        serialized_prediction = json.dumps(prediction)
        # print(f"Serialized Prediction: {serialized_prediction}")
        return serialized_prediction
    else:
        raise ValueError(f"Unsupported content type: {content_type}")




        
