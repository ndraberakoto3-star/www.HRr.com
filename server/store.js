import fs from 'node:fs/promises';
import path from 'node:path';

const SEED_POST = {
  id: 'seed-welcome',
  author: 'ALLINONE 🌍',
  text: 'Bienvenue dans notre communauté !',
  likes: 0,
  createdAt: '2024-01-01T00:00:00.000Z',
};

function emptyDb() {
  return { posts: [SEED_POST], messages: [], notes: [], users: {}, payments: [] };
}

function normalize(raw) {
  const base = emptyDb();
  const data = raw && typeof raw === 'object' ? raw : {};
  return {
    posts: Array.isArray(data.posts) && data.posts.length ? data.posts : base.posts,
    messages: Array.isArray(data.messages) ? data.messages : [],
    notes: Array.isArray(data.notes) ? data.notes : [],
    users: data.users && typeof data.users === 'object' ? data.users : {},
    payments: Array.isArray(data.payments) ? data.payments : [],
  };
}

/** Stockage JSON simple et durable (un fichier, écritures sérialisées et atomiques). */
export class Store {
  constructor(file) {
    this.file = file;
    this.data = emptyDb();
    this.writeChain = Promise.resolve();
  }

  async init() {
    try {
      const raw = await fs.readFile(this.file, 'utf8');
      this.data = normalize(JSON.parse(raw));
    } catch {
      this.data = emptyDb();
      await this.persist();
    }
    return this;
  }

  persist() {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeChain = this.writeChain.then(async () => {
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      await fs.writeFile(tmp, snapshot);
      await fs.rename(tmp, this.file);
    });
    return this.writeChain;
  }
}
