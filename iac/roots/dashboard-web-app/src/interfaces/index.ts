// Copyright 2022 Amazon.com and its affiliates; all rights reserved.
// This file is Amazon Web Services Content and may not be duplicated or distributed without permission.

import { RouterState } from 'connected-react-router';

export interface IRagResponse {
  question?: string;
  answer?: string;
  relevant_content?: IRagContent[];
  search_strategy?: IRagStrategy;
}

export interface IRagContent {
  _score: string; 
  _source: IRagContentSource;
}

export interface IRagContentSource {
  file_name: string; 
  chunk_id: string;
  content_text: string;
}

export interface IRagStrategy {
  index: string; 
  query: string;
  explanation: string;
}

export interface IOSResponse {
  hits: IOSResponseHits
}

export interface IOSResponseHits {
  max_score: string;
  hits: IOSHit[]
}

export interface IOSHit {
  _score: string; 
  _source: IOSSource;
}

export interface IOSSource {
  file_name: string; 
  chunk_id: string;
  content_text: string;
}

export interface ReduxState {
  user: string;
  token: string;
}

export interface ReduxRoot {
  router: RouterState;
  reducerState: ReduxState;
}