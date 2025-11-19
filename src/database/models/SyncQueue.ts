import { Model } from '@nozbe/watermelondb';

export default class SyncQueue extends Model {
  static table = 'sync_queue';
  
  static associations = {
    // Define associations here if needed
  };

  get action() {
    return this._getRaw('action');
  }

  get entity() {
    return this._getRaw('entity');
  }

  get entityId() {
    return this._getRaw('entity_id');
  }

  get data() {
    return this._getRaw('data');
  }

  get retries() {
    return this._getRaw('retries');
  }

  get createdAt() {
    return this._getRaw('created_at');
  }
}
