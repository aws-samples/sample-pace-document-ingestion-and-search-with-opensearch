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
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as iam from "aws-cdk-lib/aws-iam";
import { AppConfig } from "./utils/config";
import { Construct } from "constructs";
import * as cognito from "aws-cdk-lib/aws-cognito";
import { NagSuppressions } from "cdk-nag";

export interface IdpStackProps extends cdk.StackProps {
    readonly config: AppConfig;
}

const defaultProps: Partial<IdpStackProps> = {};

export class CognitoIdpStack extends cdk.Stack {

    public userPool: cognito.UserPool;
    public webClientUserPool: cognito.UserPoolClient;
    public userPoolId: string;
    public webClientId: string;
    public adminRoleArn: string;
    public limitedRoleArn: string;
    public identityPoolId: string;
    public cognitoDomain: string;
    public defaultAuthenticatedRoleArn: string;
    public defaultUnauthenticatedRoleArn: string;
    public openSearchCognitoAccessRole: iam.IRole;

    constructor(scope: Construct, id: string, props: IdpStackProps) {
        super(scope, id, props);

        /* eslint-disable @typescript-eslint/no-unused-vars */
        props = { ...defaultProps, ...props };

        const ssmPrefix = `${props.config.appName}/${props.config.envName}`;

        const userPool = new cognito.UserPool(this, `UserPool`, {
            userPoolName: `${props.config.appName}-${props.config.envName}-user-pool`,
            selfSignUpEnabled: false,
            autoVerify: { email: true },
            userVerification: {
                emailSubject: `Verify your email ${props.config.appName.toUpperCase()}-${props.config.envName.toUpperCase()}`,
                emailBody:
                    `Hello {email}, Thanks for signing up to ${props.config.appName.toUpperCase()}-${props.config.envName.toUpperCase()}, Your verification code is {####}`,
                emailStyle: cognito.VerificationEmailStyle.CODE,
                smsMessage:
                    `Hello {email}, Thanks for signing up to ${props.config.appName.toUpperCase()}-${props.config.envName.toUpperCase()}, Your verification code is {####}`,
            },
            passwordPolicy: {
                minLength: 8,
                requireDigits: true,
                requireUppercase: true,
                requireSymbols: true,
                requireLowercase: true,
            },
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            signInAliases: {
                email: true,
                username: false
            },
            standardAttributes: {
                email: {
                    mutable: true,
                    required: true,
                },
            },
            advancedSecurityMode: cognito.AdvancedSecurityMode.ENFORCED,
        });

        NagSuppressions.addResourceSuppressions(
            userPool,
            [
                {
                    id: 'AwsSolutions-COG2',
                    reason: 'This is a POC, there is not need for MFA'
                },
            ],
            true
        );

        const userPoolDomain = userPool.addDomain(`UserPoolDomain`, {
            cognitoDomain: {
                domainPrefix: `${props.config.appName}-${props.config.envName}-${props.config.awsAccountId}`,
            },
        });

        // you need to configure an initial client when you create a cognito user pool
        // OpenSearch creates another, confidential client when it is configured to use cognito
        const userPoolWebClient = new cognito.UserPoolClient(this, `UserPoolWebClient`, {
            generateSecret: false,
            userPool: userPool,
            userPoolClientName: `${props.config.appName}-${props.config.envName}-web-client`,
            authFlows: {
                userPassword: true,
                userSrp: true,
                custom: true,
            },
        });

        const identityPool = new cognito.CfnIdentityPool(this, `IdentityPool`, {
            identityPoolName: `${props.config.appName}-${props.config.envName}-identity-pool`,
            // this needs to be true as an initial configuration
            // once OpenSearch is configured to use this (unauthenticated identities), it gets disabled automatically
            allowUnauthenticatedIdentities: true,
            cognitoIdentityProviders: [
                {
                    clientId: userPoolWebClient.userPoolClientId,
                    providerName: userPool.userPoolProviderName,
                },
            ],
        });

        NagSuppressions.addResourceSuppressions(
            identityPool,
            [
                {
                    id: 'AwsSolutions-COG7',
                    reason: 'It will be disabled when Opensearch configurations allow unathenticated identities'
                },
            ],
            true
        );

        // Create the opensearch-sagemaker-role
        const openSearchSagemakerRole = new iam.Role(this, `OpenSearchSageMakerRole`, {
            assumedBy: new iam.ServicePrincipal('opensearchservice.amazonaws.com'),
            roleName: `${props.config.appName}-${props.config.envName}-opensearch-sagemaker-role`,
            inlinePolicies: {
                sagemaker: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: ['sagemaker:InvokeEndpointAsync', 'sagemaker:InvokeEndpoint'],
                            resources: [`arn:aws:sagemaker:${this.region}:${this.account}:endpoint/*`],
                        })
                    ]
                })
            }
        });

        NagSuppressions.addResourceSuppressions(
            openSearchSagemakerRole,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: 'Opensearch has only access to the resources in the region in this account'
                },
            ],
            true
        );

        //no permissions attached to unauthenticated role
        //only exists for initial state of cognito prior to OpenSearch usage
        const unauthenticatedRole = new iam.Role(this, `CognitoDefaultUnauthenticatedRole`, {
            assumedBy: new iam.FederatedPrincipal(
                'cognito-identity.amazonaws.com',
                {
                    StringEquals: {
                        'cognito-identity.amazonaws.com:aud': identityPool.ref,
                    },
                    'ForAnyValue:StringLike': {
                        'cognito-identity.amazonaws.com:amr': 'unauthenticated',
                    },
                },
                'sts:AssumeRoleWithWebIdentity'
            ),
            roleName: `${props.config.appName}-${props.config.envName}-cognito-default-unauthenticated-role`,
            description: 'Cognito Default Unauthenticated role',
        });

        const authenticatedRole = new iam.Role(this, `CognitoDefaultAuthenticatedRole`, {
            assumedBy: new iam.FederatedPrincipal(
                'cognito-identity.amazonaws.com',
                {
                    StringEquals: {
                        'cognito-identity.amazonaws.com:aud': identityPool.ref,
                    },
                    'ForAnyValue:StringLike': {
                        'cognito-identity.amazonaws.com:amr': 'authenticated',
                    },
                },
                'sts:AssumeRoleWithWebIdentity'
            ),
            roleName: `${props.config.appName}-${props.config.envName}-cognito-default-authenticated-role`,
            description: 'Cognito Default Authenticated role',
            inlinePolicies: {
                cognito: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: ["cognito-identity:GetCredentialsForIdentity"],
                            resources: [`arn:aws:cognito-identity:${this.region}:${this.account}:identitypool/*`],
                        })
                    ]
                })
            }
        });

        NagSuppressions.addResourceSuppressions(
            authenticatedRole,
            [
                {
                    id: 'AwsSolutions-IAM5',
                    reason: 'It has only access to the resources into this account in this region.'
                },
            ],
            true
        );

        // Create the Master role
        const adminRole = new iam.Role(this, `AdminOpenSearchUserRole`, {
            assumedBy: new iam.FederatedPrincipal(
                'cognito-identity.amazonaws.com',
                {
                    StringEquals: {
                        'cognito-identity.amazonaws.com:aud': identityPool.ref,
                    },
                    'ForAnyValue:StringLike': {
                        'cognito-identity.amazonaws.com:amr': 'authenticated',
                    },
                },
                'sts:AssumeRoleWithWebIdentity'
            ),
            roleName: `${props.config.appName}-${props.config.envName}-admin-opensearch-role`,
            description: 'Admin Open Search user role with full_access permission to the cluster',
            inlinePolicies: {
                passLambdaRole: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                "iam:PassRole",
                            ],
                            resources: [
                                openSearchSagemakerRole.roleArn
                            ]
                        })
                    ]
                })
            }
        });

        // Create the Limited role
        const limitedUserRole = new iam.Role(this, `LimitedOpenSearchUserRole`, {
            assumedBy: new iam.FederatedPrincipal(
                'cognito-identity.amazonaws.com',
                {
                    StringEquals: {
                        'cognito-identity.amazonaws.com:aud': identityPool.ref,
                    },
                    'ForAnyValue:StringLike': {
                        'cognito-identity.amazonaws.com:amr': 'authenticated',
                    },
                },
                'sts:AssumeRoleWithWebIdentity'
            ),
            roleName: `${props.config.appName}-${props.config.envName}-limited-opensearch-role`,
            description: 'User with limited privilege to Open Search cluster',
        });

        const adminGroup = new cognito.CfnUserPoolGroup(this, `${props.config.appName}-${props.config.envName}-AdminUserPoolGroup`, {
            userPoolId: userPool.userPoolId,
            groupName: "Admin",
            description: "Admin User Pool Group",
            roleArn: adminRole.roleArn
        });

        const limitedGroup = new cognito.CfnUserPoolGroup(this, `${props.config.appName}-${props.config.envName}-LimitedUserPoolGroup`, {
            userPoolId: userPool.userPoolId,
            groupName: "Investment_Banking",
            description: "Investment Banking User Pool Group",
            roleArn: limitedUserRole.roleArn
        });

        // A role that allows Amazon OpenSearch Service to configure your user pool and identity pool. It must have the AmazonESCognitoAccess policy attached to it.
        const cognitoAccessForAmazonOpenSearchRole = new iam.Role(this, `${props.config.appName}-${props.config.envName}-CognitoAccessForAmazonOpenSearch`, {
            assumedBy: new iam.ServicePrincipal('es.amazonaws.com'),
            description: 'Role for OpenSearch Service to access Cognito',
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonOpenSearchServiceCognitoAccess'),
            ],
        });

        // // Create a new user in the User Pool
        // const adminUser = new cognito.CfnUserPoolUser(this, 'AdminCognitoUser', {
        //     userPoolId: userPool.userPoolId,
        //     username: 'admin',
        //     userAttributes: [
        //         { name: 'email', value: 'admin@osdemo.com' },
        //     ],
        // })

        // Attach the new user to the "Admin" group
        // new cognito.CfnUserPoolUserToGroupAttachment(this, 'AdminUserToAdminGroup', {
        //     userPoolId: userPool.userPoolId,
        //     groupName: adminGroup.groupName ?? "",
        //     username: adminUser.username ?? "",
        // });

        // Create a new user in the User Pool
        // const limitedUser = new cognito.CfnUserPoolUser(this, 'limitedUserCognitoUser', {
        //     userPoolId: userPool.userPoolId,
        //     username: 'dev',
        //     userAttributes: [
        //         { name: 'email', value: 'dev@osdemo.com' },
        //     ],
        // });

        // // Attach the new user to the "Admin" group
        // new cognito.CfnUserPoolUserToGroupAttachment(this, 'LimitedUserToLimitedGroup', {
        //     userPoolId: userPool.userPoolId,
        //     groupName: limitedGroup.groupName ?? "",
        //     username: limitedUser.username as string,
        // });

        NagSuppressions.addResourceSuppressions(
            cognitoAccessForAmazonOpenSearchRole,
            [
                {
                    id: 'AwsSolutions-IAM4',
                    reason: 'We are using Managed Policies for code simplicity.'
                },
            ],
            true
        );

        new cdk.CfnOutput(this, "UserPoolId", {
            value: userPool.userPoolId,
        });
        new cdk.CfnOutput(this, "WebClientId", {
            value: userPoolWebClient.userPoolClientId,
        });

        // assign public properties
        this.userPool = userPool;
        this.webClientUserPool = userPoolWebClient;
        this.userPoolId = userPool.userPoolId;
        this.webClientId = userPoolWebClient.userPoolClientId;
        this.adminRoleArn = adminRole.roleArn;
        this.limitedRoleArn = limitedUserRole.roleArn;
        this.identityPoolId = identityPool.ref;
        this.cognitoDomain = userPoolDomain.domainName;
        this.defaultAuthenticatedRoleArn = authenticatedRole.roleArn;
        this.defaultUnauthenticatedRoleArn = unauthenticatedRole.roleArn;
        this.openSearchCognitoAccessRole = cognitoAccessForAmazonOpenSearchRole;

        new ssm.StringParameter(this, 'CognitoDomainUrl', {
            parameterName: `/${ssmPrefix}/idp/opensearch/cognito-domain-url`,
            stringValue: this.cognitoDomain
        });

        new ssm.StringParameter(this, 'CognitoUserPool', {
            parameterName: `/${ssmPrefix}/idp/cognito/user-pool-id`,
            stringValue: this.userPoolId
        });
        new ssm.StringParameter(this, 'CognitoUserPoolClientId', {
            parameterName: `/${ssmPrefix}/idp/cognito/user-pool-client-id`,
            stringValue: this.webClientId
        });

        new ssm.StringParameter(this, 'adminRoleArn', {
            parameterName: `/${ssmPrefix}/iam-role/admin-role`,
            stringValue: adminRole.roleArn
        });

        new ssm.StringParameter(this, 'limitedUserRoleArn', {
            parameterName: `/${ssmPrefix}/iam-role/limited-user-role`,
            stringValue: limitedUserRole.roleArn
        });

        new ssm.StringParameter(this, 'openSearchSagemakerRoleArn', {
            parameterName: `/${ssmPrefix}/iam-role/opensearch-sagemaker-role`,
            stringValue: openSearchSagemakerRole.roleArn
        });
    }

}