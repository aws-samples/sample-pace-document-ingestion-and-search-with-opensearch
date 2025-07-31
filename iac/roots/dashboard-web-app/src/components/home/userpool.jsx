import { CognitoUserPool } from 'amazon-cognito-identity-js';
const poolData = {
  UserPoolId: '###SSM_COGNITO_USER_POOL###',
  ClientId: '###SSM_COGNITO_CLIENT_ID###'
};
const userPool = new CognitoUserPool(poolData);
export default userPool;
