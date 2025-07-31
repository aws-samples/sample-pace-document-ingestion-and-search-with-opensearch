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
import {Construct} from "constructs";
import {RemovalPolicy} from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ssm from 'aws-cdk-lib/aws-ssm';
import {AppConfig} from "./utils/config";
import * as opensearch from "aws-cdk-lib/aws-opensearchservice";
import * as iam from "aws-cdk-lib/aws-iam";
import * as kms from 'aws-cdk-lib/aws-kms';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as route53_targets from "aws-cdk-lib/aws-route53-targets";
import * as elb from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as lambda from "aws-cdk-lib/aws-lambda" // Added by cowburg@
import * as events from "aws-cdk-lib/aws-events" // Added by cowburg@
import * as events_targets from "aws-cdk-lib/aws-events-targets" // Added by cowburg@
import { NagSuppressions } from 'cdk-nag';



interface IdpConfig {
    readonly userPool: cognito.UserPool;
    readonly webClientUserPool: cognito.UserPoolClient;
    readonly userPoolId: string;
    readonly webClientId: string;
    readonly adminRoleArn: string;
    readonly limitedRoleArn: string;
    readonly identityPoolId: string;
    readonly cognitoDomain: string;
    readonly defaultAuthenticatedRoleArn: string;
    readonly defaultUnauthenticatedRoleArn: string;
    readonly openSearchCognitoAccessRole: iam.IRole;
}

export interface OsCLusterStackProps extends cdk.StackProps {
    readonly config: AppConfig;
    readonly idpConfig?: IdpConfig;
    readonly configureMultiTenant: boolean;
    readonly configureCustomDomain: boolean;
    readonly configureCustomDomainIpMonitor?: boolean;
    readonly customDomainHostedZoneId?: string;
    readonly customDomainZoneName?: string;
    readonly customDomainPrefix?: string;
}

const defaultProps: Partial<OsCLusterStackProps> = {};

export class OsClusterStack extends cdk.Stack {
    declare opensearchElbTargetGroup: elb.IApplicationTargetGroup;

    constructor(scope: Construct, id: string, props: OsCLusterStackProps) {
        super(scope, id, props);

        /* eslint-disable @typescript-eslint/no-unused-vars */
        props = {...defaultProps, ...props};

        /***
         Fetch Pre existing network configuration to deploy the OpenSearch cluster
         Assumption: Network Stack already pre deployed and Configured with 3 Availability Zone
         ***/
        const ssmPrefix = `${props.config.appName}/${props.config.envName}`

        //Import VPC
        const openSearchDomainVpc = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/vpc/vpcId`);
        const vpc = ec2.Vpc.fromLookup(this, 'ImportedVPC', {
            vpcId: openSearchDomainVpc,
        });
        // Import subnets
        const importSubnet = (idSuffix: string, az: string, subnetType: string) => {
            const subnetId = ssm.StringParameter.valueFromLookup(
                this, `/${ssmPrefix}/network/vpc/${subnetType}/${az}`
            );
            return ec2.Subnet.fromSubnetAttributes(this, `${subnetType}${idSuffix}`, {
                subnetId,
                availabilityZone: az,
            });
        };
        const privateSubnet1 = importSubnet('1', `${props.config.awsDefaultRegion}a`, 'privateSubnet');
        const privateSubnet2 = importSubnet('2', `${props.config.awsDefaultRegion}b`, 'privateSubnet');
        const privateSubnet3 = importSubnet('3', `${props.config.awsDefaultRegion}c`, 'privateSubnet');
        // Import Security Groups
        const opensearchSecurityGroupId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/security-groups/opensearchSecurityGroup`);
        const opensearchSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(this, 'ImportedOpenSearchSG', opensearchSecurityGroupId);

