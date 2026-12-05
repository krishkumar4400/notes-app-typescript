import {
  integer,
  pgTable,
  text,
  varchar,
  timestamp,
  boolean,
  index,
} from "drizzle-orm/pg-core";

export const usersTable = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),

  name: varchar({ length: 50 }).notNull(),

  email: varchar({ length: 255 }).notNull().unique(),

  password: text().notNull(),

  createdAt: timestamp().defaultNow().notNull(),

  updatedAt: timestamp().defaultNow().notNull(),
});

export const notesTable = pgTable(
  "notes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),

    title: varchar({ length: 100 }).notNull(),

    content: text().notNull(),

    userId: integer()
      .notNull()
      .references(() => usersTable.id, {
        onDelete: "cascade",
      }),

    isPinned: boolean().default(false).notNull(),

    isArchived: boolean().default(false).notNull(),

    createdAt: timestamp().defaultNow().notNull(),

    updatedAt: timestamp().defaultNow().notNull(),
  },
  (table) => [index("notes_user_id_idx").on(table.userId)],
);
