import { Model } from '@nozbe/watermelondb';

export default class Post extends Model {
  static table = 'posts';
  
  static associations = {
    // Define associations here if needed
  };

  get serverId() {
    return this._getRaw('server_id');
  }

  get description() {
    return this._getRaw('description');
  }

  get photo() {
    return this._getRaw('photo');
  }

  get likes() {
    return this._getRaw('likes');
  }

  get userId() {
    return this._getRaw('user_id');
  }

  get userName() {
    return this._getRaw('user_name');
  }

  get synced() {
    const value = this._getRaw('synced');
    // Garante que retorna um boolean
    return value === true || value === 1;
  }

  get createdAt() {
    return this._getRaw('created_at');
  }

  get updatedAt() {
    return this._getRaw('updated_at');
  }

  get deletedAt() {
    return this._getRaw('deleted_at');
  }
}
