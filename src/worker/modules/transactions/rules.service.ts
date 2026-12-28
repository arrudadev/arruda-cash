import type { CategoriesService } from "@worker/modules/categories/categories.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import { RuleTextTakenError } from "./rules.errors";
import type { RuleResult, RulesRepository } from "./rules.repository";
import { toMatchText } from "./search-text";

export type RuleInput = { text: string; apply: boolean } & RuleResult;

export class RulesService {
  constructor(
    private readonly repository: RulesRepository,
    private readonly categories: CategoriesService,
  ) {}

  async list(userId: string) {
    const rules = await this.repository.listByUser(userId);
    return rules.sort((first, second) => first.text.localeCompare(second.text, "pt-BR"));
  }

  async preview(userId: string, text: string, ruleId?: string) {
    if (ruleId && !(await this.repository.exists(userId, ruleId))) {
      throw new NotFoundError("Rule not found");
    }
    return this.repository.preview(userId, toMatchText(text), ruleId);
  }

  async create(userId: string, { apply, ...rule }: RuleInput) {
    await this.assertCategory(userId, rule);
    const id = crypto.randomUUID();
    const data = { ...rule, matchText: toMatchText(rule.text) };
    if (!(await this.repository.create(userId, id, data, apply))) {
      throw new RuleTextTakenError();
    }
    return { id };
  }

  async update(userId: string, id: string, { apply, ...rule }: RuleInput) {
    await this.assertCategory(userId, rule);
    const data = { ...rule, matchText: toMatchText(rule.text) };
    if (await this.repository.update(userId, id, data, apply)) {
      return;
    }
    if (!(await this.repository.exists(userId, id))) {
      throw new NotFoundError("Rule not found");
    }
    throw new RuleTextTakenError();
  }

  async delete(userId: string, id: string) {
    if (!(await this.repository.delete(userId, id))) {
      throw new NotFoundError("Rule not found");
    }
  }

  private async assertCategory(userId: string, result: RuleResult) {
    if ("categoryId" in result) {
      await this.categories.assertExists(userId, result.categoryId);
    }
  }
}
