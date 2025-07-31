import React, {useState} from 'react';

import '../common/styles.css';
import '../../styles/base.scss';
import {
  Box,
  Button, Container,
  Flashbar, Form, FormField,
  Grid, Header,
  HelpPanel, 
  SpaceBetween
} from "@cloudscape-design/components";
import {Navigation} from "../common/navigation";
import {CustomAppLayout} from "../common/app-layout";
import Input from "@cloudscape-design/components/input";
import {storeUser, storeToken} from "../../redux/actions";

import {useHistory} from "react-router-dom";
import {useDispatch} from "react-redux";
import {v4 as uuid4} from "uuid";
import { SessionContext } from '../contexts/SessionContext';
import { AuthenticationDetails, CognitoUser } from 'amazon-cognito-identity-js';
import userpool from './userpool';

export default class LoginView extends React.Component {
  render() {
    return (
        <CustomAppLayout
            navigation={<Navigation activeHref="/"/>}
            navigationOpen={false}
            content={<LoginContent />}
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
export function LoginContent() {

  const history = useHistory();
  const dispatch = useDispatch();

  const [user, setUser] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [notifications, setNotifications] = useState([]);

  const [userError, setUserError] = React.useState("");
  const [passwordError, setPasswordError] = React.useState("");

  const session = React.useContext(SessionContext);

  const addNotification = (message) => {
    const list = []
    for (let notification of notifications) {
      list.push(notification)
    }
    list.push({
      type: 'error',
      content: message,
      statusIconAriaLabel: 'error',
      dismissLabel: 'Dismiss all messages',
      dismissible: true,
      onDismiss: () => setNotifications([]),
      id: uuid4(),
    });
    setNotifications(list);
  };

  const validateForm = () =>  {

    setUserError("");
    setPasswordError("");

    if (user === "") {
      setUserError("User is required.")
    }

    if (password === "") {
      setPasswordError("Password is required.")
    }

    if (userError !== "" || passwordError !== "") {
      return false;
    }
    else {
      return true;
    }
  }

  const login=()=>{
    return new Promise((resolve,reject)=>{

      if (validateForm()) {
        const cognito_user=new CognitoUser({
            Username:user,
            Pool:userpool
        });

        const authDetails= new AuthenticationDetails({
            Username:user,
            Password:password
        });

        cognito_user.authenticateUser(authDetails,{
            onSuccess:(result)=>{
                console.log("login successful");
                let idToken = result.getIdToken().getJwtToken();
                dispatch(storeUser(user));
                dispatch(storeToken(idToken));
                history.push("/");
                  // }
                resolve(result);
            },
            onFailure:(err)=>{
                console.log("login failed",err);
                console.log("Got error in login function");
                console.log(err);
                addNotification("Incorrect username or password.")
                reject(err);
            }
        });
      }
    });
  };

  // @ts-ignore
  return (
      <div>
        <Box margin={{ bottom: 'l' }}>
          <div className="back_ground_black">
            <Box padding={{ vertical: 'xxl', horizontal: 's' }}>
              <Grid
                  gridDefinition={[
                    { colspan: { xl: 6, l: 5, s: 10, xxs: 10 }, offset: { l: 2, xxs: 1 } }
                  ]}
              >
                <div className="text_white">
                  <SpaceBetween size="xl">
                    <Box variant="h1" fontWeight="bold" padding="n" fontSize="display-l" color="inherit">
                    OpenSearch Workshop
                    </Box>
                    <Box variant="h3" fontWeight="bold">
                      <span className="text_white">
                        The OpenSearch Workshop Portal
                      </span>
                    </Box>
                    <Box>
                      <Button disabled="true" href="/Analytics" variant="primary">Open Dashboard</Button>
                    </Box>
                  </SpaceBetween>
                </div>

              </Grid>
            </Box>
          </div>
          <div className="border_black">
            <Box margin={{ top: 's' }} padding={{ top: 'xxl', horizontal: 's' }}>
              <Box>
                <br/>
                <br/>
              </Box>
              <Grid
                  gridDefinition={[
                    { colspan: 8, offset: 2 }
                  ]}
              >
                <div>
                  <Container
                      header={
                        <Header
                            variant="h2"
                            description={session.user ? session.user.username : ""}
                            actions={
                              <SpaceBetween direction="horizontal" size="xs">
                                <Button variant="primary" onClick={({ detail }) => login()}>Login</Button>
                              </SpaceBetween>
                            }
                        >Welcome to OpenSearch Workshop</Header>
                      }
                  >
                    <form><Form>
                      <SpaceBetween direction="vertical" size="xs">
                        <FormField
                            stretch="true"
                            label="Username"
                            errorText={userError}
                        >
                          <Input
                              value={user}
                              onChange={event =>
                                  setUser(event.detail.value)
                              }
                          />
                        </FormField>
                        <FormField
                            stretch="true"
                            label="Password"
                            errorText={passwordError}
                        >
                          <Input
                              type="password"
                              value={password}
                              onChange={event => setPassword(event.detail.value)}
                          />
                        </FormField>
                      </SpaceBetween>
                    </Form></form>

                  </Container>
                  <Box margin={{ top: 's', bottom: 'xl' }} padding={{ top: 'xl',  horizontal: 'xl' }}>
                    <SpaceBetween size="xl">
                      <div>
                        <Flashbar items={notifications} />
                      </div>

                    </SpaceBetween>
                  </Box>
                </div>

              </Grid>
              <Box>
                <br/>
              </Box>
            </Box>
            <Box margin={{ top: 's' }} padding={{ top: 'xxl', horizontal: 's' }}>
            </Box>
          </div>
        </Box>

      </div>
  );
}


