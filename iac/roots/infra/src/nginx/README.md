After deployment of the nginx proxy via the nginx-proxy-stack.ts (make deploy-bastion-host-infra) there are a few steps to be executed in order to connect to OpenSearch Dashboards.
1. Connect to the Nginx proxy server via session manager
2. Run the following commands: 
    3. sudo su
    4. openssl req -x509 -nodes -days 365 -newkey rsa:2048 -keyout /etc/nginx/cert.key -out /etc/nginx/cert.crt 
        5. This generates a self-signed certificate. In production, it is recommended to use SSL certs signed by a third-party certificate authority
        6. Press enter for all of the prompts
    7. systemctl restart nginx.service
    8. Terminate your connect to the instance

Additional Configuration is needed for Amazon Cognito to create a cognito user that is associated with the Master User for OpenSearch:
1. Navigate to the user pool associated with your OpenSearch domain, it should start with OpenSearchCognitoUserPool
2. Create under the user tab, create a user
    3. Don't send an invitation
    4. Call this name this user: master_user@<example.com> (example: master_user@amazon.com)
    5. Set a temporary password, you will have to reset it the first time you log in
6. Go to the Groups tab -> Admin
7. Add master_user@<example.com> to the Admin group

Additional Configuration is needed for Amazon Cognito to create a cognito user that is associated with the Limited User for OpenSearch:
1. Navigate to the user pool associated with your OpenSearch domain, it should start with OpenSearchCognitoUserPool
2. Create under the user tab, create a user
    3. Don't send an invitation
    4. Call this name this user: limited_user@<example.com> (example: limited_user@amazon.com)
    5. Set a temporary password, you will have to reset it the first time you log in
6. Go to the Groups tab -> Limited
7. Add limited_user@<example.com> to the Admin group
8. Note: This user will not have any inherit permissions on for OpenSearch until the MasterUser associates the IAM role for the Limited Group with a role in OpenSearch Dashboards via the security plugin

Access Dashboard via Proxy
1. Go to EC2 console
2. Select the Nginx Proxy Instance
3. Open address of the public IPv4 DNS
4. Sign in with Master User Credentials

Create Limited User Role in OpenSearch Dashboards
1. As the Master User, navigate to the security tab on OpenSearch Dasboards
2. Select create new role
3. Name it "limited-role"
4. Give the role the appropriate cluster, index, document, field and tenent level permissions
5. Create
6. Select Mapped users -> manage mapping
7. Fill the Backend roles box with the value of the LimitedOpenSearchUserRole iam role (example: arn:aws:iam::<aws-account-number>:role/LimitedOpenSearchUserRole)
8. Map


