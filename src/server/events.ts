import type { Response } from 'express';

export interface SSEEvent {
  type: string;
  data: unknown;
}

class EventBus {
  private userClients = new Map<string, Set<Response>>();
  private groupClients = new Map<string, Set<Response>>();

  addUserClient(userId: string, res: Response): () => void {
    let set = this.userClients.get(userId);
    if (!set) {
      set = new Set();
      this.userClients.set(userId, set);
    }
    set.add(res);
    return () => {
      set?.delete(res);
      if (set && set.size === 0) {
        this.userClients.delete(userId);
      }
    };
  }

  addGroupClient(groupCode: string, res: Response): () => void {
    const key = groupCode.toUpperCase();
    let set = this.groupClients.get(key);
    if (!set) {
      set = new Set();
      this.groupClients.set(key, set);
    }
    set.add(res);
    return () => {
      set?.delete(res);
      if (set && set.size === 0) {
        this.groupClients.delete(key);
      }
    };
  }

  emitToUser(userId: string, type: string, data: unknown): void {
    const set = this.userClients.get(userId);
    if (!set) return;
    const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }

  emitToGroup(groupCode: string, type: string, data: unknown): void {
    const set = this.groupClients.get(groupCode.toUpperCase());
    if (!set) return;
    const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }
}

export const eventBus = new EventBus();
