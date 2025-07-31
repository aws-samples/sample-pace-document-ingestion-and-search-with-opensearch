// Import statements for aws-cdk-lib
import * as cdk from 'aws-cdk-lib';
import {Construct} from "constructs";
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as batch from 'aws-cdk-lib/aws-batch';
import * as ecs from 'aws-cdk-lib/aws-ecs';


export interface BatchEC2ConstructProps extends cdk.StackProps {
    vpcId: string;
    subnets: ec2.ISubnet[];
    securityGroup: ec2.ISecurityGroup;
}

export class BatchEC2Construct extends Construct {
    constructor(parent: Construct, name: string, props: BatchEC2ConstructProps) {
        super(parent, name);

        const vpc = ec2.Vpc.fromLookup(this, 'ImportedVPC', {
            vpcId: props.vpcId,
        });

        // IAM Role for AWS Batch to manage resources
        const batchServiceRole = new iam.Role(this, 'BatchServiceRole', {
            assumedBy: new iam.ServicePrincipal('batch.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSBatchServiceRole'),
            ],
        });

        // Instance role for ECS instances
        const instanceRole = new iam.Role(this, 'InstanceRole', {
            assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AmazonEC2ContainerServiceforEC2Role'),
                iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonEC2ReadOnlyAccess'),
            ],
        });
        // ECS Instance Profile
        const instanceProfile = new iam.InstanceProfile(this, 'InstanceProfile', {
            role: instanceRole
        })

        // ECS Task Execution role
        const ecsTaskRole = new iam.Role(this, 'ECSTaskRole', {
            assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AmazonECSTaskExecutionRolePolicy'),
                iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonS3ReadOnlyAccess'),
                iam.ManagedPolicy.fromAwsManagedPolicyName('SecretsManagerReadWrite'),
            ],
        });

        // EC2 Launch Template
        const launchTemplate = new ec2.LaunchTemplate(this, 'LaunchTemplate', {
            instanceType: ec2.InstanceType.of(ec2.InstanceClass.C6G, ec2.InstanceSize.LARGE),
            userData: ec2.UserData.forLinux({
                shebang: 'echo "ECS Container Instance"'
            }),
            instanceProfile: instanceProfile,
            securityGroup: props.securityGroup,
            detailedMonitoring: true,
            ebsOptimized: true
        })

        // Compute Environment
        const computeEnvironment = new batch.ManagedEc2EcsComputeEnvironment(this, 'myEc2ComputeEnv', {
            vpc,
            instanceRole: instanceRole,
            launchTemplate: launchTemplate,
            serviceRole: batchServiceRole,
            enabled: true
        });

        new batch.JobQueue(this, 'JobQueue', {
            computeEnvironments: [
                {
                    computeEnvironment,
                    order: 1
                }
            ],
            priority: 1,
            enabled: true
        });

        new batch.EcsJobDefinition(this, 'JobDefn', {
            container: new batch.EcsEc2ContainerDefinition(this, 'containerDefn', {
                image: ecs.ContainerImage.fromRegistry('public.ecr.aws/amazonlinux/amazonlinux:latest'),
                memory: cdk.Size.mebibytes(65536),
                cpu: 16,
                jobRole: ecsTaskRole,
                executionRole: ecsTaskRole,
                logging: ecs.LogDrivers.awsLogs({streamPrefix: `logs`}),
                command: [],
                environment: { esDomain: 'PLACE_HOLDER', s3BucketName: 'PLACE_HOLDER', s3FilePath: 'PLACE_HOLDER'},
                secrets: {},
            }),
            retryAttempts: 3,
            retryStrategies: [
                batch.RetryStrategy.of(batch.Action.EXIT, batch.Reason.CANNOT_PULL_CONTAINER),
            ],
        });

    }
}
