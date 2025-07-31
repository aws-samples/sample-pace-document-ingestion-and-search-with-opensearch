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

import { AppConfig } from "./utils/config";
import { Duration, RemovalPolicy, Stack, StackProps } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as python from "@aws-cdk/aws-lambda-python-alpha";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as logs from "aws-cdk-lib/aws-logs";
import { RetentionDays } from "aws-cdk-lib/aws-logs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { ApiGatewayV2LambdaConstruct } from "./constructs/apigatewayv2-lambda-construct";
import * as apigwAuthorizers from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as cdk from "aws-cdk-lib";
import { NagSuppressions } from "cdk-nag";

export interface SearchStackProps extends StackProps {
    readonly config: AppConfig;
    readonly embeddingEndpointDictionary: { [Name: string]: string };
    readonly rerankEndpoint: string;
}

class SearchStack extends Stack {

    constructor(scope: Construct, id: string, props: SearchStackProps) {
        super(scope, id, props);

        const ssmPrefix = `${props.config.appName}/${props.config.envName}`

        const vpcId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/vpc/vpcId`);
        const vpc = ec2.Vpc.fromLookup(this, 'ImportedVPC', {
            vpcId: vpcId,
        });

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: "IAM wildcard allowed for action with no resource definition",
                },
            ],
            true,
        );

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: "AwsSolutions-L1",
                    reason: "Lambda needs to run in Python 3.11 since some of the libraries are not available for 3.12 yet",
                },
            ],
            true,
        );

        const importPrivateSubnet = (idSuffix: string, az: string, subnetType: string) => {
            const subnetId = ssm.StringParameter.valueFromLookup(
                this, `/${ssmPrefix}/network/vpc/${subnetType}/${az}`
            );
            return ec2.Subnet.fromSubnetAttributes(this, `${subnetType}${idSuffix}`, {
                subnetId,
                availabilityZone: az,
            });
        };

        // Import subnets
        const privateSubnet1 = importPrivateSubnet('1', `${props.config.awsDefaultRegion}a`, 'privateSubnet');
        const privateSubnet2 = importPrivateSubnet('2', `${props.config.awsDefaultRegion}b`, 'privateSubnet');
        const privateSubnet3 = importPrivateSubnet('3', `${props.config.awsDefaultRegion}c`, 'privateSubnet');

        const osDomainEndpoint = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/app/opensearch/endpoint`);
        const lambdaSecurityGroupId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/security-groups/lambdaSecurityGroup`);
        const lambdaSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(this, 'ImportedLambdaSG', lambdaSecurityGroupId);
        const osDomainARN = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/app/opensearch/arn`);
        const userPoolId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/idp/cognito/user-pool-id`);
        const userPoolClientId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/idp/cognito/user-pool-client-id`);
        // Get the UserPool object from the User Pool ID
        const userPool = cognito.UserPool.fromUserPoolId(this, 'UserPool', userPoolId);
        const userPoolClient = cognito.UserPoolClient.fromUserPoolClientId(this, 'UserPoolClient', userPoolClientId);

        const awsPowerToolsLayer = lambda.LayerVersion.fromLayerVersionArn(
            this,
            "AWSLambdaPowertoolsLayer",
            `arn:aws:lambda:${this.region}:017000801446:layer:AWSLambdaPowertoolsPythonV2-Arm64:42`,
        );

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
                OPENSEARCH_ENDPOINT: osDomainEndpoint,
                ENDPOINT_REGION: this.region,
                EMBEDDING_ENDPOINT_DICTIONARY: JSON.stringify(props.embeddingEndpointDictionary),
                RERANK_ENDPOINT: props.rerankEndpoint,
                SSM_PREFIX: `/${props.config.appName}/${props.config.envName}`,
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

        let endpointARNS: string[] = [];
        for (let modelId in props.embeddingEndpointDictionary) {
            endpointARNS.push(`arn:aws:sagemaker:${this.region}:${this.account}:endpoint/${props.embeddingEndpointDictionary[modelId]}`)
        }

        const searchLambdaRole = new iam.Role(this, "SearchLambdaRole", {
            assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
            inlinePolicies: {
                cloudwatchXRayLambdaPolicy: new iam.PolicyDocument({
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
                }),
                passLambdaRole: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                "iam:PassRole",
                            ],
                            resources: [
                                `arn:aws:iam::${props.config.awsAccountId}:role/${props.config.appName}-${props.config.envName}-opensearch-sagemaker-role`
                            ]
                        })
                    ]
                }),
                ssmParameterWritePolicy: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                "ssm:PutParameter",
                                "ssm:GetParameter",
                                "ssm:GetParameters",
                            ],
                            resources: [
                                "*"
                            ]
                        })
                    ]
                }),
                bedrockLambdaPolicy: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: ["bedrock:InvokeModel"],
                            resources: [
                                `arn:aws:bedrock:${this.region}::foundation-model/*`
                            ],
                        }),
                    ],
                }),
                sagemakerLambdaPolicy: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: ["sagemaker:InvokeEndpoint", "sagemaker:InvokeEndpointAsync"],
                            resources: endpointARNS
                        }),
                    ],
                }),
                eniLambdaPolicy: new iam.PolicyDocument({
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
                                '*',
                            ],
                        }),
                    ],
                }),
                osLambdaPolicy: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                "es:ESHttpGet",
                                "es:ESHttpHead",
                                "es:ESHttpPost",
                                "es:ESHttpDelete",
                                "es:Describe*",
                                "es:List*",
                                "es:Get*",
                                "es:Search*",
                                "es:ESHttpPut",
                            ],
                            resources: [
                                osDomainARN,
                                `${osDomainARN}/*`
                            ],
                        }),
                    ],
                }),
            },
        });

        // Explicitly grant SSM permissions
        searchLambdaRole.addToPolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    "ssm:GetParameter",
                    "ssm:GetParameters",
                    "ssm:GetParametersByPath"
                ],
                resources: ["*"],
            })
        );


        const listIndexLambda = new lambda.Function(this, 'listIndexLambdaLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'listIndexLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/search'),
            handler: 'index.list_indices_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'listIndexLambdaAlias', {
            aliasName: props.config.envName,
            version: listIndexLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const simpleTextSearchLambda = new lambda.Function(this, 'simpleTextSearchLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'simpleTextSearchLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/search'),
            handler: 'index.simple_text_search_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'simpleTextSearchLambdaAlias', {
            aliasName: props.config.envName,
            version: simpleTextSearchLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const singleVectorSearchLambda = new lambda.Function(this, 'singleVectorSearchLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'singleVectorSearchLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/search'),
            handler: 'index.single_vector_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'singleVectorSearchLambdaLambdaAlias', {
            aliasName: props.config.envName,
            version: singleVectorSearchLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const multiVectorSearchLambda = new lambda.Function(this, 'multiVectorSearchLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'multiVectorSearchLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/search'),
            handler: 'index.m_vector_search_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'multiVectorSearchLambdaAlias', {
            aliasName: props.config.envName,
            version: multiVectorSearchLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const hybridSearchLambda = new lambda.Function(this, 'hybridSearchLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'hybridSearchLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/search'),
            handler: 'index.hybrid_search_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'HybridSearchLambdaAlias', {
            aliasName: props.config.envName,
            version: hybridSearchLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const optionLambda = new lambda.Function(this, 'optionLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'optionLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/search'),
            handler: 'index.options',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'optionLambdaAlias', {
            aliasName: props.config.envName,
            version: optionLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const ragTextLambda = new lambda.Function(this, 'ragTextLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'ragTextLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/rag_bedrock'),
            handler: 'rag_text.rag_text_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'ragTextLambdaAlias', {
            aliasName: props.config.envName,
            version: ragTextLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const ragSingleVectorLambda = new lambda.Function(this, 'ragSingleVectorLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'ragSingleVectorLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/rag_bedrock'),
            handler: 'rag_single_vector.rag_single_vector_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'ragSingleVectorLambdaAlias', {
            aliasName: props.config.envName,
            version: ragSingleVectorLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const ragMultiVectorLambda = new lambda.Function(this, 'ragMultiVectorLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'ragMultiVectorLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/rag_bedrock'),
            handler: 'rag_multi_vector.rag_multi_vector_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'ragMultiVectorLambdaAlias', {
            aliasName: props.config.envName,
            version: ragMultiVectorLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const ragHybridLambda = new lambda.Function(this, 'ragHybridLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'ragHybridLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/rag_bedrock'),
            handler: 'rag_hybrid.rag_hybrid_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'ragHybridLambdaAlias', {
            aliasName: props.config.envName,
            version: ragHybridLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const intelligentSearchLambda = new lambda.Function(this, 'intelligentSearchLambda', {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'intelligentSearchLambdaLogGroup', {
                removalPolicy: RemovalPolicy.DESTROY,
                retention: RetentionDays.ONE_MONTH
            }),
            code: lambda.Code.fromAsset('./src/lambdas/rag_bedrock'),
            handler: 'intelligent_search.intelligent_search_handler',
            ...lambdaDefaults
        });
        new lambda.Alias(this, 'intelligentSearchLambdaAlias', {
            aliasName: props.config.envName,
            version: intelligentSearchLambda.currentVersion,
            // provisionedConcurrentExecutions: 3,
        });

        const setupNeuralPluginConnectorLambda = new lambda.Function(this, "SetupNeuralPluginConnectorLambda", {
            role: searchLambdaRole,
            logGroup: new logs.LogGroup(this, 'SetupNeuralPluginConnectorLogGroup', {
                removalPolicy: ['dev', 'test', 'qa'].includes(props.config.envName) ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
            }),
            code: lambda.Code.fromAsset("./src/lambdas/neural-plugin-setup"),
            handler: "index.lambda_handler",
            ...lambdaDefaults,
            // reservedConcurrentExecutions: 3,
        });


        const cognitoAuth = new apigwAuthorizers.HttpUserPoolAuthorizer("apiAuth", userPool, {
            userPoolClients: [userPoolClient],
            userPoolRegion: props.config.awsDefaultRegion,
            authorizerName: `${props.config.appName}-${props.config.envName}-search-api`
        });

        const searchHttpApi = new apigatewayv2.HttpApi(this, 'SearchHttpApi', {
            createDefaultStage: true,
            description: `API to run query search queries against OpenSearch data base for ${props.config.appName}-${props.config.envName}`
        });

        const logGroup = new logs.LogGroup(this, 'ApiGatewayAccessLogs', {
            removalPolicy: cdk.RemovalPolicy.DESTROY, // Only for testing, use a different policy for production
            retention: logs.RetentionDays.ONE_MONTH,
        });
        new apigatewayv2.CfnStage(this, 'AccessLogRole', {
            apiId: searchHttpApi.httpApiId,
            stageName: props.config.envName,
            accessLogSettings: {
                format: '{"requestId":"$context.requestId","ip":"$context.identity.sourceIp", "requestTime":"$context.requestTime", "httpMethod":"$context.httpMethod","routeKey":"$context.routeKey","status":"$context.status","protocol":"$context.protocol","responseLength":"$context.responseLength"}',
                destinationArn: logGroup.logGroupArn,
            },
            autoDeploy: true,
        });

        new ApiGatewayV2LambdaConstruct(this, 'optionSearchApi', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/options',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi,
        });

        new ApiGatewayV2LambdaConstruct(this, 'listIndicesSearchApi', {
            lambdaFn: listIndexLambda,
            routePath: '/v1/search/list-indices',
            methods: [apigatewayv2.HttpMethod.GET],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'listIndicesSearchApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/list-indices',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'querySearchApi', {
            lambdaFn: simpleTextSearchLambda,
            routePath: '/v1/search/text',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'querySearchApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/text',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'vectorSearchApi', {
            lambdaFn: singleVectorSearchLambda,
            routePath: '/v1/search/single-vector',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'vectorSearchApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/single-vector',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'multiSearchApi', {
            lambdaFn: multiVectorSearchLambda,
            routePath: '/v1/search/multi-search',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'multiSearchApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/multi-search',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'hybridSearchApi', {
            lambdaFn: hybridSearchLambda,
            routePath: '/v1/search/hybrid',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'hybridSearchApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/hybrid',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragTextApi', {
            lambdaFn: ragTextLambda,
            routePath: '/v1/search/rag-text',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragTextApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/rag-text',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragSingleVectorApi', {
            lambdaFn: ragSingleVectorLambda,
            routePath: '/v1/search/rag-single-vector',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragSingleVectorApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/rag-single-vector',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragMultiVectorApi', {
            lambdaFn: ragMultiVectorLambda,
            routePath: '/v1/search/rag-multi-vector',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragMultiVectorApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/rag-multi-vector',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragHybridApi', {
            lambdaFn: ragHybridLambda,
            routePath: '/v1/search/rag-hybrid',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'ragHybridApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/rag-hybrid',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'setupNeuralPluginApi', {
            lambdaFn: setupNeuralPluginConnectorLambda,
            routePath: '/v1/search/setup-neural-plugin',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'setupNeuralPluginApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/setup-neural-plugin',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        new ApiGatewayV2LambdaConstruct(this, 'intelligentSearchApi', {
            lambdaFn: intelligentSearchLambda,
            routePath: '/v1/search/intelligent-search',
            methods: [apigatewayv2.HttpMethod.POST],
            api: searchHttpApi,
            apiRouteAuthorizer: cognitoAuth
        });

        new ApiGatewayV2LambdaConstruct(this, 'intelligentSearchApi_options', {
            lambdaFn: optionLambda,
            routePath: '/v1/search/intelligent-search',
            methods: [apigatewayv2.HttpMethod.OPTIONS],
            api: searchHttpApi
        });

        NagSuppressions.addResourceSuppressions(
            searchHttpApi,
            [
                {
                    id: 'AwsSolutions-APIG4',
                    reason: "No authorization needed on API. We added UI authorization with OpenSearch and Cognito."
                },
            ],
            true
        );

        NagSuppressions.addResourceSuppressions(
            searchHttpApi,
            [
                {
                    id: 'AwsSolutions-APIG1',
                    reason: 'Access logging is not required for this testing deployment'
                },
            ],
            true
        );


        // export any cf outputs
        const apiUrl = `${searchHttpApi.httpApiId}.execute-api.${props.config.awsDefaultRegion}.amazonaws.com`;
        new cdk.CfnOutput(this, "GatewayUrl", {
            value: `https://${apiUrl}`,
        });

        new ssm.StringParameter(this, `searchApiEndpoint`, {
            parameterName: `/${ssmPrefix}/api/search/endpoint`,
            stringValue: `https://${apiUrl}`,
        });

        new ssm.StringParameter(this, 'searchLambdaRoleArn', {
            parameterName: `/${ssmPrefix}/iam-role/search-lambda`,
            stringValue: searchLambdaRole.roleArn
        });
    }
}

export { SearchStack }