// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import React, { useState } from 'react';
import {
  Box,
  BreadcrumbGroup,
  Button,
  Container,
  Flashbar,
  Grid, 
  HelpPanel,
  SpaceBetween
} from '@cloudscape-design/components';
import { CustomAppLayout } from '../common/app-layout';
import { Navigation } from '../common/navigation';
import { Notifications } from '../common/notifications';
import {v4 as uuid4} from "uuid";
import '../../styles/base.scss';

import { useSelector } from "react-redux";
import { setUpNeuralPlugin } from "../../data";

export const resourcesBreadcrumbs = [
  {
    text: 'RAG Text Search',
    href: '/RAGTextSearch',
  }
];

export const Breadcrumbs = () => (
    <BreadcrumbGroup items={resourcesBreadcrumbs} expandAriaLabel="Show path" ariaLabel="Breadcrumbs" />
);

export const ToolsContent = () => (
    <HelpPanel
        header={<h2>RAG Text Search</h2>}
        footer={
          <>
          </>
        }
    >
      <p>
        RAG Text Search.
      </p>
    </HelpPanel>
);

function SetUpView() {

  const token = useSelector( (state) => {
    return state.reducerState.token
  });

  const [toolsOpen, setToolsOpen] = useState(false);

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

  const invokeSetUpNeuralPlugin = async () => {

    try {
      setNotifications([]);
      addNotification("Invoked API to set up neural plugin, waiting for response...", 'info')
      await setUpNeuralPlugin(token).then(
          (result) => {
            setNotifications([]);
            addNotification("API invocation successful: " + result, 'success')
          });
  
      await Promise.resolve();
  
    }
    catch (err) {
      console.log("Got error message while invoking invokeSearch : " + err.toString());
      setNotifications([]);
      addNotification("API invocation failed: " + err.toString(), 'error')
    }
  }

  return (
    <CustomAppLayout
      navigation={<Navigation activeHref="/RAGTextSearch" />}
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
                <Grid gridDefinition={[{colspan: 2, offset: 0}, {colspan: 2, offset: 0}]}>
                  <Box padding={{ top: "xxs" }}>
                    <div className={"color_black_bold"}>
                      Set Up Neural Plugin:
                    </div>
                  </Box>
                  <Button variant="primary" onClick={invokeSetUpNeuralPlugin} >Set Up</Button>
                </Grid>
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

export default SetUpView;