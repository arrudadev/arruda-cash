import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { toMatchText, toSearchText } from "./search-text";

const database = env.MIGRATION_DB;

// Every character up to the last Latin letter, each between two words, so that each one is told apart.
const latin = Array.from({ length: 0x2c2 - 1 }, (_, index) => `x${String.fromCodePoint(index + 1)}`)
  // A few lowercase into a letter of a later block, which no bank writes.
  .filter((part) => [...toSearchText(part)].every((letter) => letter.charCodeAt(0) < 0x2c2))
  .join("");

// Fictional.
const descriptions = [
  "Posto Exemplo PARC 03/10",
  "PADARIA-AÇAÍ *Fictícia*",
  `Loja ! " # $ % & ' ( ) * + , - . / : Exemplo`,
  "Mercado ; < = > ? @ [ \\ ] ^ _ ` { | } ~ Modelo",
  "  Farmácia\tExemplo\nFilial\r\u00a02  ",
  "Bar · do – Zé — ‘Teste’ “Fictício” • SA",
  "IOF 2º PAGAMENTO 1ª VIA",
  "PAG*D´AVILA N°12 «Matriz» §3 ¿Modelo?",
  "Loja… ‹Exemplo› ‚Teste„ €10 £5 ™ ® № 7 → ★ 🛒 Fim",
  "Um\u2009dois\u202ftrês\u2010quatro\u2212cinco！",
  "***",
  latin,
];

const rows = <Row>(sql: string) =>
  database
    .prepare(sql)
    .all<Row>()
    .then(({ results }) => results);

let correctionsBefore: unknown[];
let transactionsBefore: unknown[];

beforeAll(async () => {
  const before = env.TEST_MIGRATIONS.findIndex(({ name }) => name.startsWith("0006"));
  await applyD1Migrations(database, env.TEST_MIGRATIONS.slice(0, before));

  await database.batch([
    database.prepare(
      "INSERT INTO user (id, name, email) VALUES ('user', 'Fictional User', 'a@example.com')",
    ),
    database.prepare(
      "INSERT INTO bank (id, user_id, name, pluggy_item_id) VALUES ('bank', 'user', 'Banco', 'item')",
    ),
    database.prepare(
      `INSERT INTO bank_account (id, user_id, bank_id, pluggy_account_id, type, original_name)
       VALUES ('account', 'user', 'bank', 'pluggy-account', 'checking', 'Conta')`,
    ),
    database.prepare(
      `INSERT INTO category (id, user_id, name, name_key, color)
       VALUES ('category', 'user', 'Mercado', 'mercado', 'blue')`,
    ),
    ...descriptions.map((description, index) =>
      database
        .prepare(
          `INSERT INTO bank_transaction (
             id, user_id, account_id, pluggy_transaction_id, date, occurred_at, amount_cents,
             description, search_text, first_seen_run_id, last_seen_run_id
           ) VALUES (?, 'user', 'account', ?, '2026-03-10', 0, -1000, ?, ?, 'run-1', 'run-1')`,
        )
        .bind(`t${index}`, `p${index}`, description, toSearchText(description)),
    ),
    database.prepare(
      `INSERT INTO transaction_correction (transaction_id, user_id, category_id, created_at)
       VALUES ('t0', 'user', 'category', 1000)`,
    ),
    database.prepare(
      `INSERT INTO transaction_correction (transaction_id, user_id, ignored_reason, updated_at)
       VALUES ('t1', 'user', 'card_bill', 2000)`,
    ),
  ]);
  correctionsBefore = await rows("SELECT * FROM transaction_correction ORDER BY transaction_id");
  transactionsBefore = await rows("SELECT * FROM bank_transaction ORDER BY id");

  await applyD1Migrations(database, env.TEST_MIGRATIONS);
});

describe("the migration of the rules", () => {
  it("keeps every correction, as made by the user", async () => {
    await expect(
      rows("SELECT * FROM transaction_correction ORDER BY transaction_id"),
    ).resolves.toEqual(
      correctionsBefore.map((correction) => ({
        ...(correction as object),
        source: "user",
        rule_id: null,
      })),
    );
    expect(correctionsBefore).toHaveLength(2);
  });

  it("keeps every transaction, with the words that the app would have saved", async () => {
    await expect(rows("SELECT * FROM bank_transaction ORDER BY id")).resolves.toEqual(
      transactionsBefore.map((transaction) => ({
        ...(transaction as object),
        match_text: toMatchText((transaction as { description: string }).description),
        // Of the migrations after this one.
        own_description: null,
        own_search_text: null,
        own_month: null,
        month: "2026-03",
      })),
    );
    expect(transactionsBefore).toHaveLength(descriptions.length);
  });

  it("leaves the foreign keys valid", async () => {
    await expect(rows("PRAGMA foreign_key_check")).resolves.toEqual([]);
  });
});
