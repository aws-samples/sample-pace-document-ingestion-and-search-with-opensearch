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
import { ElasticLoadBalancingV2Client, DescribeTargetHealthCommand, RegisterTargetsCommand, DeregisterTargetsCommand } from "@aws-sdk/client-elastic-load-balancing-v2";
import { resolve as dnsResolve } from 'dns';

// Environment variables
const TARGET_GROUP_ARN = process.env.TARGET_GROUP_ARN;
const DOMAIN_NAME = process.env.DOMAIN_NAME;

// AWS SDK clients
const elbv2Client = new ElasticLoadBalancingV2Client({});

export const handler = async (event, context) => {
    try {
        // Perform DNS lookup
        const targetIps = await new Promise((resolve, reject) => {
            dnsResolve(DOMAIN_NAME, (err, addresses) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(addresses);
                }
            });
        });

        console.log(`DNS lookup for ${DOMAIN_NAME} returned ${targetIps.length} IPs: ${targetIps}`);

        // Get the current targets in the target group
        const describeTargetHealthCommand = new DescribeTargetHealthCommand({
            TargetGroupArn: TARGET_GROUP_ARN,
        });
        const currentTargets = await elbv2Client.send(describeTargetHealthCommand);

        const currentTargetIds = currentTargets.TargetHealthDescriptions?.map(
            (target) => target.Target?.Id
        ) || [];

        // Determine the targets to add and remove
        const targetsToAdd = targetIps.filter((ip) => !currentTargetIds.includes(ip));
        const targetsToRemove = currentTargetIds.filter((id) => !targetIps.includes(id));

        // Update ALB target group
        if (targetsToAdd.length > 0) {
            const registerTargetsCommand = new RegisterTargetsCommand({
                TargetGroupArn: TARGET_GROUP_ARN,
                Targets: targetsToAdd.map((ip) => ({
                    Id: ip,
                    Port: 443,
                })),
            });
            await elbv2Client.send(registerTargetsCommand);

            console.log(`Added IPs: ${targetsToAdd.join(', ')} to ALB target group ${TARGET_GROUP_ARN}`);
        }

        if (targetsToRemove.length > 0) {
            const deregisterTargetsCommand = new DeregisterTargetsCommand({
                TargetGroupArn: TARGET_GROUP_ARN,
                Targets: targetsToRemove.map((ip) => ({
                    Id: ip,
                    Port: 443,
                })),
            });
            await elbv2Client.send(deregisterTargetsCommand);

            console.log(`Removed IPs: ${targetsToRemove.join(', ')} from ALB target group ${TARGET_GROUP_ARN}`);
        }

        if (targetsToRemove.length == 0 && targetsToAdd.length == 0) {
            console.log('Target group IPs have not changed, skipping update.');
        }

        return {
            statusCode: 200,
            body: JSON.stringify({ message: 'DNS lookup and ALB update successful' }),
        };
    } catch (error) {
        console.error('Error:', error);
        return {
            statusCode: 500,
            body: JSON.stringify({ message: 'An error occurred' }),
        };
    }
};
