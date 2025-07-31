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
  Checkbox,
  Container,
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
import { ragTextSearch, ragSingleVectorSearch, ragMultiVectorSearch, ragHybridSearch } from "../../data";

import {v4 as uuid4} from "uuid";

export const resourcesBreadcrumbs = [
  {
    text: 'RAG Combined Search',
    href: '/RAGCombinedSearch',
  }
];

export const Breadcrumbs = () => (
    <BreadcrumbGroup items={resourcesBreadcrumbs} expandAriaLabel="Show path" ariaLabel="Breadcrumbs" />
);

export const ToolsContent = () => (
    <HelpPanel
        header={<h2>RAG Combined Search</h2>}
        footer={
          <>
          </>
        }
    >
      <p>
        RAG Combined Search.
      </p>
    </HelpPanel>
);

function RAGCombinedSearchView() {

  const token = useSelector( (state) => {
    return state.reducerState.token
  });

  const [toolsOpen, setToolsOpen] = useState(false);

  const [question, setQuestion] = React.useState("");
  const [answer1, setAnswer1] = React.useState("");
  const [answer2, setAnswer2] = React.useState("");
  const [answer3, setAnswer3] = React.useState("");
  const [answer4, setAnswer4] = React.useState("");

  const [notifications, setNotifications] = useState([]);

  const [rows1, setRows1] = useState([]);
  const [selectedRows1, setSelectedRows1] = useState([]);

  const [rows2, setRows2] = useState([]);
  const [selectedRows2, setSelectedRows2] = useState([]);

  const [rows3, setRows3] = useState([]);
  const [selectedRows3, setSelectedRows3] = useState([]);

  const [rows4, setRows4] = useState([]);
  const [selectedRows4, setSelectedRows4] = useState([]);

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

  const invokeSearch = async () => {

    try {
  
      console.log("Question: " + question);

      setNotifications([]);
      addNotification("Initiated search, results will be displayed in table below once received...", 'info');

      // addNotification("Initiated text search, waiting for results...", 'info');
      ragTextSearch(token, question).then(
          (result) => {
            // addNotification("Received successful response for text search.", 'success');
            setAnswer1(result.answer);
            setRows1(result.relevant_content);
          });
  
      // addNotification("Initiated single vector search, waiting for results...", 'info');    
     ragSingleVectorSearch(token, question).then(
          (result) => {
            // addNotification("Received successful response for single vector search.", 'success');
            setAnswer2(result.answer);
            setRows2(result.relevant_content);
          });
  
      // addNotification("Initiated multi vector search, waiting for results...", 'info');        
     ragMultiVectorSearch(token, question).then(
        (result) => {
          // addNotification("Received successful response for multi vector search.", 'success');
          setAnswer3(result.answer);
          setRows3(result.relevant_content);
        });      
      
      // addNotification("Initiated hybrid search, waiting for results...", 'info');       
     ragHybridSearch(token, question).then(
          (result) => {
            // addNotification("Received successful response for hybrid search.", 'success');
            setAnswer4(result.answer);
            setRows4(result.relevant_content);
          });
  
      await Promise.resolve();
    }
    catch (err) {
      console.log("Got error message while invoking invokeSearch : " + err.toString());
      addNotification("Received error: " + err.toString(), 'error');
    }
  }

  return (
    <CustomAppLayout
      navigation={<Navigation activeHref="/RAGCombinedSearch" />}
      navigationOpen={true}
      notifications={<Notifications successNotification={false} />}
      breadcrumbs={<Breadcrumbs />}
      splitPanelOpen={split}

      splitPanel={<SplitPanel header="Context Data">
                    
                    <Tabs
                    tabs={[
                      {
                        label: "Text Search",
                        id: "first",
                        content: <ContentTable
                            rows = {rows1} 
                            selectedRows = {selectedRows1} 
                            setSelectedRows = {setSelectedRows1} 
                            setToolsOpen = {setToolsOpen}
                          />
                      },
                      {
                        label: "Single Vector Search",
                        id: "second",
                        content: <ContentTable
                            rows = {rows2} 
                            selectedRows = {selectedRows2} 
                            setSelectedRows = {setSelectedRows2} 
                            setToolsOpen = {setToolsOpen}
                          />
                      },
                      {
                        label: "Multi Vector Search",
                        id: "third",
                        content: <ContentTable
                            rows = {rows3} 
                            selectedRows = {selectedRows3} 
                            setSelectedRows = {setSelectedRows3} 
                            setToolsOpen = {setToolsOpen}
                          />
                      },
                      {
                        label: "Hybrid Search",
                        id: "fourth",
                        content: <ContentTable
                            rows = {rows4} 
                            selectedRows = {selectedRows4} 
                            setSelectedRows = {setSelectedRows4} 
                            setToolsOpen = {setToolsOpen}
                          />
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
                <Container padding={{ top: "xxl" }}>
                    <Grid gridDefinition={[{colspan: 3, offset: 0}, {colspan: 3, offset: 0}, {colspan: 3, offset: 0}, {colspan: 3, offset: 0}]}>
                        <div>
                            <b>Text Search :</b>
                            <Textarea
                                readOnly={true}
                                value={answer1}
                                rows={25}
                                placeholder="This contains the answer for the question"
                            />
                        </div>
                        <div>
                            <b>Single Vector Search :</b>
                            <Textarea
                                readOnly={true}
                                value={answer2}
                                rows={25}
                                placeholder="This contains the answer for the question"
                            />
                        </div>
                        <div>
                            <b>Multi Vector Search :</b>
                            <Textarea
                                readOnly={true}
                                value={answer3}
                                rows={25}
                                placeholder="This contains the answer for the question"
                            />
                        </div>
                        <div>
                            <b>Hybrid Search :</b>
                            <Textarea
                                readOnly={true}
                                value={answer4}
                                rows={25}
                                placeholder="This contains the answer for the question"
                            />
                        </div>
                    </Grid>
                </Container>
                    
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

function ContentTable(props) {

  const [columnDefinitions, saveWidths] = useColumnWidths('React-BooksTable-Widths', COLUMN_DEFINITIONS);
  const [preferences, setPreferences] = useLocalStorage('React-BooksTable-Preferences', DEFAULT_PREFERENCES);

  const { items, actions, filteredItemsCount, collectionProps, paginationProps, propertyFilterProps } = useCollection(
    props.rows,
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

  return (
    <Table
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
      updateTools={() => props.setToolsOpen(true)}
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
      selectedItems={props.selectedRows}
      onSelectionChange={evt => {props.setSelectedRows(evt.detail.selectedItems)}}
    />   
  )
}

export default RAGCombinedSearchView;