import type { AuthenticatedEnv } from "@worker/modules/auth/auth.middleware";
import type { Context } from "hono";
import { z } from "zod";
import type { NotesService } from "./notes.service";

export const noteSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(10_000),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
});

export const searchQuerySchema = z.object({
  text: z.string().trim().min(1).max(200),
});

type NoteBody = {
  in: { json: z.input<typeof noteSchema> };
  out: { json: z.output<typeof noteSchema> };
};
type ListQuery = {
  in: { query: { page?: string } };
  out: { query: z.output<typeof listQuerySchema> };
};
type SearchQuery = {
  in: { query: z.input<typeof searchQuerySchema> };
  out: { query: z.output<typeof searchQuerySchema> };
};

export class NotesController {
  constructor(private readonly service: NotesService) {}

  list = async (c: Context<AuthenticatedEnv, "/", ListQuery>) =>
    c.json(await this.service.list(c.var.user.id, c.req.valid("query").page));

  search = async (c: Context<AuthenticatedEnv, "/search", SearchQuery>) =>
    c.json(await this.service.search(c.var.user.id, c.req.valid("query").text));

  create = async (c: Context<AuthenticatedEnv, "/", NoteBody>) =>
    c.json(await this.service.create(c.var.user.id, c.req.valid("json")), 201);

  update = async (c: Context<AuthenticatedEnv, "/:id", NoteBody>) =>
    c.json(await this.service.update(c.req.param("id"), c.req.valid("json")));

  delete = async (c: Context<AuthenticatedEnv, "/:id">) => {
    await this.service.delete(c.var.user.id, c.req.param("id"));
    return c.body(null, 204);
  };
}
