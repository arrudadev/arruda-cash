import type { Database } from "@worker/platform/database/database";
import { and, desc, eq, like } from "drizzle-orm";
import { notes } from "./notes.schema";

export interface NoteInput {
  title: string;
  content: string;
}

const PAGE_SIZE = 20;

const noteFields = {
  id: notes.id,
  title: notes.title,
  content: notes.content,
  createdAt: notes.createdAt,
};

export class NotesRepository {
  constructor(private readonly database: Database) {}

  list(userId: string, page: number) {
    return this.database
      .select(noteFields)
      .from(notes)
      .where(eq(notes.userId, userId))
      .orderBy(desc(notes.createdAt), desc(notes.id))
      .limit(PAGE_SIZE)
      .offset(page * PAGE_SIZE);
  }

  search(userId: string, text: string) {
    return this.database
      .select(noteFields)
      .from(notes)
      .where(and(eq(notes.userId, userId), like(notes.title, `%${text}%`)))
      .orderBy(desc(notes.createdAt), desc(notes.id))
      .limit(PAGE_SIZE);
  }

  async create(userId: string, input: NoteInput) {
    const note = { id: crypto.randomUUID(), ...input, createdAt: new Date() };
    await this.database.insert(notes).values({ ...note, userId });
    return note;
  }

  async update(id: string, input: NoteInput) {
    const [note] = await this.database
      .update(notes)
      .set(input)
      .where(eq(notes.id, id))
      .returning(noteFields);
    return note;
  }

  async delete(userId: string, id: string) {
    const deleted = await this.database
      .delete(notes)
      .where(and(eq(notes.id, id), eq(notes.userId, userId)))
      .returning({ id: notes.id });
    return deleted.length > 0;
  }
}
