import type { Room } from './types';

/** Storage abstraction so rooms can later live in Redis instead of memory. */
export interface RoomStore {
  get(code: string): Room | undefined;
  has(code: string): boolean;
  set(room: Room): void;
  delete(code: string): void;
  all(): Room[];
}

export class MemoryRoomStore implements RoomStore {
  private rooms = new Map<string, Room>();
  get(code: string) {
    return this.rooms.get(code);
  }
  has(code: string) {
    return this.rooms.has(code);
  }
  set(room: Room) {
    this.rooms.set(room.code, room);
  }
  delete(code: string) {
    this.rooms.delete(code);
  }
  all() {
    return [...this.rooms.values()];
  }
}
