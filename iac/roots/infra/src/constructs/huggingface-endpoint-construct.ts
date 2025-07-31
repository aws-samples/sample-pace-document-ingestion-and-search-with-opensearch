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

import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as sagemaker from "aws-cdk-lib/aws-sagemaker";
import * as iam from "aws-cdk-lib/aws-iam";
import {
    getHuggingfaceImageUri,
    getGPUs,
    getInstance,
} from "../utils/helpers";
import { AppConfig } from "../utils/config";


export interface HugginFaceEndpointConstructProps extends cdk.StackProps {
    readonly config: AppConfig;
    /**
     * The model id in hugging face
     */
    readonly modelId: string;
    /**
     * The name we refer to the model as
     */
    readonly modelName: string;
    /**
     * The Sagemaker execution role arn
     */
    readonly executionRole: iam.Role;
}

const defaultProps: Partial<HugginFaceEndpointConstructProps> = {};

/**
 * Deploys the HuggingFaceEndpoint construct
 */
export class HuggingFaceEndpointConstruct extends Construct {

    public endpointName: string;

    constructor(parent: Construct, id: string, props: HugginFaceEndpointConstructProps) {
        super(parent, id);

        props = { ...defaultProps, ...props };

        const region = cdk.Stack.of(this).region;
        const account_id = cdk.Stack.of(this).account;

        // Below will need to be defined if we want to let the container import the model
        const hf_token = "";
        const hfContainerEnvironment: { [key: string]: string } = {
            HF_MODEL_ID: props.modelId,
            SM_NUM_GPUS: getGPUs(props.modelId),
            HUGGING_FACE_HUB_TOKEN: hf_token,
            AUTH_TOKEN: hf_token,
            MAX_INPUT_LENGTH: "512", // Max length of input text
        };

        const hfContainerImage = getHuggingfaceImageUri();

        // Define SageMaker model
        const hfModel = new sagemaker.CfnModel(this, `HuggingFaceModel-${props.modelName}`, {
            executionRoleArn: props.executionRole.roleArn,
            primaryContainer: {
                environment: hfContainerEnvironment,
                image: hfContainerImage,
            },
        });

        // Add needed IAM changes
        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [`arn:aws:sagemaker:${region}:${account_id}:model/${hfModel.modelName}`],
                actions: ["sagemaker:CreateModel"],
            }),
        );

        // Create an endpoint configuration
        const hfEndpointConfig = new sagemaker.CfnEndpointConfig(
            this,
            "HuggingFaceEndpointConfig",
            {
                productionVariants: [
                    {
                        instanceType: getInstance(props.modelId),
                        initialInstanceCount: 1,
                        initialVariantWeight: 1.0,
                        containerStartupHealthCheckTimeoutInSeconds: 300,
                        modelName: hfModel.attrModelName,
                        variantName: props.modelName + "-primary-variant",
                    },
                ],
            },
        );

        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [
                    `arn:aws:sagemaker:${region}:${account_id}:endpoint-config/${hfEndpointConfig.endpointConfigName}`,
                ],
                actions: ["sagemaker:CreateEndpointConfig"],
            }),
        );

        this.endpointName = `${props.modelName}-endpoint`;

        // Create the SageMaker endpoint
        const hfEndpoint = new sagemaker.CfnEndpoint(this, 'HuggingFaceEndpoint', {
            endpointConfigName: hfEndpointConfig.attrEndpointConfigName,
            endpointName: this.endpointName,
        });


        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [
                    `arn:aws:sagemaker:${region}:${account_id}:endpoint-config/${hfEndpointConfig.endpointConfigName}`,
                    `arn:aws:sagemaker:${region}:${account_id}:endpoin/${hfEndpoint.endpointName}`,
                ],
                actions: ["sagemaker:CreateEndpoint"],
            }),
        );

        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [
                    `arn:aws:logs:${region}:${account_id}:log-group:/aws/sagemaker/Endpoints/${hfEndpoint.endpointName}`,
                    `arn:aws:logs:${region}:${account_id}:log-group:/aws/sagemaker/Endpoints/${hfEndpoint.endpointName}:*`,
                ],
                actions: [
                    "logs:CreateLogGroup",
                    "logs:CreateLogStream",
                    "logs:DescribeLogStreams",
                    "logs:PutLogEvents",
                    "logs:GetLogEvents",
                ],
            }),
        );

        console.log(`Endpoint name is ${this.endpointName}`)
    }
}
