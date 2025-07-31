# Security & Fine Grain Access - Roles

In OpenSearch, we must create roles or use the ones OpenSearch comes with, to give OpenSearch permissions to our Cognito Users. Because our Cognito Users are a part of groups, each user in that group is being mapped to the same roles and permissions that are associated the IAM Role that has been mapped to a respective OpenSearch role. 

As the master user, 

Create a role:

```json lines
PUT _plugins/_security/api/roles/<name that you want to give the role>
{
  "cluster_permissions": [
    ],
    "index_permissions": [{
      "index_patterns": [
        "opensearch_dashboards_sample*"
        ],
        "dls": "{\"match\": {\"ExampleField\": true}}",
        "fls": [
          "~ExampleField"
          ],
        "masked_fields": [
          "ExampleField"
          ],
        "allowed_actions": [
          "read"
          ]
    }],
    "tenant_permissions": [{
      "tenant_patterns": [
        "limited_user*"
        ],
        "allowed_actions": [
          "kibana_all_write"
          ]
    }]
}
```

```json lines
PUT _plugins/_security/api/roles/investment_banking_role
{
  "cluster_permissions": [
    ],
    "index_permissions": [{
      "index_patterns": [
        "10-k"
        ],
        "dls": "",
        "fls": [
          "~metadata_fields.convertedby",
          "~metadata_fields.sourcepath",
          "~metadata_fields.docstatus"
          ],
        "masked_fields": [
          "*_s"
          ],
        "allowed_actions": [
          "read"
          ]
    }],
    "tenant_permissions": [
      {
      "tenant_patterns": ["investment_banking"],
      "allowed_actions": ["kibana_all_write"]
      },
      {
      "tenant_patterns": ["global_tenant"],
      "allowed_actions": ["kibana_all_write"]
    }]
}
```