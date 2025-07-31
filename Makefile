-include environment/Makefile
export
#// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
#// SPDX-License-Identifier: MIT-0

# If you do not want your project's root Makefile to utilize
# Create PACE App scripts, here are some examples you can use
# instead:
#
# APP_NAME = ###APP_NAME###
# ENABLE_ONCE_PER_ACCOUNT_RESOURCES = ###ENABLE_ONCE_PER_ACCOUNT_RESOURCES###
# ENV_NAME = ###ENV_NAME###
# AWS_ACCOUNT_ID = ###AWS_ACCOUNT_ID###
# AWS_DEFAULT_REGION = ###AWS_DEFAULT_REGION###
# AWS_PRIMARY_REGION = ###AWS_PRIMARY_REGION###
# AWS_SECONDARY_REGION = ###AWS_SECONDARY_REGION###
#
#
#deploy-infra:
#	@echo "Deploying GS Open Search solution"
#	(cd iac/roots/infra; \
#		cdk synth > temp-infra-cf.yml; \
#		aws cloudformation deploy \
#		--template-file temp-infra-cf.yml \
#		--stack-name $(APP_NAME)-$(ENV_NAME)-infra \
#		--capabilities CAPABILITY_NAMED_IAM \
#		--tags App=$(APP_NAME) Env=$(ENV_NAME); \
#		rm temp-infra-cf.yml;)
#	@echo "Finished Deploying GS Open Search solution"
#
#destroy-infra:
#	@echo "Destroying GS Open Search solution"
#	aws cloudformation delete-stack \
#	--stack-name $(APP_NAME)-$(ENV_NAME)-infra
#	aws cloudformation wait stack-delete-complete \
#	--stack-name $(APP_NAME)-$(ENV_NAME)-infra
#	@echo "Finished Destroying GS Open Search solution"

#######################################################################################################
# Deploy CMD - run in this order
# cdk-nag:
# 	CDK_MODE="cdk-nag" $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra
	
deploy-cdk2-bootstrap-cf-stack:
	cdk bootstrap "aws://$(AWS_ACCOUNT_ID)/$(AWS_DEFAULT_REGION)"

destroy-cdk2-bootstrap-cf-stack:
	aws cloudformation delete-stack \
	--stack-name CDKToolkit
	aws cloudformation wait stack-delete-complete \
	--stack-name CDKToolkit

deploy-network-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-network"

deploy-cognito-idp-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-cognito-idp"

deploy-os-cluster-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-os-cluster"

deploy-nginx-proxy-server-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-nginx-proxy-server"

deploy-endpoint-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-endpoint"

deploy-ingestion-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-ingestion"

deploy-preprocess-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-preprocess"

deploy-search-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-search-api"

deploy-waf-infra:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-waf"

# Dashboard UI Target
backup-and-config-ui-envs:
	@echo "Configure UI envs"
		(export DYNAMIC_RESOLUTION=y && make backup-resolve-template-files d=./iac/roots/dashboard-web-app/src && make resolve-template-files d=./iac/roots/dashboard-web-app/src && export DYNAMIC_RESOLUTION=n);
	@echo "UI envs configured successfully"

restore-ui-envs-config:
	(make restore-backup-files  d=./iac/roots/dashboard-web-app/src)

build-dashboard-web-app: backup-and-config-ui-envs
	cd iac/roots/dashboard-web-app && npm install && npm run build 
	cd iac/roots/dashboard-web-app && npm install && npm run build

deploy-dashboard-web-ui-infra: build-dashboard-web-app
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-dashboard-web-ui"

#######################################################################################################
# Create CF templates
synth-network-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-network"

synth-cognito-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-cognito-idp"

synth-os-cluster-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-os-cluster"

synth-nginx-proxy-server-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-nginx-proxy-server"

synth-endpoint-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-endpoint"

synth-ingestion-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-ingestion"

synth-preprocess-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-preprocess"

synth-search-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-search-api"

synth-waf-infra:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-waf"

synth-dashboard-web-ui-infra: build-dashboard-web-app
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-dashboard-web-ui"

#######################################################################################################
# Clean up CMD - run in this order
destroy-network-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-network"

destroy-waf-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-waf"

destroy-cognito-idp-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-cognito-idp"

destroy-dashboard-web-ui-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-dashboard-web-ui"

destroy-os-cluster-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-os-cluster"

destroy-nginx-proxy-server-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-nginx-proxy-server"

destroy-ingestion-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-ingestion"

destroy-preprocess-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-preprocess"

destroy-bastion-host-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-bastion-host"

destroy-endpoint-infra:
	# make clean-artifact-bucket 
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-endpoint"

destroy-search-infra:
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "$(APP_NAME)-$(ENV_NAME)-search-api"

# NOT RECOMMENDED
deploy-all:
	$(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "--all"

synth-all:
	CDK_MODE=synth $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "--all"

# NOT RECOMMENDED
destroy-all:
	# make clean-artifact-bucket
	CDK_MODE=destroy $(ENV_PATH)utility-functions.sh exec_cdk_for_env infra "--all"

