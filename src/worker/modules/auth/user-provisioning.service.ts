import { ConflictError } from "@worker/platform/http/app-error";
import { z } from "zod";
import type { Auth } from "./auth";

export const newUserSchema = z.object({
  name: z.string().trim().min(1),
  email: z.email(),
  password: z.string().min(8).max(128),
});

export type NewUser = z.infer<typeof newUserSchema>;

export class UserProvisioningService {
  constructor(private readonly auth: Auth) {}

  async createUser(input: NewUser) {
    const { name, email, password } = newUserSchema.parse(input);
    const { internalAdapter, password: hasher } = await this.auth.$context;

    if (await internalAdapter.findUserByEmail(email)) {
      throw new ConflictError(`A user with email ${email} already exists`);
    }

    const passwordHash = await hasher.hash(password);
    const user = await internalAdapter.createUser({ name, email }, { method: "admin" });

    try {
      await internalAdapter.linkAccount({
        userId: user.id,
        providerId: "credential",
        accountId: user.id,
        password: passwordHash,
      });
    } catch (error) {
      // D1 has no interactive transactions, so undo the first write by hand.
      await internalAdapter.deleteUser(user.id);
      throw error;
    }

    return { id: user.id, name: user.name, email: user.email };
  }
}
