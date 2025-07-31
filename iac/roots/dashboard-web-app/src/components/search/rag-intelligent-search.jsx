// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import React, { useState } from 'react';
import PropertyFilter from "@cloudscape-design/components/property-filter";
import { useCollection } from '@cloudscape-design/collection-hooks';
import { COLUMN_DEFINITIONS, FILTERING_PROPERTIES, PROPERTY_FILTERING_I18N_CONSTANTS, DEFAULT_PREFERENCES, Preferences } from './table-config';
import {
  Box,
  BreadcrumbGroup,
  Button,
  Container,
  Checkbox,
  Flashbar,
  Grid, 
  HelpPanel,
  Input,
  Pagination,
  SpaceBetween,
  SplitPanel,
  Textarea,
  Table, 
  Tabs
} from '@cloudscape-design/components';
import { CustomAppLayout } from '../common/app-layout';
import { Navigation } from '../common/navigation';
import { Notifications } from '../common/notifications';
import { TableEmptyState, TableNoMatchState } from '../common/table-components';

import { paginationLabels, distributionSelectionLabels } from '../../common/labels';
import { getFilterCounterText } from '../../common/tableCounterStrings';
import '../../styles/base.scss';
import { useColumnWidths } from '../common/use-column-widths';
import { useLocalStorage } from '../../common/localStorage';

import { useSelector } from "react-redux";
import { ragIntelligentSearch } from "../../data";

import {v4 as uuid4} from "uuid";

export const resourcesBreadcrumbs = [
  {
    text: 'RAG Intelligent Search',
    href: '/RAGIntelligentSearch',
  }
];

export const Breadcrumbs = () => (
    <BreadcrumbGroup items={resourcesBreadcrumbs} expandAriaLabel="Show path" ariaLabel="Breadcrumbs" />
);

export const ToolsContent = () => (
    <HelpPanel
        header={<h2>RAG Intelligent Search</h2>}
        footer={
          <>
          </>
        }
    >
      <p>
        RAG Intelligent Search.
      </p>
    </HelpPanel>
);

