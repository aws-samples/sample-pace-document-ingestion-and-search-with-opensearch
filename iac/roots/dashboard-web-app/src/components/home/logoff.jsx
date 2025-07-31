import React, {useEffect} from 'react';

import '../common/styles.css';
import '../../styles/base.scss';
import {
  HelpPanel
} from "@cloudscape-design/components";
import {Navigation} from "../common/navigation";
import {CustomAppLayout} from "../common/app-layout";

import {useHistory} from "react-router-dom";
import { CognitoUser } from 'amazon-cognito-identity-js';
import { useSelector } from "react-redux";
import userpool from './userpool';

export default class LogoffView extends React.Component {
  render() {
    return (
        <CustomAppLayout
            navigation={<Navigation activeHref="/"/>}
            navigationOpen={false}
            content={<LogoffContent />}
            contentType="default"
            tools={<ToolsContent />}
            toolsHide={false}
            // labels={appLayoutNavigationLabels}
        />
    );
  }
}

export const ToolsContent = () => (
    <HelpPanel
        header={<h2>OpenSearch Workshops</h2>}
        footer={
          <>
          </>
        }
    >
      <p>
        The OpenSearch Workshop Portal.
      </p>
    </HelpPanel>
);

// The content in the main content area of the App layout
export function LogoffContent() {

  const history = useHistory();

  const user = useSelector( (state) => {
    return state.reducerState.user
  });

  const cognito_user=new CognitoUser({
    Username: user,
    Pool:userpool
  });

  console.log("User : " + user);
  cognito_user.signOut();
//   cognito_user.signOut( () => {console.log("logoff successful");});

  useEffect( () => {
    history.push("/Login");
  });

  // @ts-ignore
  return (
      <div />
  );
}


