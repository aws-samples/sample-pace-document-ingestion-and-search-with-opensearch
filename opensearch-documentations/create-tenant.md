# Security & Fine Grain Access - Create Tenant
In OpenSearch you have: 

**Global Tenants** - This tenant is shared between every OpenSeach Dashboards user. It does allow for sharing objects among users who have access to it

**Private Tenants** - This tenant is exclusive to each users and can't be shared. It does not allow you to access routes or index patterns created by the user's global tenant.

**Custom Tenants** - Administrators can create custom tenants and assign them to specific roles. Once created, these tenants can then provide spaces for specific groups of users.

As the master user, create a custom tenant for a group to work on: 

```json lines
PUT _plugins/_security/api/tenants/investment_banking
{
  "description": "A tenant for the Investment Banking BU"
}
```
