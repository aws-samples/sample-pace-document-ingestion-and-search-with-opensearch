// Copyright 2022 Amazon.com and its affiliates; all rights reserved.
// This file is Amazon Web Services Content and may not be duplicated or distributed without permission.

import {SideNavigation} from "@cloudscape-design/components";
import React from "react";
import {useHistory} from "react-router-dom";

export const navHeader = { text: 'OpenSearch Workshop', href: '/' };
export const navItems = [
  {
    type: 'section',
    text: 'Open Search',
    items: [
      { type: 'link', text: 'Text Search', href: '/TextSearch' },
      { type: 'link', text: 'Single Vector Search', href: '/SingleVectorSearch' },
      { type: 'link', text: 'Multi Vector Search', href: '/MultiVectorSearch' },
      { type: 'link', text: 'Hybrid Search', href: '/HybridSearch' },
      { type: 'link', text: 'Combined Search', href: '/CombinedSearch' }
    ]
  },
  {
    type: 'section',
    text: 'Bedrock + Open Search',
    items: [
      { type: 'link', text: 'RAG Text Search', href: '/RAGTextSearch' },
      { type: 'link', text: 'RAG Single Vector Search', href: '/RAGSingleVectorSearch' },
      { type: 'link', text: 'RAG Multi Vector Search', href: '/RAGMultiVectorSearch' },
      { type: 'link', text: 'RAG Hybrid Search', href: '/RAGHybridSearch' },
      { type: 'link', text: 'RAG Combined Search', href: '/RAGCombinedSearch' },
      { type: 'link', text: 'RAG Intelligent Search', href: '/RAGIntelligentSearch' }
    ]
  },
  {
    type: 'section',
    text: 'Admin',
    items: [
      { type: 'link', text: 'Logoff', href: '/Logoff' }
    ]
  }
];

const defaultOnFollowHandler = ev => {
  console.log("Text : " + ev.detail.text)
  // ev.preventDefault();
};

export function Navigation({
                             activeHref,
                             header = navHeader,
                             items = navItems,
                             onFollowHandler = defaultOnFollowHandler,
                           }) {

  const history = useHistory();

  const defaultOnFollowHandler = ev => {
    ev.preventDefault();
    history.push("/" + ev.detail.text.split(' ').join(''));
  };

  return <SideNavigation items={items} header={header} activeHref={activeHref} onFollow={defaultOnFollowHandler} />;
}