# Architecture rules

- Social discovery uses authenticated, field-limited queries and dedicated detail routes; private profile settings stay owner-only, and media reads require ownership or a public content reference.
- Communities and private chats use member-scoped row access, with database functions controlling membership changes so participants alone can read discussions.