function RAGIntelligentSearchView() {

  const token = useSelector( (state) => {
    return state.reducerState.token
  });

  const [toolsOpen, setToolsOpen] = useState(false);

  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");

  const [strategyIndex, setStrategyIndex] = React.useState("");
  const [strategyQuery, setStrategyQuery] = React.useState("");
  const [strategyExplanation, setStrategyExplanation] = React.useState("");

  const [notifications, setNotifications] = useState([]);

  const [rows, setRows] = useState([]);
  const [selectedRows, setSelectedRows] = useState([]);

  const [columnDefinitions, saveWidths] = useColumnWidths('React-BooksTable-Widths', COLUMN_DEFINITIONS);
  const [preferences, setPreferences] = useLocalStorage('React-BooksTable-Preferences', DEFAULT_PREFERENCES);

  const [split, setSplit] = React.useState(false);

  const addNotification = (message, messageType) => {
    const list = []
    for (let notification of notifications) {
      list.push(notification)
    }
    list.push({
      type: messageType,
      content: message,
      statusIconAriaLabel: messageType,
      dismissLabel: 'Dismiss all messages',
      dismissible: true,
      onDismiss: () => setNotifications([]),
      id: uuid4(),
    });
    setNotifications(list);
  };

  const { items, actions, filteredItemsCount, collectionProps, paginationProps, propertyFilterProps } = useCollection(
    rows,
  {
    propertyFiltering: {
      filteringProperties: FILTERING_PROPERTIES,
      empty: <TableEmptyState resourceName="No Schema Found." />,
      noMatch: (
          <TableNoMatchState
              onClearFilter={() => {
                actions.setPropertyFiltering({ tokens: [], operation: 'and' });
              }}
          />
      ),
    },
    pagination: { defaultPage: 1, pageSize: preferences.pageSize },
    sorting: { defaultState: { sortingColumn: columnDefinitions[0] } },
    selection: {},
  }
);

  const invokeSearch = async () => {

    try {
  
      console.log("Question: " + question);
      setNotifications([]);
      addNotification("Initiated search, waiting for results...", 'info');
      await ragIntelligentSearch(token, question).then(
          (result) => {
            setNotifications([]);
            addNotification("Received successful response.", 'success');
            setAnswer(result.answer);
            setRows(result.relevant_content);
            setStrategyIndex(result.search_strategy.index);
            setStrategyQuery(result.search_strategy.query);
            setStrategyExplanation(result.search_strategy.explanation);
          });
  
      await Promise.resolve();
  
    }
    catch (err) {
      console.log("Got error message while invoking invokeSearch : " + err.toString());
      setNotifications([]);
      addNotification("Received error: " + err.toString(), 'error');
    }
  }

  return (
    <CustomAppLayout
      navigation={<Navigation activeHref="/RAGIntelligentSearch" />}
      navigationOpen={true}
      notifications={<Notifications successNotification={false} />}
      breadcrumbs={<Breadcrumbs />}
      splitPanelOpen={split}

      splitPanel={<SplitPanel header="Context Data">
                    
                    <Tabs
                    tabs={[
                      {
                        label: "Intelligent Search",
                        id: "first",
                        content: <Table
                                    {...collectionProps}
                                    items={items}
                                    columnDefinitions={columnDefinitions}
                                    visibleColumns={preferences.visibleContent}
                                    ariaLabels={distributionSelectionLabels}
                                    // selectionType="single"
                                    variant="container"
                                    stickyHeader={true}
                                    resizableColumns={true}
                                    wrapLines={preferences.wrapLines}
                                    saveWidths={saveWidths}
                                    onColumnWidthsChange={saveWidths}
                                    updateTools={() => setToolsOpen(true)}
                                    header={<div/>}
                                    loadingText="Loading responses"
                                    filter={
                                    <PropertyFilter
                                        i18nStrings={PROPERTY_FILTERING_I18N_CONSTANTS}
                                        {...propertyFilterProps}
                                        countText={getFilterCounterText(filteredItemsCount)}
                                        expandToViewport={true}
                                    />
                                    }
                                    pagination={<Pagination {...paginationProps} ariaLabels={paginationLabels} />}
                                    preferences={<Preferences preferences={preferences} setPreferences={setPreferences} />}
                                    selectedItems={selectedRows}
                                    onSelectionChange={evt => {setSelectedRows(evt.detail.selectedItems)}}
                                />    
                      },
                      {
                        label: "Search Strategy",
                        id: "second",
                        content: <Grid gridDefinition={[{colspan: 12, offset: 0}]}>
                                    <Container >
                                        <SpaceBetween size="s">
                                            <Grid gridDefinition={[{colspan: 2, offset: 0}, {colspan: 8, offset: 0}]}>
                                                <Box padding={{ top: "xxs" }}>
                                                    <div className={"color_black_bold"}>
                                                    Index:
                                                    </div>
                                                </Box>
                                                <Textarea
                                                    readOnly={true}
                                                    value={strategyIndex}
                                                    rows={1}
                                                    placeholder="This displays the index"
                                                />
                                            </Grid>
                                            <Grid gridDefinition={[{colspan: 2, offset: 0}, {colspan: 8, offset: 0}]}>
                                                <Box padding={{ top: "xxs" }}>
                                                    <div className={"color_black_bold"}>
                                                    Query:
                                                    </div>
                                                </Box>
                                                <Textarea
                                                    readOnly={true}
                                                    value={strategyQuery}
                                                    rows={1}
                                                    placeholder="This displays the query strategy"
                                                />
                                            </Grid>
                                            <Grid gridDefinition={[{colspan: 2, offset: 0}, {colspan: 8, offset: 0}]}>
                                                <Box padding={{ top: "xxs" }}>
                                                    <div className={"color_black_bold"}>
                                                    Explanation:
                                                    </div>
                                                </Box>
                                                <Textarea
                                                    readOnly={true}
                                                    value={strategyExplanation}
                                                    rows={10}
                                                    placeholder="This displays the explanation for the strategy"
                                                />
                                            </Grid>
                                        </SpaceBetween>
                                    </Container> 
                                </Grid>     
                      }
                    ]}
                  />    
                  
                </SplitPanel>}

      content={<div>

          <Box margin={{ top: 's', bottom: 'xl' }} padding={{ top: 's',  horizontal: 'xl' }}>
            <SpaceBetween size="s">
              <div>
                <Flashbar items={notifications} />
              </div>
            </SpaceBetween>
          </Box>

          <Grid gridDefinition={[{colspan: 12, offset: 0}]}>
            <Container >
              <SpaceBetween size="s">
                <Grid gridDefinition={[{colspan: 2, offset: 0}, {colspan: 6, offset: 0}, {colspan: 2, offset: 0}, {colspan: 2, offset: 0}]}>
                  <Box padding={{ top: "xxs" }}>
                    <div className={"color_black_bold"}>
                      Search question:
                    </div>
                  </Box>
                  <Input
                      onChange={({ detail }) => setQuestion(detail.value)}
                      value={question}
                  />
                  <Button variant="primary" onClick={invokeSearch} >Submit</Button>
                  <Box padding={{ top: "xxs" }}>
                    <Checkbox
                      onChange={({ detail }) =>
                        setSplit(detail.checked)
                      }
                      checked={split}
                    >
                      Show Context Data
                    </Checkbox>
                  </Box>
                </Grid>
                
                <Textarea
                  readOnly={true}
                  value={answer}
                  rows={25}
                  placeholder="This displays the answer for the question"
                />
                
              </SpaceBetween>
            </Container> 
          </Grid>         
        </div>
      }
      contentType="table"
      tools={<ToolsContent />}
      toolsOpen={toolsOpen}
      onToolsChange={({ detail }) => setToolsOpen(detail.open)}
      stickyNotifications={true}
    />
  );
}

export default RAGIntelligentSearchView;