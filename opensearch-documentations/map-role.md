# Security & Fine Grain Access - Map Roles

We assign Cognito Users to groups that are associated with an IAM role. This role is used to map our Cognito Users to permissions in OpenSearch that are handle by the security plugin. 

As the master user,

Map the users to the roles

```json lines
PUT _plugins/_security/api/rolesmapping/<name of the role that you are mapping>
{
  "backend_roles" : ["arn of cognito group role"]
}
```

Example: 

```json lines
PUT _plugins/_security/api/rolesmapping/investment_banking_role
{
  "backend_roles" : ["arn:aws:iam::XXXXXXXXXX:role/gsos-dev-limited-opensearch-role"]
}
```
