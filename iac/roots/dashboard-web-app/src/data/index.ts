// Copyright 2022 Amazon.com and its affiliates; all rights reserved.
// This file is Amazon Web Services Content and may not be duplicated or distributed without permission.

// @ts-ignore
import ApiHandler, { ApiMethod } from '../common/api'

import {IRagResponse, IOSResponse} from '../interfaces'

import {SEARCH_API} from '../config'
export const search_api = new ApiHandler(SEARCH_API.Endpoint, SEARCH_API.ApiKey, SEARCH_API.Resources);

export const listIndices = (token: string, question: string, user_params?:any) => search_api.get_authorized_resource<any>(
    "list-indices", token, ApiMethod.GET, null, [])

export const textSearch = (token: string, index: string, question: string, rerank: boolean, user_params?:any) => search_api.get_authorized_resource<IOSResponse>(
    "text", token, ApiMethod.POST, {"index": index, "search_text": question, "rerank_result": rerank?"True":"False"}, [])

export const singleVectorSearch = (token: string, index: string, question: string, rerank: boolean, user_params?:any) => search_api.get_authorized_resource<IOSResponse>(
    "single-vector", token, ApiMethod.POST, {"index": index, "search_text": question, "rerank_result": rerank?"True":"False"}, [])

export const multiVectorSearch = (token: string, index: string, question: string, rerank: boolean, user_params?:any) => search_api.get_authorized_resource<IOSResponse>(
    "multi-search", token, ApiMethod.POST, {"index": index, "search_text": question, "rerank_result": rerank?"True":"False"}, [])
    
export const hybridSearch = (token: string, index: string, question: string, rerank: boolean, user_params?:any) => search_api.get_authorized_resource<IOSResponse>(
    "hybrid", token, ApiMethod.POST, {"index": index, "search_text": question, "rerank_result": rerank?"True":"False"}, [])

export const ragTextSearch = (token: string, question: string, user_params?:any) => search_api.get_authorized_resource<IRagResponse>(
    "rag-text", token, ApiMethod.POST, { "question": question}, [])

export const ragSingleVectorSearch = (token: string, question: string, user_params?:any) => search_api.get_authorized_resource<IRagResponse>(
    "rag-single-vector", token, ApiMethod.POST, { "question": question}, [])    

export const ragMultiVectorSearch = (token: string, question: string, user_params?:any) => search_api.get_authorized_resource<IRagResponse>(
    "rag-multi-vector", token, ApiMethod.POST, { "question": question}, [])        

export const ragHybridSearch = (token: string, question: string, user_params?:any) => search_api.get_authorized_resource<IRagResponse>(
    "rag-hybrid", token, ApiMethod.POST, { "question": question}, [])

export const ragIntelligentSearch = (token: string, question: string, user_params?:any) => search_api.get_authorized_resource<IRagResponse>(
    "intelligent-search", token, ApiMethod.POST, { "question": question}, [])    

export const setUpNeuralPlugin = (token: string, user_params?:any) => search_api.get_authorized_resource<string>(
    "setup-neural-plugin", token, ApiMethod.POST, {}, [])
