// Copyright 2022 Amazon.com and its affiliates; all rights reserved.
// This file is Amazon Web Services Content and may not be duplicated or distributed without permission.

export const SEARCH_API = {
    ApiKey: '',
    Endpoint: '###SSM_SEARCH_API_ENDPOINT###/###ENV_NAME###/v1/search',
    Resources : [ "list-indices", "text", "single-vector", "multi-search", "hybrid", "rag-text", "rag-single-vector", "rag-multi-vector", "rag-hybrid", "intelligent-search", "setup-neural-plugin" ]
};
