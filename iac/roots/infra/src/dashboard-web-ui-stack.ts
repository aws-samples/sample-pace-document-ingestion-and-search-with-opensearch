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

import { Construct } from "constructs";
import * as cdk from "aws-cdk-lib";
import {CloudFrontS3WebSiteConstruct} from "./constructs/cloudfront-s3-website-construct";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import {AppConfig} from "./utils/config";
import * as ssm from "aws-cdk-lib/aws-ssm";
import { NagSuppressions } from "cdk-nag";

export interface DashboardWebUIStackProps extends cdk.StackProps {
    readonly config: AppConfig;

}

const defaultProps: Partial<DashboardWebUIStackProps> = {};

class DashboardWebUiStack extends cdk.Stack {
    /**
     * Name of the site bucket
     */
    public siteBucketName: string;
    /**
     * Arn of the site bucket
     */
    public siteBucketARN: string;

    /**
     * Website cloud Front Distribution
     */
    public cloudFrontDistribution: cloudfront.Distribution;

    constructor(scope: Construct, id: string, props: DashboardWebUIStackProps) {
        super(scope, id, props);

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

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: "There's no direct IAM Role being created in this stack. However, underlying construct might be deploying a lambda for resource provisioning",
                },
            ],
            true,
        );

        NagSuppressions.addStackSuppressions(
            this,
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "There's no direct IAM Role being created in this stack. However, underlying construct might be deploying a lambda for resource provisioning",
                },
            ],
            true,
        );

        /* eslint-disable @typescript-eslint/no-unused-vars */
        props = { ...defaultProps, ...props };

        const ssmPrefix = `${props.config.appName}/${props.config.envName}`

        // Frontend constructs with S3 hosting + WAF + API GW + Cognito
        const webAppBuildPath = "../../roots/dashboard-web-app/build";
        const cfWafWebAclArn = ssm.StringParameter.valueFromLookup(this, `/${ssmPrefix}/waf/arn`);
        const website = new CloudFrontS3WebSiteConstruct(this, "DashboardWebApp", {
            webSiteBuildPath: webAppBuildPath,
            webAclArn: cfWafWebAclArn,
        });

        this.siteBucketName = website.siteBucket.bucketName;
        this.siteBucketARN = website.siteBucket.bucketArn;
        this.cloudFrontDistribution = website.cloudFrontDistribution;

        // CloudFront distribution ID in SSM Parameter
        new ssm.StringParameter(this, 'CloudFrontDistributionId', {
            parameterName: `/${ssmPrefix}/cloudfront-distribution/id`,
            stringValue: website.cloudFrontDistribution.distributionId,
        });

        new ssm.StringParameter(this, 'distributionDomainName', {
            parameterName: `/${ssmPrefix}/cloudfront-distribution/domain`,
            stringValue: website.cloudFrontDistribution.distributionDomainName,
        });
    }
}

export { DashboardWebUiStack };