#!/usr/bin/env node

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
import "source-map-support/register";
import { getConfig } from "./utils/config";
import { VPCNetworkStack } from "./vpc-network-stack";
import { CfWafStack } from "./cf-waf-stack";
import { DashboardWebUiStack } from "./dashboard-web-ui-stack";
import { IngestionStack } from "./ingestion-stack";
import { NginxProxyStack } from "./nginx-proxy-stack";
import { EndpointStack } from "./endpoint-stack";
import { SearchStack } from "./search-stack";
import { CognitoIdpStack } from "./cognito-idp-stack";
import { PreprocessStack } from "./preprocess-stack";
import { OsClusterStack } from "./os-cluster-stack";
import { AwsSolutionsChecks } from 'cdk-nag'
import { Aspects } from 'aws-cdk-lib';



async function main() {
    const app = new cdk.App();

    // CDK NAG
    // cdk.Aspects.of(app).add(
    //     new AwsSolutionsChecks({
    //         verbose: false,
    //     }),
    // );

    //Load config, when ready start the app
    console.log("Loading Configurations...");
    const config = await getConfig();

    if (!config) {
        throw Error("Config is not defined.");
    }
    else {
        console.log(`Config is ${JSON.stringify(config)}.`);
    }


    cdk.Tags.of(app).add("App", config.appName);
    cdk.Tags.of(app).add("Env", config.envName);

    // Deploy Network Stack
    const networkStackName = `${config.appName}-${config.envName}-network`;
    const networkStack = new VPCNetworkStack(app, networkStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: networkStackName,
        config: config,
    });

    // Deploy Cognito IDP
    const cognitoIdpStackName = `${config.appName}-${config.envName}-cognito-idp`;
    const cognitoIdpStack = new CognitoIdpStack(app, cognitoIdpStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: cognitoIdpStackName,
        config: config,
    });

    // Deploy App Stack
    const osClusterStackName = `${config.appName}-${config.envName}-os-cluster`
    const osClusterStack = new OsClusterStack(app, osClusterStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: osClusterStackName,
        config: config,
        idpConfig: {
            userPool: cognitoIdpStack.userPool,
            webClientUserPool: cognitoIdpStack.webClientUserPool,
            userPoolId: cognitoIdpStack.userPoolId,
            webClientId: cognitoIdpStack.webClientId,
            identityPoolId: cognitoIdpStack.identityPoolId,
            cognitoDomain: cognitoIdpStack.cognitoDomain,
            adminRoleArn: cognitoIdpStack.adminRoleArn,
            limitedRoleArn: cognitoIdpStack.limitedRoleArn,
            defaultAuthenticatedRoleArn: cognitoIdpStack.defaultAuthenticatedRoleArn,
            defaultUnauthenticatedRoleArn: cognitoIdpStack.defaultUnauthenticatedRoleArn,
            openSearchCognitoAccessRole: cognitoIdpStack.openSearchCognitoAccessRole,
        },
        configureMultiTenant: config.configureMultiTenant,
        configureCustomDomain: config.configureCustomDomain,
        configureCustomDomainIpMonitor: config.configureCustomDomainIpMonitoring,
        customDomainHostedZoneId: config.customDomainHostedZoneId,
        customDomainPrefix: config.appName,
        customDomainZoneName: config.customDomainZoneName,
    });
    osClusterStack.addDependency(networkStack);

    // Deploy Endpoint Stack
    const endpointStackName = `${config.appName}-${config.envName}-endpoint`;
    const endpointStack = new EndpointStack(app, endpointStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        config,
        stackName: endpointStackName,
        embeddingModelList: config.hfModelIds.split(" "),
        rerankModelId: config.cohereRerankModelId,
        rerankModelApiKey: config.cohereRerankModelApiKey
    });
    endpointStack.addDependency(networkStack);
    endpointStack.addDependency(cognitoIdpStack);
    endpointStack.addDependency(osClusterStack);


    // Deploy Ingestion Stack
    const ingestionStackName = `${config.appName}-${config.envName}-ingestion`;
    const ingestionStack = new IngestionStack(app, ingestionStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: ingestionStackName,
        config: config,
        embeddingEndpointDictionary: endpointStack.embeddingEndpointDictionary
    });
    ingestionStack.addDependency(networkStack);
    ingestionStack.addDependency(endpointStack);
    ingestionStack.addDependency(osClusterStack);

    // Deploy Preprocessing Stack
    // const preprocessStackName = `${config.appName}-${config.envName}-preprocess`;
    // const preprocessStack = new PreprocessStack(app, preprocessStackName, {
    //     env: {
    //         account: config.awsAccountId,
    //         region: config.awsDefaultRegion,
    //     },
    //     stackName: preprocessStackName,
    //     config: config,
    //     embeddingEndpointDictionary: endpointStack.embeddingEndpointDictionary
    // });
    // preprocessStack.addDependency(networkStack);
    // preprocessStack.addDependency(endpointStack);
    // preprocessStack.addDependency(osClusterStack);


    // Deploy nginxProxy Stack
    const nginxProxyServerStackName = `${config.appName}-${config.envName}-nginx-proxy-server`
    const nginxProxyServerStack = new NginxProxyStack(app, nginxProxyServerStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: nginxProxyServerStackName,
        config: config,
    });
    nginxProxyServerStack.addDependency(networkStack);
    nginxProxyServerStack.addDependency(osClusterStack);

    // Search Stack deploys API helper to query the Open Search cluster
    const searchStackName = `${config.appName}-${config.envName}-search-api`
    const searchStack = new SearchStack(app, searchStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: searchStackName,
        config: config,
        embeddingEndpointDictionary: endpointStack.embeddingEndpointDictionary,
        rerankEndpoint: endpointStack.rerankEndpointName
    });
    searchStack.addDependency(networkStack);
    searchStack.addDependency(osClusterStack);

    // Deploy Waf for CloudFront - only us-east-1 is supported
    const cfWafStackName = `${config.appName}-${config.envName}-waf`;
    const cfWafStack = new CfWafStack(app, cfWafStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: cfWafStackName,
        config: config,
    });

    // Deploy Dashboard Web UI
    const dashboardStackName = `${config.appName}-${config.envName}-dashboard-web-ui`;
    const dashboardStack = new DashboardWebUiStack(app, dashboardStackName, {
        env: {
            account: config.awsAccountId,
            region: config.awsDefaultRegion,
        },
        stackName: dashboardStackName,
        config: config,
    });
    dashboardStack.addDependency(cfWafStack);

    app.synth();
}

main().then(r => { });
