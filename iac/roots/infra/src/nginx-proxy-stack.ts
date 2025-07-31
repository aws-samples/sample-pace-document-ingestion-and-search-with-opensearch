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

import {AppConfig} from "./utils/config";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as iam from "aws-cdk-lib/aws-iam";
import { NagSuppressions } from "cdk-nag";

export interface BastionHostStackProps extends cdk.StackProps {
    readonly config: AppConfig;
}

export class NginxProxyStack extends cdk.Stack {

    constructor(scope: Construct, id: string, props: BastionHostStackProps) {
        super(scope, id, props);

        const ssmPrefix = `${props.config.appName}/${props.config.envName}`

        const vpcId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/vpc/vpcId`);
        const vpc = ec2.Vpc.fromLookup(this, 'ImportedVPC', {
            vpcId: vpcId,
        });
        const importPrivateSubnet = (idSuffix: string, az: string, subnetType: string) => {
            const subnetId = ssm.StringParameter.valueFromLookup(
                this, `/${ssmPrefix}/network/vpc/${subnetType}/${az}`
            );
            return ec2.Subnet.fromSubnetAttributes(this, `${subnetType}${idSuffix}`, {
                subnetId,
                availabilityZone: az,
            });
        };
        const publicSubnet1 = importPrivateSubnet('1', `${props.config.awsDefaultRegion}a`, 'publicSubnet');
        const publicSubnet2 = importPrivateSubnet('2', `${props.config.awsDefaultRegion}b`, 'publicSubnet');
        const publicSubnet3 = importPrivateSubnet('3', `${props.config.awsDefaultRegion}c`, 'publicSubnet');
        const bastionSecurityGroupId = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/network/security-groups/bastionSecurityGroup`);
        const bastionSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(this, 'ImportedBastionSG', bastionSecurityGroupId);
        const osDomainARN = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/app/opensearch/arn`);
        const cognitoDomain = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/idp/opensearch/cognito-domain-url`);
        const openSearchEndpoint = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/app/opensearch/endpoint`);

        const nginxProxyRole = new iam.Role(this, 'NginxProxyRole', {
            assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')
            ],
            inlinePolicies: {
                osPolicy: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [ "es:*" ],
                            resources: [ osDomainARN, `${osDomainARN}/*` ],
                        }),
                    ],
                }),
            },
        })
        NagSuppressions.addResourceSuppressions(
            nginxProxyRole,
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "Managed Policies are use for code simplicity",
                },
            ],
            true,
        );

        NagSuppressions.addResourceSuppressions(
            nginxProxyRole,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: "Wildcard is use for Opensearch for code simplicity, otherwise it will be a long list of actions. Nginx needs full access to OS. Also, actions are restrained to the domain being created by the stack.",
                },
            ],
            true,
        );

        const host = '\\$host';
        // resolver = your primary CIDR block's base IP plus two
        const userData = ec2.UserData.forLinux();
        userData.addCommands(
            'dnf install -y nginx',
            'systemctl start nginx',
            'systemctl enable nginx',
            'cat > /etc/nginx/conf.d/default.conf << EOF',
            `server {
                listen 443 ssl;
                server_name ${host};
                rewrite ^/$ https://${host}/_dashboards redirect;
                resolver 172.31.0.2 ipv6=off valid=5s;
              
                ssl_certificate           /etc/nginx/cert.crt;
                ssl_certificate_key       /etc/nginx/cert.key;
              
                ssl_session_cache  builtin:1000  shared:SSL:10m;
                ssl_protocols  TLSv1 TLSv1.1 TLSv1.2;
                ssl_ciphers HIGH:!aNULL:!eNULL:!EXPORT:!CAMELLIA:!DES:!MD5:!PSK:!RC4;
                ssl_prefer_server_ciphers on;
              
                location ^~ /_dashboards {
              
                  # Forward requests to Dashboards
                  proxy_pass https://${openSearchEndpoint};
              
                  # Handle redirects to Cognito
                  proxy_redirect https://${cognitoDomain}.auth.${props.config.awsDefaultRegion}.amazoncognito.com https://${host};
              
                  # Handle redirects to Dashboards
                  proxy_redirect https://${openSearchEndpoint} https://${host};
              
                  # Update cookie domain and path
                  proxy_cookie_domain ${openSearchEndpoint} ${host};
                  proxy_cookie_path ~*^/$ /_dashboards/;
              
                  # Response buffer settings
                  proxy_buffer_size 128k;
                  proxy_buffers 4 256k;
                  proxy_busy_buffers_size 256k;
                } 
              
                location ~ \/(log|sign|fav|forgot|change|saml|oauth2|confirm) {
              
                  # Forward requests to Cognito
                  proxy_pass https://${cognitoDomain}.auth.${props.config.awsDefaultRegion}.amazoncognito.com;
              
                  # Handle redirects to Dashboards
                  proxy_redirect https://${openSearchEndpoint} https://${host};
              
                  # Handle redirects to Cognito
                  proxy_redirect https://${cognitoDomain}.auth.${props.config.awsDefaultRegion}.amazoncognito.com https://${host};
              
                  proxy_cookie_domain ${cognitoDomain}.auth.${props.config.awsDefaultRegion}.amazoncognito.com ${host};
                }
              }`,
            'EOF',
            'openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
                -keyout /etc/nginx/cert.key -out /etc/nginx/cert.crt \
                -subj "/"',
            'systemctl restart nginx.service'
        );

        const nginxProxyInstance = new ec2.Instance(this, "NginxProxyInstance", {
            vpc,
            securityGroup: bastionSecurityGroup,
            instanceType: ec2.InstanceType.of(ec2.InstanceClass.M5D, ec2.InstanceSize.LARGE),
            vpcSubnets: { subnets: [ publicSubnet1, publicSubnet2, publicSubnet3 ] },
            machineImage: ec2.MachineImage.latestAmazonLinux2023(),
            role: nginxProxyRole,
            userDataCausesReplacement: true,
            // ADD User data script
            userData: userData,
            blockDevices: [
                {
                    deviceName: "/dev/xvda",
                    volume: ec2.BlockDeviceVolume.ebs(64, {
                        encrypted: true,
                    }),
                },
            ],
        });

        NagSuppressions.addResourceSuppressions(
            nginxProxyInstance,
            [
                {
                    id: "AwsSolutions-EC28",
                    reason: "The instance doesn't need to have a ASG, this only a POC.",
                },
            ],
            true,
        );

        NagSuppressions.addResourceSuppressions(
            nginxProxyInstance,
            [
                {
                    id: "AwsSolutions-EC29",
                    reason: "The instance doesn't need to have a ASG, this only a POC.",
                },
            ],
            true,
        );

    }
}
