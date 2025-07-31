/*
 * Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
 * SPDX-License-Identifier: MIT-0
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this
 * software and associated documentation files (the "Software"), to deal in the Software
 * without restriction, including without limitation the rights to use, copy, modify,
 * merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 * permit persons to whom the Software is furnished to do so.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
 * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
 * PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
 * HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
 * OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
 * SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

export interface EndpointDictionary {
    host: string;
    model: string;
}

/**
 * defines the scope for HuggingFace models
 */
export enum HuggingFaceModelScope {
    /**
     * from BAAI: bge-large-en-v1.5
     */
    BGE_LARGE = "BAAI/bge-large-en-v1.5",
    /**
     * from thenlper: gte-large
     */
    GTE_LARGE = "thenlper/gte-large",
}

/**
 * defines the scope for Bedrock models
 */
export enum BedrockModelScope {
    /**
     * from cohere: embed-english-v3
     */
    COHERE = "cohere.embed-english-v3",
    /**
     * from titan: titan-embed-text-v1
     */
    TITAN = "amazon.titan-embed-text-v1"
}

/**
 * defines the scope for HuggingFace models
 */
export enum ModelHostScope {
    SAGEMAKER = "sagemaker",
    BEDROCK = "bedrock",
}


// Access environment variables
const HF_TOKEN: string = process.env.HF_TOKEN || "none";

export function getImageRegion(region: string): string {
    const region_dict: { [key: string]: string } = {
        "af-south-1": "626614931356",
        "ap-east-1": "871362719292",
        "ap-northeast-1": "763104351884",
        "ap-northeast-2": "763104351884",
        "ap-northeast-3": "364406365360",
        "ap-south-1": "763104351884",
        "ap-southeast-1": "763104351884",
        "ap-southeast-2": "763104351884",
        "ca-central-1": "763104351884",
        "cn-north-1": "727897471807",
        "cn-northwest-1": "727897471807",
        "eu-central-1": "763104351884",
        "eu-north-1": "763104351884",
        "eu-south-1": "692866216735",
        "eu-west-1": "763104351884",
        "eu-west-2": "763104351884",
        "eu-west-3": "763104351884",
        "me-south-1": "217643126080",
        "sa-east-1": "763104351884",
        "us-east-1": "763104351884",
        "us-east-2": "763104351884",
        "us-gov-west-1": "442386744353",
        "us-iso-east-1": "886529160074",
        "us-west-1": "763104351884",
        "us-west-2": "763104351884",
    };
    return region_dict[region];
}

export function getInstance(model: string): string {
    const instance_dict: { [key: string]: string } = {
        "BAAI/bge-large-en-v1.5": "ml.g5.2xlarge",
        "thenlper/gte-large": "ml.g5.2xlarge",
        "rerank-multilingual-v2.0": "ml.g5.2xlarge",
        "rerank-english-v2.0": "ml.g5.xlarge",
    };
    return instance_dict[model];
}

export function getGPUs(model: string): string {
    const gpu_dict: { [key: string]: string } = {
        "BAAI/bge-large-en-v1.5": "2",
        "thenlper/gte-large": "2",
        "rerank-multilingual-v2.0": "2",
        "rerank-english-v2.0": "2",
    };
    return gpu_dict[model];
}

export function getMaxLength(model: string): string {
    const length_dict: { [key: string]: string } = {
        "BAAI/bge-large-en-v1.5": "512",
        "thenlper/gte-large": "512",
        "rerank-multilingual-v2.0": "",
        "rerank-english-v2.0": "",
    };
    return length_dict[model];
}

const huggingfaceRepo = "huggingface-pytorch-tgi-inference";
const pytorchRepo = "huggingface-pytorch-inference";
const huggingfaceImage = "2.0.1-tgi1.1.0-gpu-py39-cu118-ubuntu20.04";
const pytorchImage = "2.1.0-transformers4.37.0-gpu-py310-cu118-ubuntu20.04";


export function getHuggingfaceImageUri(
    region: string = "us-east-1",
): string {
    const account_id: string = getImageRegion(region);
    return `${account_id}.dkr.ecr.${region}.amazonaws.com/${huggingfaceRepo}:${huggingfaceImage}`;
}

export function getPytorchImageUri(
    region: string = "us-east-1",
): string {
    const account_id: string = getImageRegion(region);
    return `${account_id}.dkr.ecr.${region}.amazonaws.com/${pytorchRepo}:${pytorchImage}`;
}

export function getHuggingfaceRepoArn(region: string = "us-east-1"): string {
    const account_id: string = getImageRegion(region);
    return `arn:aws:ecr:${region}:${account_id}:repository/${huggingfaceRepo}`;
}

export function getPytorchRepoArn(region: string = "us-east-1"): string {
    const account_id: string = getImageRegion(region);
    return `arn:aws:ecr:${region}:${account_id}:repository/${pytorchRepo}`;
}

export function getHuggingfaceImageArn(
    region: string = "us-east-1",
): string {
    const repo_arn: string = getHuggingfaceRepoArn(region);
    return `${repo_arn}:${huggingfaceImage}`;
}

export function getPytorchImageArn(
    region: string = "us-east-1",
): string {
    const repo_arn: string = getPytorchRepoArn(region);
    return `${repo_arn}:${pytorchImage}`;
}