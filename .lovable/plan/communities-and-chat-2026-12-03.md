# Communities and Chat

## Build
- Replace the Communities and Chat placeholders inside the existing Social hub with working views.
- Let signed-in users browse, create, join, and leave communities; each community opens its member-only group discussion.
- Add a chat inbox with private one-to-one conversations and private group chats, including participant selection, message history, and live incoming messages.
- Reuse the private avatars storage and display only approved public identity fields. Keep other pages and Social tabs unchanged.

## Privacy and data safety
- Add the required conversation, membership, community, and message records with owner/member-scoped row-level access.
- Use authenticated database operations for room creation and membership changes; validate empty and overlong messages in the database.
- Keep all message reads and live updates limited to current members; never return email or private profile settings.

## Technical approach
- Apply schema changes through the Lovable database migration tool and regenerate database types through its workflow.
- Build the two views as focused Social components, use existing UI and avatar helpers, and subscribe to filtered message inserts with cleanup on unmount.
- Verify builds, mobile layout, community membership, group creation, message sending, and access boundaries; remove temporary test data.
