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

import * as ec2 from "aws-cdk-lib/aws-ec2";
import { Stack } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as cdk from "aws-cdk-lib";
import {AppConfig} from "./utils/config";

export interface VPCNetworkStackProps extends cdk.StackProps {
    readonly config: AppConfig;
}

class VPCNetworkStack extends Stack {
    public readonly vpc: ec2.Vpc;
    public readonly opensearchSecurityGroup: ec2.SecurityGroup;
    public readonly lambdaSecurityGroup: ec2.SecurityGroup;
    public readonly bastionHostSecurityGroup: ec2.SecurityGroup;
    public readonly privateSubnets: ec2.ISubnet[];
    public readonly isolatedSubnets: ec2.ISubnet[];
    public readonly publicSubnets: ec2.ISubnet[];

    constructor(scope: Construct, id: string, props: VPCNetworkStackProps) {
        super(scope, id, props);

        const vpc_cidr_block = "172.31.0.0/16";
        const awsCorpPrefixListIds: { [region: string]: string } = {
            'us-east-1': 'pl-4e2ece27',
            'us-west-2': 'pl-5aa44133',
        };

        const vpc = new ec2.Vpc(this, "VPC", {
            natGateways: 3,
            ipAddresses: ec2.IpAddresses.cidr(vpc_cidr_block),
            enableDnsHostnames: true,
            enableDnsSupport: true,
            maxAzs: 3,
            subnetConfiguration: [
                {
                    name: "public",
                    subnetType: ec2.SubnetType.PUBLIC,
                    cidrMask: 24,
                },
                {
                    name: "private",
                    subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
                    cidrMask: 24,
                },
                {
                    name: "isolated",
                    subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
                    cidrMask: 24,
                },
            ],
            gatewayEndpoints: {
                S3: {
                    service: ec2.GatewayVpcEndpointAwsService.S3,
                },
            }
        });

        new ec2.FlowLog(this, 'VPCFlowLog', {
            resourceType: ec2.FlowLogResourceType.fromVpc(vpc),
        });

        // Adding Interface VPC Endpoints
        const vpceSecurityGroup = new ec2.SecurityGroup(this, 'VPCESecurityGroup', {
            vpc,
            allowAllOutbound: true
        });
        vpceSecurityGroup.addIngressRule(ec2.Peer.ipv4(vpc.vpcCidrBlock), ec2.Port.tcp(443), 'Allow HTTPS inbound from within VPC');

        const batchEndpoint = vpc.addInterfaceEndpoint('BatchEndpoint', {
            service: ec2.InterfaceVpcEndpointAwsService.BATCH,
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        const kmsEndpoint = vpc.addInterfaceEndpoint('KMSEndpoint', {
            service: ec2.InterfaceVpcEndpointAwsService.KMS,
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        const ssmEndpoint = vpc.addInterfaceEndpoint('SSMEndpoint', {
            service: ec2.InterfaceVpcEndpointAwsService.SSM,
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        const textractEndpoint = vpc.addInterfaceEndpoint('TextractEndpoint', {
            service: ec2.InterfaceVpcEndpointAwsService.TEXTRACT,
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        const apiGatewayEndpoint = vpc.addInterfaceEndpoint('APIGatewayEndpoint', {
            service: ec2.InterfaceVpcEndpointAwsService.APIGATEWAY,
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        const lambdaEndpoint = vpc.addInterfaceEndpoint('LambdaEndpoint', {
            service: ec2.InterfaceVpcEndpointAwsService.LAMBDA,
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        const ecsEndpoint = vpc.addInterfaceEndpoint('ECSEndpoint', {
            service: ec2.InterfaceVpcEndpointAwsService.ECS,
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        const bedrockVPCE = vpc.addInterfaceEndpoint('BedrockRuntimeInterfaceEndpoint', {
            service: new ec2.InterfaceVpcEndpointService(`com.amazonaws.${this.region}.bedrock-runtime`, 443),
            securityGroups: [vpceSecurityGroup],
            privateDnsEnabled: true,
        });

        // bastion host security group to expose opensearch dashboard UI
        const bastionSecurityGroup = new ec2.SecurityGroup(this,"BastionSecurityGroup", {
            vpc: vpc,
            allowAllOutbound: true,
            description: 'Bastion host security group'
        });
        // Lambda and OS security groups to enable communication between function and cluster
        const opensearchSecurityGroup = new ec2.SecurityGroup(this, "OpenSearchSecurityGroup", {
            vpc,
            allowAllOutbound: true,
            description: 'Opensearch cluster security group to filter communication with other application'
        });
        const lambdaSecurityGroup = new ec2.SecurityGroup(this, "LambdaSecurityGroup", {
            vpc,
            allowAllOutbound: true,
            description: 'Lambda security groups'
        });

        bastionSecurityGroup.addIngressRule(ec2.Peer.prefixList(awsCorpPrefixListIds[props.config.awsDefaultRegion]), ec2.Port.tcp(443),'Connect to Nginx Proxy from AWS Corp');
        opensearchSecurityGroup.addIngressRule(lambdaSecurityGroup, ec2.Port.allTraffic(), 'Allow all traffic from Lambdas to OpenSearch cluster');
        opensearchSecurityGroup.addIngressRule(bastionSecurityGroup, ec2.Port.tcp(443), 'Allow bastion host to access Opensearch via port 443');

        // Expose subnets
        const privateSubnets = vpc.selectSubnets({ subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS }).subnets;
        const isolatedSubnets = vpc.selectSubnets({ subnetType: ec2.SubnetType.PRIVATE_ISOLATED }).subnets;
        const publicSubnets = vpc.selectSubnets({ subnetType: ec2.SubnetType.PUBLIC }).subnets;

        this.vpc = vpc;
        this.opensearchSecurityGroup = opensearchSecurityGroup;
        this.lambdaSecurityGroup = lambdaSecurityGroup;
        this.bastionHostSecurityGroup = bastionSecurityGroup;
        this.privateSubnets = privateSubnets;
        this.isolatedSubnets = isolatedSubnets;
        this.publicSubnets = publicSubnets;

        // Store VPC ID in SSM Parameter
        const ssmPrefix = `${props.config.appName}/${props.config.envName}`
        new ssm.StringParameter(this, 'VpcIdParameter', {
            parameterName: `/${ssmPrefix}/network/vpc/vpcId`,
            stringValue: vpc.vpcId,
        });

        // Store subnet IDs by AZ for Private Subnets
        privateSubnets.forEach((subnet, index) => {
            new ssm.StringParameter(this, `PrivateSubnetParameter${index}`, {
                parameterName: `/${ssmPrefix}/network/vpc/privateSubnet/${subnet.availabilityZone}`,
                stringValue: subnet.subnetId,
            });
        });

        // Store subnet IDs by AZ for Isolated Subnets
        isolatedSubnets.forEach((subnet, index) => {
            new ssm.StringParameter(this, `IsolatedSubnetParameter${index}`, {
                parameterName: `/${ssmPrefix}/network/vpc/isolatedSubnet/${subnet.availabilityZone}`,
                stringValue: subnet.subnetId,
            });
        });

        // Store subnet IDs by AZ for Public Subnets
        publicSubnets.forEach((subnet, index) => {
            new ssm.StringParameter(this, `PublicSubnetParameter${index}`, {
                parameterName: `/${ssmPrefix}/network/vpc/publicSubnet/${subnet.availabilityZone}`,
                stringValue: subnet.subnetId,
            });
        });

        // Store OpenSearch Security Group ID in SSM Parameter
        new ssm.StringParameter(this, 'OpenSearchSecurityGroupId', {
            parameterName: `/${ssmPrefix}/network/security-groups/opensearchSecurityGroup`,
            stringValue: this.opensearchSecurityGroup.securityGroupId,
        });

        // Store Lambda Security Group ID in SSM Parameter
        new ssm.StringParameter(this, 'LambdaSecurityGroupId', {
            parameterName: `/${ssmPrefix}/network/security-groups/lambdaSecurityGroup`,
            stringValue: this.lambdaSecurityGroup.securityGroupId,
        });

        // Store Bastion HOst Security Group ID in SSM Parameter
        new ssm.StringParameter(this, 'BastionSecurityGroupId', {
            parameterName: `/${ssmPrefix}/network/security-groups/bastionSecurityGroup`,
            stringValue: this.bastionHostSecurityGroup.securityGroupId,
        });
    }
}

export { VPCNetworkStack };
