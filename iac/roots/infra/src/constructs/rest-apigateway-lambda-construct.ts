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
import * as apigw from "aws-cdk-lib/aws-apigateway";
import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";

export interface ApiGatewayLambdaConstructProps extends cdk.StackProps {
    /**
     * The lambda function
     */
    readonly lambdaFn: cdk.aws_lambda.Function;
    /**
     * The REST API resource path (e.g., "/myresource")
     */
    readonly resourcePath: string;
    /**
     * API methods supported by this resource (e.g., ["GET", "POST"])
     */
    readonly methods: string[];
    /**
     * The ApiGateway RestApi to attach the lambda
     */
    readonly restApi: apigw.RestApi;
    /**
     * Optional: The API Gateway authorizer to use for securing the API
     */
    readonly authorizer?: apigw.IAuthorizer;
}

const defaultProps: Partial<ApiGatewayLambdaConstructProps> = {};

/**
 * Deploys a lambda and attaches it to a resource on the AWS API Gateway (REST API)
 */
export class ApiGatewayLambdaConstruct extends Construct {
    constructor(parent: Construct, name: string, props: ApiGatewayLambdaConstructProps) {
        super(parent, name);

        props = { ...defaultProps, ...props };

        // Define a resource based on the provided path
        const resource = props.restApi.root.addResource(props.resourcePath);

        // Define lambda integration
        const lambdaIntegration = new apigw.LambdaIntegration(props.lambdaFn, {
            requestTemplates: { "application/json": '{ "statusCode": "200" }' }
            // Add any other configurations for the integration
        });

        // Add methods to the resource, utilizing the lambda integration
        props.methods.forEach(method => {
            resource.addMethod(method, lambdaIntegration, {
                authorizer: props.authorizer
            });
        });
    }
}