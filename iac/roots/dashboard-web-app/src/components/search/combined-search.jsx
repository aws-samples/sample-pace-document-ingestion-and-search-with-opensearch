// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import React, { useState } from 'react';
import PropertyFilter from "@cloudscape-design/components/property-filter";
import { useCollection } from '@cloudscape-design/collection-hooks';
import { COLUMN_DEFINITIONS, FILTERING_PROPERTIES, PROPERTY_FILTERING_I18N_CONSTANTS, DEFAULT_PREFERENCES, Preferences } from './combined-table-config';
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
  Table,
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
import { textSearch, singleVectorSearch, multiVectorSearch, hybridSearch } from "../../data";

import {v4 as uuid4} from "uuid";

export const resourcesBreadcrumbs = [
  {
    text: 'Combined Search',
    href: '/CombinedSearch',
  }
];

export const Breadcrumbs = () => (
    <BreadcrumbGroup items={resourcesBreadcrumbs} expandAriaLabel="Show path" ariaLabel="Breadcrumbs" />
);

export const ToolsContent = () => (
    <HelpPanel
        header={<h2>Combined Search</h2>}
        footer={
          <>
          </>
        }
    >
      <p>
      Combined Search.
      </p>
    </HelpPanel>
);

function CombinedSearchView() {

  const token = useSelector( (state) => {
    return state.reducerState.token
  });

  const [toolsOpen, setToolsOpen] = useState(false);

  const [question, setQuestion] = React.useState("");
  const [rerank, setRerank] = React.useState(true);

  const [rows, setRows] = useState([]);
  const [selectedRows, setSelectedRows] = useState([]);

  const [columnDefinitions, saveWidths] = useColumnWidths('React-BooksTable-Widths', COLUMN_DEFINITIONS);
  const [preferences, setPreferences] = useLocalStorage('React-BooksTable-Preferences', DEFAULT_PREFERENCES);

  const [notifications, setNotifications] = useState([]);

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

      let d1 = [], d2 = [], d3 = [], d4 = [];

      setNotifications([]);
      addNotification("Initiated search, results will be displayed in table below once received...", 'info');

      // addNotification("Initiated text search, waiting for results...", 'info');
      textSearch(token, "10-k", question, rerank).then(
          (result) => {
            // addNotification("Received successful response for text search.", 'success');
            d1 = result.hits.hits;
            setRows(combine_data(d1, d2, d3, d4, 10));
          });

      // addNotification("Initiated single vector search, waiting for results...", 'info');    
      singleVectorSearch(token, "10-k", question, rerank).then(
          (result) => {
            // addNotification("Received successful response for single vector search.", 'success');
            d2 = result.hits.hits;
            setRows(combine_data(d1, d2, d3, d4, 10));
          });    

      // addNotification("Initiated multi vector search, waiting for results...", 'info');    
      multiVectorSearch(token, "10-k", question, rerank).then(
          (result) => {
            // addNotification("Received successful response for multi vector search.", 'success');
            d3 = result.hits.hits;
            setRows(combine_data(d1, d2, d3, d4, 10));
          });      
  
      // addNotification("Initiated hybrid search, waiting for results...", 'info');        
      hybridSearch(token, "10-k", question, rerank).then(
          (result) => {
            // addNotification("Received successful response for hybrid search.", 'success');
            d4 = result.hits.hits;
            setRows(combine_data(d1, d2, d3, d4, 10));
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
      navigation={<Navigation activeHref="/CombinedSearch" />}
      navigationOpen={true}
      notifications={<Notifications successNotification={false} />}
      breadcrumbs={<Breadcrumbs />}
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
                        setRerank(detail.checked)
                      }
                      checked={rerank}
                    >
                      Rerank
                    </Checkbox>
                  </Box>
                </Grid>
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

function combine_data(data1, data2, data3, data4, size) {

    let combined = []
    for (let i = 0; i < size; i++) {
        let entry = {
            text: (data1.length > i) ? data1[i]._source.content_text:  "",
            single: (data2.length > i) ? data2[i]._source.content_text:  "",
            multi: (data3.length > i) ? data3[i]._source.content_text:  "",
            hybrid: (data4.length > i) ? data4[i]._source.content_text:  ""
        }
        combined.push(entry)
    }

    return combined;
}

export default CombinedSearchView;