import type { CategoriesService } from "@worker/modules/categories/categories.service";
import { NotFoundError } from "@worker/platform/http/app-error";
import { RuleTextMismatchError, RuleTextTakenError } from "./rules.errors";
import type { RuleResult, RulesRepository } from "./rules.repository";
import { toMatchText } from "./search-text";

export type RuleInput = { text: string; apply: boolean } & RuleResult;

export type NewRule = RuleInput & { transactionId?: string | undefined };

export class RulesService {
  constructor(
    private readonly repository: RulesRepository,
    private readonly categories: CategoriesService,
  ) {}

  async list(userId: string) {
    const rules = await this.repository.listByUser(userId);
    return rules.sort((first, second) => first.text.localeCompare(second.text, "pt-BR"));
  }

  async preview(userId: string, text: string, ruleId?: string, transactionId?: string) {
    if (ruleId && !(await this.repository.exists(userId, ruleId))) {
      throw new NotFoundError("Rule not found");
    }
    const matchText = toMatchText(text);
    const matches = transactionId ? await this.takes(userId, transactionId, matchText) : undefined;
    const preview = await this.repository.preview(userId, matchText, ruleId, transactionId);
    return matches === undefined ? preview : { ...preview, matches };
  }

  async matching(userId: string, transactionId: string) {
    const matching = await this.repository.matching(userId, transactionId);
    if (!matching) {
      throw new NotFoundError("Transaction not found");
    }
    return matching;
  }

  async create(userId: string, { apply, transactionId, ...rule }: NewRule) {
    await this.assertCategory(userId, rule);
    const id = crypto.randomUUID();
    const data = { ...rule, matchText: toMatchText(rule.text) };
    if (!(await this.repository.create(userId, id, data, apply, transactionId))) {
      if (transactionId && !(await this.takes(userId, transactionId, data.matchText))) {
        throw new RuleTextMismatchError();
      }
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

  private async takes(userId: string, transactionId: string, matchText: string) {
    const takes = await this.repository.takesTransaction(userId, transactionId, matchText);
    if (takes === undefined) {
      throw new NotFoundError("Transaction not found");
    }
    return takes;
  }

  private async assertCategory(userId: string, result: RuleResult) {
    if ("categoryId" in result) {
      await this.categories.assertExists(userId, result.categoryId);
    }
  }
}
