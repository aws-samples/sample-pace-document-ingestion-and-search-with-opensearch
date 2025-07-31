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
import { Duration, RemovalPolicy, Stack } from "aws-cdk-lib";
import { Construct } from "constructs";
import { AppConfig } from "./utils/config";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as logs from 'aws-cdk-lib/aws-logs';
import * as python from '@aws-cdk/aws-lambda-python-alpha';
import * as sqsEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import { S3EventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import * as kms from "aws-cdk-lib/aws-kms";
import { NagSuppressions } from "cdk-nag";


export interface IngestionStackProps extends cdk.StackProps {
    readonly config: AppConfig;
    readonly embeddingEndpointDictionary: { [Name: string]: string };
}

class IngestionStack extends Stack {

    constructor(scope: Construct, id: string, props: IngestionStackProps) {
        super(scope, id, props);

        this.node.setContext('@aws-cdk/aws-ec2:noSubnetRouteTableId', true);

        // Import VPC & Subnet from SSM (Networking Stack)
        const ssmPrefix = `${props.config.appName}/${props.config.envName}`

        const vpcId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/vpc/vpcId`);
        const vpc = ec2.Vpc.fromLookup(this, 'ImportedVPC', {
            vpcId: vpcId,
        });
        // Import subnets
        const importPrivateSubnet = (idSuffix: string, az: string, subnetType: string) => {
            const subnetId = ssm.StringParameter.valueFromLookup(
                this, `/${ssmPrefix}/network/vpc/${subnetType}/${az}`
            );
            return ec2.Subnet.fromSubnetAttributes(this, `${subnetType}${idSuffix}`, {
                subnetId,
                availabilityZone: az,
            });
        };
        const privateSubnet1 = importPrivateSubnet('1', `${props.config.awsDefaultRegion}a`, 'privateSubnet');
        const privateSubnet2 = importPrivateSubnet('2', `${props.config.awsDefaultRegion}b`, 'privateSubnet');
        const privateSubnet3 = importPrivateSubnet('3', `${props.config.awsDefaultRegion}c`, 'privateSubnet');
        const osDomainEndpoint = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/app/opensearch/endpoint`);
        const osDomainARN = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/app/opensearch/arn`);
        const lambdaSecurityGroupId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/security-groups/lambdaSecurityGroup`);
        const lambdaSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(this, 'ImportedLambdaSG', lambdaSecurityGroupId);

        //  Ingestion Stack KMS Key
        const ingestionStackKmsKey = new kms.Key(this, 'IngestionStackKmsKey', {
            enableKeyRotation: true,
            alias: `alias/${props.config.appName}/${props.config.envName}-ingestion-stack`,
            removalPolicy: ['dev', 'test', 'qa'].includes(props.config.envName) ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
            policy: new iam.PolicyDocument({
                statements: [
                    new iam.PolicyStatement({
                        actions: ['kms:*'],
                        principals: [new iam.AccountRootPrincipal()],
                        resources: [`arn:aws:kms:${this.region}:${this.account}:key/*`],
                    }),
                ],
            }),
        });

        // processedTextFiles - FOR DOCUMENTS THAT HAVE BEEN CONVERTED TO TXT
        // EventBridge enable to send new file upload event to sqs for ingestion process.
        // Using SQS as a buffer layer to control ingestion flow
        const processedFilesBucket = new s3.Bucket(this, "processedTextFilesBucket", {
            bucketName: `${props.config.appName}-${props.config.envName}-ingest-ready-files-${props.env?.account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: ['dev', 'test', 'qa'].includes(props.config.envName) ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
            autoDeleteObjects: ['dev', 'test', 'qa'].includes(props.config.envName),
            enforceSSL: true,
            encryption: s3.BucketEncryption.KMS,
            encryptionKey: ingestionStackKmsKey,
            eventBridgeEnabled: true,
            versioned: true
        });

        NagSuppressions.addResourceSuppressions(
            processedFilesBucket,
            [
                {
                    id: 'AwsSolutions-S1',
                    reason: "The S3 bucket doesn't need an access Log bucket since no sensible data is being store"
                },
            ],
            true
        );


        // Raw Files Bucket - FOR DOCUMENTS THAT NEED TEXT EXTRACTION
        const rawFilesBucket = new s3.Bucket(this, "rawFilesBucket", {
            bucketName: `${props.config.appName}-${props.config.envName}-raw-files-${props.env?.account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: ['dev', 'test', 'qa'].includes(props.config.envName) ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
            autoDeleteObjects: ['dev', 'test', 'qa'].includes(props.config.envName),
            enforceSSL: true,
            encryption: s3.BucketEncryption.KMS,
            encryptionKey: ingestionStackKmsKey,
            versioned: true
        });

        NagSuppressions.addResourceSuppressions(
            rawFilesBucket,
            [
                {
                    id: 'AwsSolutions-S1',
                    reason: "The S3 bucket doesn't need an access Log bucket since no sensible data is being store"
                },
            ],
            true
        );

        const ingestionRequestDLQ = new sqs.Queue(this, 'IngestionRequestDLQ', {
            queueName: `${props.config.appName}-${props.config.envName}-ingestion-requests-dlq`,
            encryption: sqs.QueueEncryption.SQS_MANAGED,
            enforceSSL: true,
            // encryptionMasterKey: ingestionStackKmsKey,
            retentionPeriod: Duration.days(7),
        });

        const filesToBeIngestedQueue = new sqs.Queue(this, 'IngestionRequestSQS', {
            queueName: `${props.config.appName}-${props.config.envName}-ingestion-requests`,
            visibilityTimeout: Duration.seconds(900),
            encryption: sqs.QueueEncryption.SQS_MANAGED,
            enforceSSL: true,
            // encryptionMasterKey: ingestionStackKmsKey,
            deadLetterQueue: {
                queue: ingestionRequestDLQ,
                maxReceiveCount: 3
            },
        });

        processedFilesBucket.addEventNotification(s3.EventType.OBJECT_CREATED, new s3n.SqsDestination(filesToBeIngestedQueue));

        NagSuppressions.addResourceSuppressions(
            processedFilesBucket,
            [
                {
                    id: 'AwsSolutions-IAM4',
                    reason: "Managed policies are being use for code simplicity"
                },
            ],
            true
        );

        NagSuppressions.addResourceSuppressions(
            processedFilesBucket,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: "Wildcard permissions are only authorized inside the bucket."
                },
            ],
            true
        );

        filesToBeIngestedQueue.addToResourcePolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.DENY,
                principals: [new iam.AccountRootPrincipal()],
                actions: ['sqs:*'],
                resources: ['*'],
                conditions: {
                    StringNotEquals: {
                        'aws:PrincipalAccount': this.account,
                    },
                    ArnNotLike: {
                        'aws:PrincipalArn': [
                            `arn:aws:iam::${this.account}:root`,
                        ],
                    },
                },
            })
        );



        // Lambda Permission
        const cloudwatchXRayLambdaPolicy = new iam.PolicyDocument({
            statements: [
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: ["logs:PutLogEvents", "logs:CreateLogStream"],
                    resources: [`arn:aws:logs:${this.region}:${this.account}:*`],
                }),
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: ["logs:CreateLogGroup"],
                    resources: [`arn:aws:logs:${this.region}:${this.account}:log-group:*`],
                }),
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        "xray:PutTelemetryRecords",
                        "xray:PutTraceSegments"
                    ],
                    resources: ["*"],
                })
            ],
        });


        const s3DataLambdaPolicy = new iam.PolicyDocument({
            statements: [
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        "s3:Get*",
                        "s3:PutObject",
                        "s3:List*",
                        "s3:Describe*",
                        "s3-object-lambda:Get*",
                        "s3-object-lambda:List*"
                    ],
                    resources: [
                        processedFilesBucket.bucketArn,
                        `${processedFilesBucket.bucketArn}/*`,
                        rawFilesBucket.bucketArn,
                        `${rawFilesBucket.bucketArn}/*`,
                    ],
                }),
            ],
        });

        // Grant lambda permission to call SageMaker Endpoint
        let endpointARNS: string[] = [];
        for (let modelId in props.embeddingEndpointDictionary) {
            endpointARNS.push(`arn:aws:sagemaker:${this.region}:${this.account}:endpoint/${props.embeddingEndpointDictionary[modelId]}`)
        }
        const sagemakerLambdaPolicy = new iam.PolicyDocument({
            statements: [
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: ["sagemaker:InvokeEndpoint"],
                    resources: endpointARNS
                }),
            ],
        });

        const eniLambdaPolicy = new iam.PolicyDocument({
            statements: [
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        "ec2:CreateNetworkInterface",
                    ],
                    resources: [
                        `arn:aws:ec2:${this.region}:${this.account}:network-interface/*`,
                        `arn:aws:ec2:${this.region}:${this.account}:subnet/*`,
                        `arn:aws:ec2:${this.region}:${this.account}:security-group/*`,
                    ],
                }),
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        "ec2:DeleteNetworkInterface",
                        "ec2:DescribeNetworkInterfaces",
                    ],
                    resources: [
                        `*`,
                    ],
                }),
            ],
        });

        const awsPowerToolsLayer = lambda.LayerVersion.fromLayerVersionArn(
            this,
            "AWSLambdaPowertoolsLayer",
            `arn:aws:lambda:${this.region}:017000801446:layer:AWSLambdaPowertoolsPythonV2-Arm64:42`,
        );

        // Lambda Policy to access OPEN SEARCH
        const osLambdaPolicy = new iam.PolicyDocument({
            statements: [
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: [
                        "es:ESHttpGet",
                        "es:ESHttpHead",
                        "es:ESHttpPost",
                        "es:ESHttpDelete",
                        "es:DescribeDomain",
                        "es:DescribeDomainConfig",
                        "es:DescribeDomains",
                        "es:DescribeReservedInstances",
                        "es:ListDomainNames",
                        "es:ListTags",
                        "es:ListVersions",
                        "es:GetUpgradeStatus",
                        "es:GetUpgradeHistory",
                        "es:GetCompatibleVersions",
                        "es:SearchTransitGatewayRoutes",
                        "es:SearchAssociatedGroups",
                    ],
                    resources: [
                        osDomainARN,
                        `${osDomainARN}/*`
                    ],
                }),
            ],
        });


        // Default lambda settings
        const lambdaDefaults = {
            layers: [
                new python.PythonLayerVersion(this, 'UtilsLayer', {
                    entry: './src/lambdas/layers/utils_layer',
                    compatibleRuntimes: [lambda.Runtime.PYTHON_3_11],
                    compatibleArchitectures: [lambda.Architecture.ARM_64],
                    description: 'A layer containing Python dependencies for langchain, opensearch-py, requests_aws4auth, boto3 and logging',
                }),
                awsPowerToolsLayer
            ],
            runtime: lambda.Runtime.PYTHON_3_11,
            architecture: lambda.Architecture.ARM_64,
            environment: {
                TEXTFILES_BUCKET: processedFilesBucket.bucketName,
                OPENSEARCH_ENDPOINT: osDomainEndpoint,
                ENDPOINT_REGION: this.region,
                RAW_CONTENT_BUCKET: rawFilesBucket.bucketName,
                EMBEDDING_ENDPOINT_DICTIONARY: JSON.stringify(props.embeddingEndpointDictionary),
                MAX_ENDPOINT_BATCH: "3",
                APP_NAME: props.config.appName,
                ENV_NAME: props.config.envName,
                AWS_ACCOUNT: props.config.awsAccountId,
                SAGE_MAKER_IAM_ROLE: `arn:aws:iam::${props.config.awsAccountId}:role/${props.config.appName}-${props.config.envName}-opensearch-sagemaker-role`
            },
            timeout: Duration.minutes(15),
            tracing: lambda.Tracing.ACTIVE,
            vpc: vpc,
            securityGroups: [lambdaSecurityGroup],
            vpcSubnets: { subnets: [privateSubnet1, privateSubnet2, privateSubnet3] },
            retryAttempts: 0,
            memorySize: 1028
        };

        const ingestionLambda = new lambda.Function(this, "IngestionLambdaFunction", {
            role: new iam.Role(this, "IngestionLambdaRole", {
                assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
                inlinePolicies: {
                    cloudwatchXRayLambdaPolicy: cloudwatchXRayLambdaPolicy,
                    s3DataLambdaPolicy: s3DataLambdaPolicy,
                    eniLambdaPolicy: eniLambdaPolicy,
                    osLambdaPolicy: osLambdaPolicy,
                    sagemakerLambdaPolicy: sagemakerLambdaPolicy,
                },
            }),
            logGroup: new logs.LogGroup(this, 'IngestionLambdaLogGroup', {
                removalPolicy: ['dev', 'test', 'qa'].includes(props.config.envName) ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
            }),
            code: lambda.Code.fromAsset("./src/lambdas/ingestion"),
            handler: "ingestion.lambda_handler",
            ...lambdaDefaults,
            reservedConcurrentExecutions: 100,
        });

        NagSuppressions.addResourceSuppressions(
            ingestionLambda.role as iam.Role,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: '1. Xray does not have specific ARNs'
                },
            ],
            true
        );


        NagSuppressions.addResourceSuppressions(
            ingestionLambda,
            [
                {
                    id: 'AwsSolutions-L1',
                    reason: 'Lambda needs to use Python 3.11 because some libraries do not run in the latest version yet'
                },
            ],
            true
        );

        ingestionStackKmsKey.grantEncryptDecrypt(ingestionLambda)


        // Grant permissions
        processedFilesBucket.grantReadWrite(ingestionLambda);
        filesToBeIngestedQueue.grantConsumeMessages(ingestionLambda)
        // Trigger Lambda function when a message is sent to the SQS queue
        ingestionLambda.addEventSource(new sqsEventSources.SqsEventSource(filesToBeIngestedQueue));

        const textExtractionLambda = new lambda.Function(this, "TextExtractionLambda", {
            role: new iam.Role(this, "TextExtractionLambdaRole", {
                assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
                inlinePolicies: {
                    cloudwatchXRayLambdaPolicy: cloudwatchXRayLambdaPolicy,
                    s3DataLambdaPolicy: s3DataLambdaPolicy,
                    eniLambdaPolicy: eniLambdaPolicy,
                },
            }),
            runtime: lambda.Runtime.PYTHON_3_12,
            architecture: lambda.Architecture.ARM_64,
            logGroup: new logs.LogGroup(this, 'TextExtractionLambdaLogGroup', {
                removalPolicy: ['dev', 'test', 'qa'].includes(props.config.envName) ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
            }),
            timeout: Duration.minutes(15),
            tracing: lambda.Tracing.ACTIVE,
            vpc: vpc,
            securityGroups: [lambdaSecurityGroup],
            vpcSubnets: { subnets: [privateSubnet1, privateSubnet2, privateSubnet3] },
            retryAttempts: 0,
            environment: {
                TEXT_BUCKET: processedFilesBucket.bucketName,
                RAW_CONTENT_BUCKET: rawFilesBucket.bucketName,
            },
            code: lambda.Code.fromAsset("../infra/src/lambdas/text-extraction", {
                bundling: {
                    image: lambda.Runtime.PYTHON_3_11.bundlingImage,
                    command: [
                        'bash',
                        '-c',
                        'pip install -r requirements.txt -t /asset-output && cp -au . /asset-output',
                    ],
                },
            }),
            handler: "text-extraction.lambda_handler",
        });

        ingestionStackKmsKey.grantEncryptDecrypt(textExtractionLambda)

        NagSuppressions.addResourceSuppressions(
            textExtractionLambda.role as iam.Role,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: '1. Xray does not have specific ARNs'
                },
            ],
            true
        );


        textExtractionLambda.addEventSource(new S3EventSource(rawFilesBucket, {
            events: [s3.EventType.OBJECT_CREATED],
        }));

        NagSuppressions.addResourceSuppressions(
            textExtractionLambda.role as iam.Role,
            [
                {
                id: "AwsSolutions-IAM4",
                reason: "Managed Policies are encourgaed to be used"
                }
            ]
        );



        new ssm.StringParameter(this, 'ingestionLambdaRoleArn', {
            parameterName: `/${ssmPrefix}/iam-role/ingestion-lambda`,
            stringValue: ingestionLambda.role?.roleArn ?? ""
        });

        NagSuppressions.addResourceSuppressionsByPath(
            this,
            `/${props.config.appName}-${props.config.envName}-ingestion/BucketNotificationsHandler050a0587b7544547bf325f094a3db834/Role/Resource`,
            [
                {
                    id: 'AwsSolutions-IAM4',
                    reason: "Bucket notifications handler uses AWS managed policy for Lambda execution which is acceptable for this use case"
                }
            ]
        );

        NagSuppressions.addResourceSuppressionsByPath(
            this,
             `/${props.config.appName}-${props.config.envName}-ingestion/BucketNotificationsHandler050a0587b7544547bf325f094a3db834/Role/DefaultPolicy/Resource`,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: "Resource is created by CDK, and it is authorizing connection to any bucket"
                }
            ]
        );



    }
}

export { IngestionStack };