        // Create a KMS Key
        const osClusterStackKmsKey = new kms.Key(this, 'OsClusterStackKmsKey', {
            enableKeyRotation: true,
            alias: `alias/${props.config.appName}/${props.config.envName}-os-cluster-stack`,
            removalPolicy: RemovalPolicy.DESTROY,
            policy: new iam.PolicyDocument({
                statements: [
                    new iam.PolicyStatement({
                        actions: ['kms:*'],
                        principals: [new iam.AccountRootPrincipal()],
                        resources: [`arn:aws:kms:${this.region}:${this.account}:key/*`],
                    }),
                    // Ensure OpenSearch service has permissions to use the key
                    new iam.PolicyStatement({
                        actions: ['kms:Encrypt', 'kms:Decrypt', 'kms:ReEncrypt*', 'kms:GenerateDataKey*', 'kms:DescribeKey'],
                        principals: [new iam.ServicePrincipal('es.amazonaws.com')],
                        resources: [`arn:aws:kms:${this.region}:${this.account}:key/*`],
                    }),
                ],
            }),
        });

        NagSuppressions.addResourceSuppressions(
            osClusterStackKmsKey,
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "Managed policies are use for code simplicity",
                },
            ],
            true,
        );


        // Configure and deploy OpenSearch Domain
        let domainConfiguration: any = {
            DomainName: `${props.config.appName}-${props.config.envName}-domain`,
            vpc: vpc,
            vpcSubnets: [
                {
                    subnets: [privateSubnet1, privateSubnet2, privateSubnet3]
                }
            ],
            version: opensearch.EngineVersion.OPENSEARCH_2_15,
            nodeToNodeEncryption: true,
            tlsSecurityPolicy: opensearch.TLSSecurityPolicy.TLS_1_2,
            zoneAwareness: {
                enabled: true,
                availabilityZoneCount: 3,
            },
            encryptionAtRest: {
                enabled: true,
                kmsKey: osClusterStackKmsKey,
            },
            capacity: {
                masterNodes: 3,
                masterNodeInstanceType: "m6g.large.search",
                dataNodes: 6,
                dataNodeInstanceType: "r6g.8xlarge.search",
                multiAzWithStandbyEnabled: false
            },
            securityGroups: [opensearchSecurityGroup],
            enforceHttps: true,
            removalPolicy: ['dev', 'test', 'qa'].includes(props.config.envName) ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
            ebs: {
                volumeType: ec2.EbsDeviceVolumeType.PROVISIONED_IOPS_SSD,
                volumeSize: 128,
                iops: 3000,
                enabled: true
            },
            logging: {
                auditLogEnabled: props.configureMultiTenant,
                slowSearchLogEnabled: true,
                appLogEnabled: true,
                slowIndexLogEnabled: true,
            },
            accessPolicies: [
                new iam.PolicyStatement({
                    actions: ['es:*'],
                    effect: iam.Effect.ALLOW,
                    principals: [new iam.AnyPrincipal()],
                    resources: [`*`],
                }),
            ],
            advancedOptions: {
                'rest.action.multi.allow_explicit_index': 'true'
            },
        };

        // Add Fine grain access control configuration
        if(props.configureMultiTenant && props.idpConfig) {
            domainConfiguration = {
                ...domainConfiguration,
                // Cognito Auth Set Up
                cognitoDashboardsAuth: {
                    identityPoolId: props.idpConfig.identityPoolId,
                    userPoolId: props.idpConfig.userPoolId,
                    role: props.idpConfig.openSearchCognitoAccessRole,
                },
                fineGrainedAccessControl: {
                    masterUserArn: props.idpConfig.adminRoleArn,
                },
            }
        } else {
            domainConfiguration = {
                ...domainConfiguration,
                useUnsignedBasicAuth: true
            }
        }

        // Add custom domain configuration for dashboard access via ELB
        if(props.configureCustomDomain && props.customDomainHostedZoneId && props.customDomainZoneName && props.customDomainPrefix) {
            const customDomainHostedZone = route53.HostedZone.fromHostedZoneAttributes(this, "CustomDomainHostedZone", {
                // cowburg@ this will work differently in GS, but they have a mechanism for it
                hostedZoneId: props.customDomainHostedZoneId,
                zoneName: props.customDomainZoneName
            })
            const customDomainCertificate = new acm.Certificate(this, "OpenSearchDomainCertificate", {
                domainName: `${props.customDomainPrefix}.${props.customDomainZoneName}`,
                validation: acm.CertificateValidation.fromDns(customDomainHostedZone)
            });

            const publicSubnet1 = importSubnet('1', `${props.config.awsDefaultRegion}a`, 'publicSubnet');
            const publicSubnet2 = importSubnet('2', `${props.config.awsDefaultRegion}b`, 'publicSubnet');
            const publicSubnet3 = importSubnet('3', `${props.config.awsDefaultRegion}c`, 'publicSubnet');

            const opensearchElb = new elb.ApplicationLoadBalancer(this, "OpenSearchElb", {
                vpc: vpc,
                internetFacing: true,
                vpcSubnets: {
                    subnets: [publicSubnet1, publicSubnet2, publicSubnet3]
                }
            });

            const opensearchElbListener = new elb.ApplicationListener(this, "OpenSearchElbListener", {
                loadBalancer: opensearchElb,
                port: 443,
                open: true, // cowburg@ GS won't allow this, but they have mechanisms to open this up to GS Routable subnets
                certificates: [customDomainCertificate],
                sslPolicy: elb.SslPolicy.TLS12
            });

            this.opensearchElbTargetGroup = new elb.ApplicationTargetGroup(this, "OpenSearchElbTargetGroup", {
                port: 443,
                protocol: elb.ApplicationProtocol.HTTPS,
                targetType: elb.TargetType.IP,
                vpc: vpc,
                healthCheck: {
                    enabled: true,
                    path: "/_dashboards", // cowburg@ Swap to something better if we know of one, Q suggested "/_cluster/health" but I'm not sure it exists
                    healthyHttpCodes: "200,302"
                },
                deregistrationDelay: cdk.Duration.seconds(30),
            });

            opensearchElbListener.addAction("OpenSearchElbListenerAction", {
                action: elb.ListenerAction.forward([this.opensearchElbTargetGroup])
            });

            const customDomainRecord = new route53.ARecord(this, "CustomDomainRecord", {
                zone: customDomainHostedZone,
                recordName: props.customDomainPrefix,
                target: route53.RecordTarget.fromAlias(new route53_targets.LoadBalancerTarget(opensearchElb))
            });

            domainConfiguration = {
                ...domainConfiguration,
                customEndpoint: {
                    domainName: `${props.customDomainPrefix}.${props.customDomainZoneName}`,
                    // cowburg@ hostedZone: is an optional param here to have OpenSearch create the custom domain record but intentionally exclude it so we can resolve the custom domain to the ELB
                    certificate: customDomainCertificate
                }
            };
            opensearchSecurityGroup.connections.allowFrom(opensearchElb, ec2.Port.tcp(443), "Allow HTTPS from ELB");
        }

        const osDomain = new opensearch.Domain(this, "OpenSearchDomain", domainConfiguration);

        NagSuppressions.addResourceSuppressions(
            osDomain,
            [
                {
                    id: 'AwsSolutions-OS3',
                    reason: 'OpenSearch configurations have been checked against customer guardrails and they are alligned.'
                },
            ],
            true
        );

        NagSuppressions.addResourceSuppressions(
            osDomain,
            [
                {
                    id: 'AwsSolutions-OS5',
                    reason: 'OpenSearch configurations have been checked against customer guardrails and they are alligned.'
                },
            ],
            true
        );


        NagSuppressions.addResourceSuppressions(
            osDomain,
            [
                {
                    id: 'AwsSolutions-IAM4',
                    reason: "Managed Policies are used for code simplicity."
                },
            ],
            true
        );

        NagSuppressions.addResourceSuppressions(
            osDomain,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: "Log group name not know until after creation, therefore there is a need for  wildcard"
                },
            ],
            true
        );

        // This is required after the Domain is created
        if (props.configureCustomDomain && props.configureCustomDomainIpMonitor) {
            // Create a Lambda function in CDK based on the ./src/lambdas/ip-monitor/index.mjs which is triggered by an EventBridge schedule running every 5 minutes
            // In GS this Function may need to be VPC bound in which case we would need to add an elasticloadbalancing VPC Endpoint to the prototype but GS will have one deployed anyway I expect
            const opensearchIpMonitorFunction = new lambda.Function(this, "OpenSearchIpMonitorFunction", {
                runtime: lambda.Runtime.NODEJS_20_X,
                code: lambda.Code.fromAsset("./src/lambdas/ip-monitor"),
                handler: "index.handler",
                timeout: cdk.Duration.seconds(15),
                environment: {
                    "DOMAIN_NAME": osDomain.domainEndpoint,
                    "TARGET_GROUP_ARN": this.opensearchElbTargetGroup.targetGroupArn
                }
            });

            NagSuppressions.addResourceSuppressions(
                opensearchIpMonitorFunction,
                [
                    {
                        id: 'AwsSolutions-L1',
                        reason: "Lambda is using the latest runtime version."
                    },
                ],
                true
            );


            // Provide permission for the Lambda Function to perform elbv2 DescribeTargetHealth, RegisterTargets, and DeRegisterTargets
            opensearchIpMonitorFunction.addToRolePolicy(new iam.PolicyStatement({
                actions: [
                    "elasticloadbalancing:RegisterTargets",
                    "elasticloadbalancing:DeregisterTargets"
                ],
                effect: iam.Effect.ALLOW,
                resources: [this.opensearchElbTargetGroup.targetGroupArn]
            }));
            opensearchIpMonitorFunction.addToRolePolicy(new iam.PolicyStatement({
                actions: [
                    "elasticloadbalancing:DescribeTargetHealth"
                ],
                effect: iam.Effect.ALLOW,
                resources: [`arn:aws:elasticloadbalancing:${this.region}:${this.account}:targetgroup/*`]
            }));

            NagSuppressions.addResourceSuppressions(
                opensearchIpMonitorFunction.role as iam.Role,
                [
                    {
                        id: 'AwsSolutions-IAM4',
                        reason: "Wildcard is limited to the resources created in this account in this region."
                    },
                ],
                true
            );



            const opensearchIpMonitorSchedule = new events.Rule(this, "OpenSearchIpMonitorSchedule", {
                schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
                targets: [new events_targets.LambdaFunction(opensearchIpMonitorFunction)]
            })


        }

        /***
         Multi Tenant and Fine Grain Access Control Configuration for Cognito as an IDP
         ***/
        if(props.configureMultiTenant && props.idpConfig)  {
            // Custom resource to retrieve the App Client Id value that OpenSearch creates once it has been configured to use cognito for authentication
            const awsCustomResource = new cr.AwsCustomResource(this, 'myResource', {
                onCreate: {
                    service: 'CognitoIdentityServiceProvider',
                    action: 'ListUserPoolClients',
                    parameters: {
                        UserPoolId: props.idpConfig.userPoolId,
                        MaxResults: "5",
                    },
                    physicalResourceId: cr.PhysicalResourceId.of(Date.now().toString()),
                },
                onUpdate: {
                    service: 'CognitoIdentityServiceProvider',
                    action: 'ListUserPoolClients',
                    parameters: {
                        UserPoolId: props.idpConfig.userPoolId,
                        MaxResults: "5",
                    },
                    physicalResourceId: cr.PhysicalResourceId.of(Date.now().toString()),
                },
                policy: cr.AwsCustomResourcePolicy.fromSdkCalls({resources: cr.AwsCustomResourcePolicy.ANY_RESOURCE})
            });

            NagSuppressions.addResourceSuppressions(
                awsCustomResource,
                [
                    {
                        id: 'AwsSolutions-IAM5',
                        reason: "Wildcard is limited to the resources created in this account in this region."
                    },
                ],
                true
            );


            awsCustomResource.node.addDependency(osDomain);

            // Create variables that will store the output of the previous resource, need the opensearch client id to pass to cfnIdentityPoolRoleAttachment
            const opensearchClientId = awsCustomResource.getResponseField('UserPoolClients.0.ClientId');
            const opensearchClientId2 = awsCustomResource.getResponseField('UserPoolClients.1.ClientId');
            // Create a role mapping between OpenSearch roles and Cognito IDP roles
            new cognito.CfnIdentityPoolRoleAttachment(this, "IdentityPoolRoleAttachment", {
                identityPoolId: props.idpConfig.identityPoolId,
                roles: {
                    "authenticated": props.idpConfig.defaultAuthenticatedRoleArn,
                    "unauthenticated": props.idpConfig.defaultUnauthenticatedRoleArn,
                },
                roleMappings: {
                    roleMappingsKey1: {
                        type: 'Token',
                        ambiguousRoleResolution: "Deny",
                        identityProvider: `${props.idpConfig.userPool.userPoolProviderName}:${opensearchClientId}`,
                        rulesConfiguration: {
                            rules: [
                                {
                                    claim: 'cognito:preferred_role',
                                    matchType: 'Equals',
                                    roleArn: props.idpConfig.adminRoleArn,
                                    value: 'Admin'
                                },
                                {
                                    claim: 'cognito:preferred_role',
                                    matchType: 'Equals',
                                    roleArn: props.idpConfig.limitedRoleArn,
                                    value: 'Limited'
                                },
                            ]
                        }
                    },
                    roleMappingsKey2: {
                        type: 'Token',
                        ambiguousRoleResolution: "Deny",
                        identityProvider: `${props.idpConfig.userPool.userPoolProviderName}:${opensearchClientId2}`,
                        rulesConfiguration: {
                            rules: [
                                {
                                    claim: 'cognito:preferred_role',
                                    matchType: 'Equals',
                                    roleArn: props.idpConfig.adminRoleArn,
                                    value: 'Admin'
                                },
                                {
                                    claim: 'cognito:preferred_role',
                                    matchType: 'Equals',
                                    roleArn: props.idpConfig.limitedRoleArn,
                                    value: 'Limited'
                                },
                            ]
                        }
                    }
                }
            }).node.addDependency(awsCustomResource);
        }
        /***
         END OF Multi Tenant Configuration
         ***/


        // Store Domain and arn into SSM
        new ssm.StringParameter(this, `osDomainEndpoint`, {
            parameterName: `/${ssmPrefix}/app/opensearch/endpoint`,
            stringValue: osDomain.domainEndpoint
        });

        new ssm.StringParameter(this, `osDomainName`, {
            parameterName: `/${ssmPrefix}/app/opensearch/name`,
            stringValue: osDomain.domainName
        });

        new ssm.StringParameter(this, `osDomainARN`, {
            parameterName: `/${ssmPrefix}/app/opensearch/arn`,
            stringValue: osDomain.domainArn
        });

        new cdk.CfnOutput(this, "domainEndpoint", {
            value: osDomain.domainEndpoint
        });

        if (props.configureCustomDomain) {
            new ssm.StringParameter(this, `OpenSearchCustomDomain`, {
                parameterName: `/${ssmPrefix}/app/opensearch/custom-domain`,
                stringValue: `${props.customDomainPrefix}.${props.customDomainZoneName}`
            });

            new cdk.CfnOutput(this, 'configureCustomDomain', {
                value: `https://${props.customDomainPrefix}.${props.customDomainZoneName}/_dashboards`
            });
        }

        NagSuppressions.addResourceSuppressionsByPath(
            this,
            `/${props.config.appName}-${props.config.envName}-os-cluster/AWS679f53fac002430cb0da5b7982bd2287/ServiceRole/Resource`,
            [
                {
                    id: 'AwsSolutions-IAM4',
                    reason: "Custom Resource uses AWS managed policy for Lambda execution which is acceptable for this use case"
                }
            ]
        );

        NagSuppressions.addResourceSuppressionsByPath(
            this,
            `/${props.config.appName}-${props.config.envName}-os-cluster/AWS679f53fac002430cb0da5b7982bd2287/ServiceRole/DefaultPolicy/Resource`,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: "Policy is being created by CDK and it is limited to specific actions with KMS such as Describe and List"
                }
            ]
        );

    }

}

