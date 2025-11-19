import { appSchema, tableSchema } from '@nozbe/watermelondb';

export const schema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: 'posts',
      columns: [
        { name: 'server_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'description', type: 'string' },
        { name: 'photo', type: 'string' },
        { name: 'likes', type: 'number' },
        { name: 'user_id', type: 'string', isIndexed: true },
        { name: 'user_name', type: 'string' },
        { name: 'synced', type: 'boolean' },
        { name: 'deleted_at', type: 'number', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'sync_queue',
      columns: [
        { name: 'action', type: 'string' }, // 'create', 'update', 'delete', 'like'
        { name: 'entity', type: 'string' }, // 'post'
        { name: 'entity_id', type: 'string' },
        { name: 'data', type: 'string' }, // JSON stringified data
        { name: 'retries', type: 'number' },
        { name: 'created_at', type: 'number' },
      ],
    }),
  ],
});
