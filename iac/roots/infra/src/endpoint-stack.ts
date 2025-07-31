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
import { RemovalPolicy } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3Deploy from "aws-cdk-lib/aws-s3-deployment";

import { PytorchEndpointConstruct } from "./constructs/pytorch-endpoint-construct";
import {
    getPytorchRepoArn,
    getPytorchImageArn,
} from "./utils/helpers";
import { AppConfig } from "./utils/config";
import { NagSuppressions } from "cdk-nag";

export interface EndpointStackProps extends cdk.StackProps {
    readonly config: AppConfig;
    readonly embeddingModelList: string[];
    readonly rerankModelId: string;
    readonly rerankModelApiKey?: string;
}

const defaultProps: Partial<EndpointStackProps> = {};

export class EndpointStack extends cdk.Stack {
    public embeddingEndpointDictionary: { [Name: string]: string };
    public rerankEndpointName: string;

    constructor(scope: Construct, id: string, props: EndpointStackProps) {
        super(scope, id, props);

        props = { ...defaultProps, ...props };

        const region = cdk.Stack.of(this).region;

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: "AwsSolutions-L1",
                    reason: "There's no direct Lambda being deployed as part of the stack. However, underlying construct might be deploying a lambda for resource provisioning",
                },
            ],
            true,
        );

        // ---- S3 Bucket ---- //
        // Create input S3 bucket
        const artifactBucket = new s3.Bucket(this, "ArtifactBucket", {
            bucketName: `${props.config.appName}-${props.config.envName}-pytorch-artifact-bucket-${props.env?.account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: RemovalPolicy.DESTROY,
            encryption: s3.BucketEncryption.S3_MANAGED,
            autoDeleteObjects: true,
            versioned: true,
            enforceSSL: true,
        });

        NagSuppressions.addResourceSuppressions(
            artifactBucket,
            [
                {
                    id: "AwsSolutions-S1",
                    reason: "Bucket is storing Opensource code, no need of access logs.",
                },
            ],
            true,
        );


        // Push BERT artifact to s3
        const artifactDeployment = new s3Deploy.BucketDeployment(this, "ArtifactsDeployment", {
            sources: [s3Deploy.Source.asset("./src/models")],
            destinationBucket: artifactBucket
        });

        NagSuppressions.addResourceSuppressions(
            artifactDeployment,
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "Managed policies are use for code simplicity",
                },
            ],
            true,
        );

        NagSuppressions.addResourceSuppressions(
            artifactDeployment,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: 'There is not IAM role attached to this resource.'
                },
            ],
            true,
        );


        const executionRole = new iam.Role(this, "SagemakerExecutionRole", {
            assumedBy: new iam.ServicePrincipal("sagemaker.amazonaws.com"),
        });

        executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [getPytorchRepoArn(region), getPytorchImageArn(region)],
                actions: [
                    "ecr:BatchCheckLayerAvailability",
                    "ecr:BatchGetImage",
                    "ecr:GetDownloadUrlForLayer",
                    "ecr:GetRepositoryPolicy",
                ],
            }),
        );

        executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: ["*"],
                actions: ["ecr:GetAuthorizationToken"],
            }),
        );

        executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [artifactBucket.bucketArn],
                actions: ["s3:ListBucket"],
            }),
        );

        executionRole.addToPolicy(
            new iam.PolicyStatement({
                resources: [`${artifactBucket.bucketArn}/*`],
                actions: ["s3:GetObject"],
            }),
        );

        NagSuppressions.addResourceSuppressions(
            executionRole,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: 'ECR do not have ARN enabled, so wildcard is needed.'
                },
            ],
            true,
        );


        let embeddingEndpointDictionary: { [Name: string]: string } = {};
        for (const embeddingModelId of props.embeddingModelList) {
            const embeddingModelName = embeddingModelId.split("/")[1].split("-").slice(0, 2).join("-");
            const pytorchEndpointConstruct = new PytorchEndpointConstruct(
                this,
                "PytorchEmbeddingEndpointConstruct-" + embeddingModelName,
                {
                    config: props.config,
                    modelId: embeddingModelId,
                    modelName: embeddingModelName,
                    artifactURI: `s3://${artifactDeployment.deployedBucket.bucketName}/huggingface_embedding/model/`,
                    executionRole: executionRole,
                },
            );
            embeddingEndpointDictionary[embeddingModelId] = pytorchEndpointConstruct.endpointName;
            // CDK may struggle to finish deloying IAM policy before the endpoint creates which will give an IAM error
            pytorchEndpointConstruct.node.addDependency(executionRole);

        }

        const rerankModelName = props.rerankModelId.split(".")[0];
        const pytorchEndpointConstruct = new PytorchEndpointConstruct(
            this,
            "PytorchRerankEndpointConstruct-" + rerankModelName,
            {
                config: props.config,
                modelId: props.rerankModelId,
                modelApiKey: props.rerankModelApiKey,
                modelName: rerankModelName,
                artifactURI: `s3://${artifactDeployment.deployedBucket.bucketName}/cohere_rerank/model/`,
                executionRole: executionRole,
            },
        );
        pytorchEndpointConstruct.node.addDependency(executionRole);
        const rerankEndpointName = pytorchEndpointConstruct.endpointName

        this.embeddingEndpointDictionary = embeddingEndpointDictionary;
        this.rerankEndpointName = rerankEndpointName
        console.log(`Deployed embedding endpoints: ${JSON.stringify(this.embeddingEndpointDictionary)}`);
        console.log(`Deployed rerank endpoint: ${this.rerankEndpointName}`);
    }
}

