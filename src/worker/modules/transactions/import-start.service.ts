import type { ImportStartRepository } from "./import-start.repository";

export class ImportStartService {
  constructor(private readonly repository: ImportStartRepository) {}

  async get(userId: string) {
    return { month: (await this.repository.find(userId)) ?? null };
  }

  async preview(userId: string, month: string) {
    return { removed: await this.repository.countBefore(userId, month) };
  }

  async save(userId: string, month: string) {
    return { removed: await this.repository.save(userId, month) };
  }
}
