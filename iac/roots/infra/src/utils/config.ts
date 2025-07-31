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

export interface AppConfig {
    readonly appName: string;
    readonly envName: string;
    readonly awsAccountId: string;
    readonly awsDefaultRegion: string;
    readonly enableOncePerAccountResources: boolean;
    readonly hfModelIds: string;
    readonly cohereRerankModelId: string;
    readonly cohereRerankModelApiKey: string;
    readonly configureMultiTenant: boolean;
    readonly configureCustomDomain: boolean;
    readonly configureCustomDomainIpMonitoring: boolean;
    readonly customDomainHostedZoneId: string;
    readonly customDomainZoneName: string;
}

export async function getConfig(): Promise<AppConfig> {

    let config: AppConfig = {
        appName: process.env.APP_NAME as string,
        envName: process.env.ENV_NAME as string,
        awsAccountId: process.env.AWS_ACCOUNT_ID as string,
        awsDefaultRegion: process.env.AWS_DEFAULT_REGION as string,
        enableOncePerAccountResources: "true" === process.env.ENABLE_ONCE_PER_ACCOUNT_RESOURCES,
        hfModelIds: process.env.HF_MODEL_IDS as string,
        cohereRerankModelId: process.env.COHERE_RERANK_MODEL_ID as string,
        cohereRerankModelApiKey: process.env.COHERE_RERANK_MODEL_API_KEY as string,
        configureMultiTenant: "true" == process.env.CONFIGURE_MULTI_TENANT,
        configureCustomDomain: "true" == process.env.CONFIGURE_CUSTOM_DOMAIN,
        configureCustomDomainIpMonitoring: "true" == process.env.CONFIGURE_CUSTOM_DOMAIN_IP_MONITOR,
        customDomainHostedZoneId: process.env.CUSTOM_DOMAIN_HOSTED_ZONE_ID as string,
        customDomainZoneName: process.env.CUSTOM_DOMAIN_ZONE_NAME as string,
    };
    return config;
}
