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

import { RemovalPolicy, Stack } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as cdk from "aws-cdk-lib";
import { AppConfig } from "./utils/config";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as iam from "aws-cdk-lib/aws-iam";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as ecrdeploy from 'cdk-ecr-deployment';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as batch from 'aws-cdk-lib/aws-batch';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as kms from 'aws-cdk-lib/aws-kms';
import { DockerImageAsset } from 'aws-cdk-lib/aws-ecr-assets';
import * as path from 'path';
import { ArnPrincipal } from "aws-cdk-lib/aws-iam";
import * as cloudtrail from 'aws-cdk-lib/aws-cloudtrail';
import { NagSuppressions } from "cdk-nag";



export interface PreprocessStackProps extends cdk.StackProps {
    readonly config: AppConfig;
    readonly embeddingEndpointDictionary: { [Name: string]: string };
}

class PreprocessStack extends Stack {
    constructor(scope: Construct, id: string, props: PreprocessStackProps) {
        super(scope, id, props);

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: 'AwsSolutions-S1',
                    reason: 'S3 does not need access logs enabled'
                },
            ],
            true
        );

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: 'AwsSolutions-IAM4',
                    reason: 'Policies are added inline to the roles',
                },
            ]
        );

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: "IAM wildcard allowed for action with no resource definition",
                },
            ],
            true,
        );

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
        const lambdaSecurityGroupId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/security-groups/lambdaSecurityGroup`);
        const lambdaSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(this, 'ImportedLambdaSG', lambdaSecurityGroupId);

        // Preprocess data- FOR DOCUMENTS TEXT FILES TO BE PREPROCESSED (chunk, embedded and create the json file)
        const preprocessBucket = new s3.Bucket(this, "PreprocessBucket", {
            bucketName: `${props.config.appName}-${props.config.envName}-preprocess-bucket`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: RemovalPolicy.DESTROY,
            enforceSSL: true,
            encryption: s3.BucketEncryption.S3_MANAGED,
            versioned: true
        });

        // Opensearch Files - FOR JSON DOCUMENTS TO BE UPLOADED TO OS USING OSI PIPELINE
        const opensearchfilesBucket = new s3.Bucket(this, "OpensearchFilesBucket", {
            bucketName: `${props.config.appName}-${props.config.envName}-opensearch-json-bucket`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: RemovalPolicy.DESTROY,
            enforceSSL: true,
            encryption: s3.BucketEncryption.S3_MANAGED,
            versioned: true
        });


        const cloudwatchXrayPolicy = new iam.PolicyDocument({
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

        const s3DataPolicy = new iam.PolicyDocument({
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
                        opensearchfilesBucket.bucketArn,
                        `${opensearchfilesBucket.bucketArn}/*`
                    ],
                }),
            ],
        });

        let endpointARNS: string[] = [];
        for (let modelId in props.embeddingEndpointDictionary) {
            endpointARNS.push(`arn:aws:sagemaker:${this.region}:${this.account}:endpoint/${props.embeddingEndpointDictionary[modelId]}`)
        }

        const sagemakerPolicy = new iam.PolicyDocument({
            statements: [
                new iam.PolicyStatement({
                    effect: iam.Effect.ALLOW,
                    actions: ["sagemaker:InvokeEndpoint"],
                    resources: endpointARNS
                }),
            ],
        });


        const kmsKey = new kms.Key(this, `${props.config.appName}-${props.config.envName}-ingestion-KMS-key`, {
            description: 'Key used to encrypt ingestion stack resources',
            enableKeyRotation: true,
        });
        const ecrRepository = new ecr.Repository(this, `${props.config.appName}-${props.config.envName}-preprocess`, {
            repositoryName: `${props.config.appName}-${props.config.envName}-preprocess`,
            imageScanOnPush: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            encryptionKey: kmsKey,
            imageTagMutability: ecr.TagMutability.IMMUTABLE,
            lifecycleRules: [{
                description: "Keeps a maximum number of images to minimize storage",
                maxImageCount: 10
            }]
        });
        ecrRepository.grantPullPush(new ArnPrincipal(`arn:aws:iam::${this.account}:root`));

        const dockerImageAsset = new DockerImageAsset(this, 'PreProcessingImage', {
            directory: path.join(__dirname, 'lambdas/ingestion/'),
            buildArgs: {},
        });

        new ecrdeploy.ECRDeployment(this, 'EcrDeployment', {
            src: new ecrdeploy.DockerImageName(dockerImageAsset.imageUri),
            dest: new ecrdeploy.DockerImageName(`${ecrRepository.repositoryUri}:${dockerImageAsset.assetHash}`),
        });

        // Create the Batch Service Role
        const batchServiceRole = new iam.Role(this, 'BatchServiceRole', {
            assumedBy: new iam.ServicePrincipal('batch.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSBatchServiceRole'),
            ],
        });

        // Create the Batch Compute Environment and Job Queue
        const preprocessingJobQueue = new batch.JobQueue(this, 'PreProcessingJobQueue', {
            priority: 1,
            enabled: true,
            jobQueueName: `${props.config.appName}-${props.config.envName}-pre-processing`,
            computeEnvironments: [
                {
                    computeEnvironment: new batch.FargateComputeEnvironment(this, 'PreProcessingFargateCompute', {
                        vpc: vpc,
                        vpcSubnets: {
                            subnets: [privateSubnet1, privateSubnet2, privateSubnet3],
                        },
                        securityGroups: [lambdaSecurityGroup],
                        computeEnvironmentName: `${props.config.appName}-${props.config.envName}-pre-processing-fargate`,
                        maxvCpus: 16384,
                        serviceRole: batchServiceRole,
                    }),
                    order: 1,
                },
            ],
        });

        const taskRole = new iam.Role(this, `PreProcessingTaskRole`, {
            assumedBy: new iam.ServicePrincipal(`ecs-tasks.amazonaws.com`),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AmazonECSTaskExecutionRolePolicy'),
                // amazonq-ignore-next-line
                iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonS3FullAccess'),
                iam.ManagedPolicy.fromAwsManagedPolicyName('SecretsManagerReadWrite'),
            ],
            inlinePolicies: {
                cloudwatchXrayPolicy: cloudwatchXrayPolicy,
                s3DataPolicy: s3DataPolicy,
                sagemakerPolicy: sagemakerPolicy,
            },
        });


        ecrRepository.grantPull(taskRole);

        const containerDef = new batch.EcsFargateContainerDefinition(this, `PreProcessingContainerJobDef`, {
            image: ecs.ContainerImage.fromEcrRepository(ecrRepository, dockerImageAsset.imageTag),
            memory: cdk.Size.gibibytes(32),
            cpu: 16,
            ephemeralStorageSize: cdk.Size.gibibytes(100),
            fargateCpuArchitecture: ecs.CpuArchitecture.ARM64,
            fargateOperatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
            executionRole: taskRole,
            jobRole: taskRole,
            command: ['python', 'pre-processing.py'],
            environment: {
                ENDPOINT_REGION: this.region,
                EMBEDDING_ENDPOINT_DICTIONARY: JSON.stringify(props.embeddingEndpointDictionary),
                BUCKET: opensearchfilesBucket.bucketName,
                MAX_ENDPOINT_BATCH: '3',
            },
            logging: ecs.LogDriver.awsLogs({ streamPrefix: `${props.config.appName}-${props.config.envName}-preprocessing-logs` }),
        });

        const preProcessingJobDefinition = new batch.EcsJobDefinition(this, `PreProcessingJobDefinition`, {
            container: containerDef,
            retryAttempts: 3,
            retryStrategies: [
                batch.RetryStrategy.of(batch.Action.EXIT, batch.Reason.CANNOT_PULL_CONTAINER),
            ],
        });

        // Define IAM Role for CloudWatch Event Rule
        const eventRole = new iam.Role(this, 'BatchEventRole', {
            assumedBy: new iam.ServicePrincipal('events.amazonaws.com'),
        });
        eventRole.addToPolicy(new iam.PolicyStatement({
            actions: ['batch:SubmitJob'],
            resources: [preprocessingJobQueue.jobQueueArn],
        }));

        // Create CloudWatch Event Rule
        const rule = new events.Rule(this, 'S3EventRule', {
            eventPattern: {
                source: ['aws.s3'],
                detail: {
                    eventSource: ['s3.amazonaws.com'],
                    eventName: ['PutObject'],
                    requestParameters: {
                        bucketName: [preprocessBucket.bucketName],
                    },
                },
            },
        });

        const preProcessingDLQ = new sqs.Queue(this, 'PreProcessingDLQ', {
            queueName: `${props.config.appName}-${props.config.envName}-pre-processing-dlq`,
            encryption: sqs.QueueEncryption.KMS_MANAGED,
        });

        NagSuppressions.addResourceSuppressions(
            preProcessingDLQ,
            [
                {
                    id: 'AwsSolutions-SQS3',
                    reason: 'The DLQ is declared in the batch target'
                },
            ],
            true
        );

        NagSuppressions.addResourceSuppressions(
            preProcessingDLQ,
            [
                {
                    id: 'AwsSolutions-SQS4',
                    reason: 'The queue does not need SSL'
                },
            ],
            true
        );

        const batchTarget = new targets.BatchJob(
            preprocessingJobQueue.jobQueueArn,
            preProcessingJobDefinition,
            preProcessingJobDefinition.jobDefinitionArn,
            preProcessingJobDefinition,
            {
                event: events.RuleTargetInput.fromObject({
                    Parameters: {},
                    ContainerOverrides: {
                        Command: [
                            'python3',
                            './pre-processing.py',
                            JSON.stringify({
                                eventName: events.EventField.fromPath('$.detail.eventName'),
                                bucketName: events.EventField.fromPath('$.detail.requestParameters.bucketName'),
                                objectKey: events.EventField.fromPath('$.detail.requestParameters.key'),
                            }),
                        ],
                    },
                }),
                deadLetterQueue: preProcessingDLQ,
            }
        );


        rule.addTarget(batchTarget);

        // Create a CloudTrail resource for capturing events.
        const eventsTrail = new cloudtrail.Trail(this, "S3EventsCloudTrail");
        // Add S3 selector for input bucket's object created events.
        eventsTrail.addS3EventSelector(
            [
                {
                    bucket: preprocessBucket
                },
            ],
            {
                readWriteType: cloudtrail.ReadWriteType.WRITE_ONLY,
            }
        );
    }
}

export { PreprocessStack };