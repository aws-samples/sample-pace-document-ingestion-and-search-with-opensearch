// Copyright 2022 Amazon.com and its affiliates; all rights reserved.
// This file is Amazon Web Services Content and may not be duplicated or distributed without permission.

import React from 'react';
import {BrowserRouter as Router, Route} from 'react-router-dom';
import HomepageView from "./components/home/home-page";
import LoginView from "./components/home/login";
import LogoffView from "./components/home/logoff";
import TextSearchView from './components/search/text-search';
import SingleVectorSearchView from './components/search/single-vector-search';
import MultiVectorSearchView from './components/search/multi-vector-search';
import HybridSearchView from './components/search/hybrid-search';
import CombinedSearchView from './components/search/combined-search';
import RAGTextSearchView from './components/search/rag-text-search';
import RAGSingleVectorSearchView from './components/search/rag-single-vector-search';
import RAGMultiVectorSearchView from './components/search/rag-multi-vector-search';
import RAGHybridSearchView from './components/search/rag-hybrid-search';
import RAGCombinedSearchView from './components/search/rag-combined-search';
import RAGIntelligentSearchView from './components/search/rag-intelligent-search';
import SetUpView from "./components/search/set-up";

const App = () => {

  return (
      <div>
        <Router>
          <Route exact path='/' component={HomepageView}/>
          <Route exact path='/Login' component={LoginView}/>
          <Route exact path='/Logoff' component={LogoffView}/>
          <Route exact path='/TextSearch' component={TextSearchView}/>
          <Route exact path='/SingleVectorSearch' component={SingleVectorSearchView}/>
          <Route exact path='/MultiVectorSearch' component={MultiVectorSearchView}/>
          <Route exact path='/HybridSearch' component={HybridSearchView}/>
          <Route exact path='/CombinedSearch' component={CombinedSearchView}/>
          <Route exact path='/RAGTextSearch' component={RAGTextSearchView}/>
          <Route exact path='/RAGSingleVectorSearch' component={RAGSingleVectorSearchView}/>
          <Route exact path='/RAGMultiVectorSearch' component={RAGMultiVectorSearchView}/>
          <Route exact path='/RAGHybridSearch' component={RAGHybridSearchView}/>
          <Route exact path='/RAGCombinedSearch' component={RAGCombinedSearchView}/>
          <Route exact path='/RAGIntelligentSearch' component={RAGIntelligentSearchView}/>
          <Route exact path='/SetUp' component={SetUpView}/>
        </Router>
      </div>
  );
}

export default App;
