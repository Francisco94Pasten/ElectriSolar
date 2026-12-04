import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Falta la variable de entorno DATABASE_URL");
}

// prepare:false porque el connection string usa el transaction pooler de
// Supabase (puerto 6543), que no soporta prepared statements.
const client = postgres(connectionString, { prepare: false });

export const db = drizzle(client, { schema });
