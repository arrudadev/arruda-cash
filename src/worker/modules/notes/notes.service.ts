import { NotFoundError } from "@worker/platform/http/app-error";
import type { Logger } from "@worker/platform/logger/logger";
import type { NoteInput, NotesRepository } from "./notes.repository";

export class NotesService {
  constructor(
    private readonly repository: NotesRepository,
    private readonly logger: Logger,
  ) {}

  list(userId: string, page: number) {
    return this.repository.list(userId, page);
  }

  search(userId: string, text: string) {
    return this.repository.search(userId, text);
  }

  async create(userId: string, input: NoteInput) {
    const note = await this.repository.create(userId, input);
    this.logger.info({ userId, note }, "note created");
    return note;
  }

  async update(id: string, input: NoteInput) {
    const note = await this.repository.update(id, input);
    if (!note) {
      throw new NotFoundError("Note not found");
    }
    return note;
  }

  async delete(userId: string, id: string) {
    if (!(await this.repository.delete(userId, id))) {
      throw new NotFoundError("Note not found");
    }
  }
}
