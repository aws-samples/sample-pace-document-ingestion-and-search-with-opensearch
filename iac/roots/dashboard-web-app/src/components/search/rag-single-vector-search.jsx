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
  Table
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
import { ragSingleVectorSearch } from "../../data";

import {v4 as uuid4} from "uuid";

export const resourcesBreadcrumbs = [
  {
    text: 'RAG Single Vector Search',
    href: '/RAGSingleVectorSearch',
  }
];

export const Breadcrumbs = () => (
    <BreadcrumbGroup items={resourcesBreadcrumbs} expandAriaLabel="Show path" ariaLabel="Breadcrumbs" />
);

export const ToolsContent = () => (
    <HelpPanel
        header={<h2>RAG Single Vector Search</h2>}
        footer={
          <>
          </>
        }
    >
      <p>
        RAG Single Vector Search.
      </p>
    </HelpPanel>
);

function RAGSingleVectorSearchView() {

  const token = useSelector( (state) => {
    return state.reducerState.token
  });

  const [toolsOpen, setToolsOpen] = useState(false);

  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");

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
      await ragSingleVectorSearch(token, question).then(
          (result) => {
            setNotifications([]);
            addNotification("Received successful response.", 'success');
            setAnswer(result.answer);
            setRows(result.relevant_content);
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
      navigation={<Navigation activeHref="/RAGSingleVectorSearch" />}
      navigationOpen={true}
      notifications={<Notifications successNotification={false} />}
      breadcrumbs={<Breadcrumbs />}

      splitPanelOpen={split}

      splitPanel={<SplitPanel header="Context Data">
                    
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
                  placeholder="This contains the answer for the question"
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

export default RAGSingleVectorSearchView;