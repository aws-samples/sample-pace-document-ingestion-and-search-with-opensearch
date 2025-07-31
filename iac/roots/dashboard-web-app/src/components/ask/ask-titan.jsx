// Copyright 2022 Amazon.com and its affiliates; all rights reserved.
// This file is Amazon Web Services Content and may not be duplicated or distributed without permission.

import React, {useState} from 'react';
import {useSelector} from "react-redux";
import {ReduxRoot} from "../../interfaces";
import {CustomAppLayout} from "../common/app-layout";
import {Navigation} from "../common/navigation";
import {
  BreadcrumbGroup,
  BarChart,
  Button,
  Container,
  FormField,
  Grid,
  Header,
  HelpPanel,
  Select,
  LineChart,
  Input, Pagination,
  TextContent,
  Table
} from "@cloudscape-design/components";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import {useHistory} from "react-router-dom";
import {getSecurityTitan, getSecurityClaude, askTitanModel} from "../../data";
import {distributionSelectionLabels, paginationLabels} from "../../common/labels";
import PropertyFilter from "@cloudscape-design/components/property-filter";
import {getFilterCounterText} from "../../common/tableCounterStrings";
import {TableEmptyState, TableHeader, TableNoMatchState} from "../common/table-components";

import {useCollection} from "@cloudscape-design/collection-hooks";
import {useColumnWidths} from "../common/use-column-widths";
import {useLocalStorage} from "../../common/localStorage";

export default class AskTitanView extends React.Component {

  render() {
    return (
        <CustomAppLayout
            navigation={<Navigation activeHref="/AskTitan"/>}
            navigationOpen={true}
            breadcrumbs={<Breadcrumbs />}
            content={<AskTitanViewContent />}
            contentType="default"
            tools={<ToolsContent />}
            toolsHide={false}
        />

    );
  }
}

export const resourcesBreadcrumbs = [
  {
    text: 'AskTitan',
    href: '/AskTitan',
  }
];

export const Breadcrumbs = () => (
    <BreadcrumbGroup items={resourcesBreadcrumbs} expandAriaLabel="Show path" ariaLabel="Breadcrumbs" />
);

export const ToolsContent = () => (
    <HelpPanel
        header={<h2>Ask Titan Prompt</h2>}
        footer={
          <>
          </>
        }
    >
      <p>
        Ask Titan Prompt.
      </p>
    </HelpPanel>
);

function AskTitanViewContent (props) {

  const history = useHistory();

  const [prompt, setPrompt] = React.useState("");
  const [response, setResponse] = React.useState("");
  const [message, setMessage] = React.useState("");

  const token = useSelector( (state) => {
    return state.reducerState.token
  });

  const invokePrompt = async () => {

    try {
      setMessage("Submitted Request, Waiting for Response")

      await askTitanModel(token, prompt).then(
          (result) => {
            setResponse(result)
            setMessage("");
          });

      await Promise.resolve();

    }
    catch (err) {
      console.log("Got error message while invoking invokePrompt : " + err.toString());
    }
  }

  return (
      <div>

        <div>
          <Box margin={{ top: 's', bottom: 's' }} padding={{ top: 's', bottom: 's', horizontal: 'xl' }}>
          </Box>
        </div>

        <Grid gridDefinition={[{colspan: 12, offset: 0}]}>

          <Container >

            <SpaceBetween size="l">

              <Grid gridDefinition={[{colspan: 1, offset: 0}, {colspan: 9, offset: 0}, {colspan: 2, offset: 0}]}>

                <Box padding={{ top: "xxs" }}>
                  <div className={"color_black_bold"}>
                    Prompt:
                  </div>
                </Box>
                <Input
                    onChange={({ detail }) => setPrompt(detail.value)}
                    value={prompt}
                />
                <Button variant="primary" onClick={invokePrompt} >Submit Prompt</Button>
              </Grid>

              <div>
                <Box padding={{ top: "xs" }}><div className={"color_green_bold"}>{message}</div></Box>
              </div>

              <ColumnLayout columns={1} variant="text-grid">

                <Container >

                  <div className="awsui-util-spacing-v-s">
                    <div>
                      <Box variant="awsui-key-label">Summary</Box>
                      <div>
                        This is a convenient way for you to try out prompt engineering with Titan model.
                      </div>
                    </div>
                  </div>

                </Container>

                <Container >

                  <div className="awsui-util-spacing-v-s">
                    <div>
                      <Box variant="awsui-key-label">Summary</Box>
                      <div>{response}</div>
                    </div>
                  </div>

                </Container>

              </ColumnLayout>

            </SpaceBetween>

          </Container >
        </Grid>
      </div>
  );
}

