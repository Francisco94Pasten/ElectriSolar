import { defineConfig } from "drizzle-kit";

if (!process.env.DATABASE_URL) {
  throw new Error("Falta la variable de entorno DATABASE_URL");
}

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
  // auth.users lo administra Supabase Auth — solo lo referenciamos para la
  // FK de profiles, nunca queremos que drizzle-kit intente crear/alterar
  // nada dentro del esquema "auth".
  schemaFilter: ["public"],
});
