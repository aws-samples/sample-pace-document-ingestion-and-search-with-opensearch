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
    getPytorchImageUri,
    getInstance,
    getMaxLength
} from "../utils/helpers";
import { AppConfig } from "../utils/config";


export interface PytorchEndpointConstructProps extends cdk.StackProps {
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
    /**
     * The artifact URI 
     */
    readonly artifactURI: string;
    /**
     * The API Key for the Model Access (Optional) depends on model in use
     */
    readonly modelApiKey?: string;
}

const defaultProps: Partial<PytorchEndpointConstructProps> = {};

/**
 * Deploys the PytorchEndpoint construct
 */
export class PytorchEndpointConstruct extends Construct {

    public endpointName: string;

    constructor(parent: Construct, id: string, props: PytorchEndpointConstructProps) {
        super(parent, id);

        props = { ...defaultProps, ...props };

        const region = cdk.Stack.of(this).region;
        const account_id = cdk.Stack.of(this).account;

        console.log("FOR ", props.modelId, props.modelName, " max length ", getMaxLength(props.modelId))
        const pytorchContainerEnvironment: { [key: string]: string } = {
            MODEL_ID: props.modelId,
            MODEL_API_KEY: props.modelApiKey ?? "",
            MAX_INPUT_LENGTH: getMaxLength(props.modelId), // Max length of input text
            SAGEMAKER_CONTAINER_LOG_LEVEL: "20",
            SAGEMAKER_PROGRAM: "inference.py",
            SAGEMAKER_REGION: region,
            SAGEMAKER_SUBMIT_DIRECTORY: "/opt/ml/model/code"
        };

        const pytrochContainerImage = getPytorchImageUri(region);

        // Define SageMaker model
        const pytorchModel = new sagemaker.CfnModel(this, `PytorchModel-${props.modelName}`, {
            executionRoleArn: props.executionRole.roleArn,
            primaryContainer: {
                environment: pytorchContainerEnvironment,
                image: pytrochContainerImage,
                // modelDataUrl: props.artifactURI,
                modelDataSource: {
                    s3DataSource: {
                        compressionType: 'None',
                        s3DataType: 'S3Prefix',
                        s3Uri: props.artifactURI,

                        // the properties below are optional
                        modelAccessConfig: {
                            acceptEula: false,
                        },
                    },
                },
            }
        });

        // Add needed IAM changes
        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [`arn:aws:sagemaker:${region}:${account_id}:model/${pytorchModel.modelName}`],
                actions: ["sagemaker:CreateModel"],
            }),
        );

        // Create an endpoint configuration
        const pytorchEndpointConfig = new sagemaker.CfnEndpointConfig(
            this,
            "PytorchEndpointConfig",
            {
                productionVariants: [
                    {
                        instanceType: getInstance(props.modelId),
                        initialInstanceCount: 3,
                        initialVariantWeight: 3.0,
                        containerStartupHealthCheckTimeoutInSeconds: 300,
                        modelName: pytorchModel.attrModelName,
                        variantName: props.modelName + "-primary-variant",
                    },
                ],
            },
        );

        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [
                    `arn:aws:sagemaker:${region}:${account_id}:endpoint-config/${pytorchEndpointConfig.endpointConfigName}`,
                ],
                actions: ["sagemaker:CreateEndpointConfig"],
            }),
        );

        this.endpointName = `${props.modelName}-endpoint`;

        // Create the SageMaker endpoint
        const pytorchEndpoint = new sagemaker.CfnEndpoint(this, 'PytorchEndpoint', {
            endpointConfigName: pytorchEndpointConfig.attrEndpointConfigName,
            endpointName: this.endpointName,
        });


        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [
                    `arn:aws:sagemaker:${region}:${account_id}:endpoint-config/${pytorchEndpointConfig.endpointConfigName}`,
                    `arn:aws:sagemaker:${region}:${account_id}:endpoin/${pytorchEndpoint.endpointName}`,
                ],
                actions: ["sagemaker:CreateEndpoint"],
            }),
        );

        props.executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [
                    `arn:aws:logs:${region}:${account_id}:log-group:/aws/sagemaker/Endpoints/${pytorchEndpoint.endpointName}`,
                    `arn:aws:logs:${region}:${account_id}:log-group:/aws/sagemaker/Endpoints/${pytorchEndpoint.endpointName}:*`,
                ],
                actions: [
                    "logs:CreateLogGroup",
                    "logs:CreateLogStream",
                    "logs:DescribeLogStreams",
                    "logs:PutLogEvents",
                    "logs:GetLogEvents",
                    "logs:PutMetricData"
                ],
            }),
        );

        console.log(`Endpoint name is ${this.endpointName}`)
    }
}
