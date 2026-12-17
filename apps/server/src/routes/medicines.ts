import type { FastifyInstance } from "fastify";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { favoriteMedicines, generics, medicines } from "../db/schema.js";
import { staff, staffOnly } from "../lib/auth.js";

export default async function medicineRoutes(app: FastifyInstance) {
  const { db } = app;
  app.get("/medicines/search", { preHandler: staffOnly() }, async (req) => {
    const { q } = z.object({ q: z.string().min(1).max(60) }).parse(req.query);
    const like = `${q.replace(/[%_]/g, "")}%`;
    const fav = sql<boolean>`exists (select 1 from ${favoriteMedicines} f where f.medicine_id = ${medicines.id} and f.doctor_id = ${staff(req).sub})`;
    return db.select({
      id: medicines.id, brandName: medicines.brandName, strength: medicines.strength, form: medicines.form,
      genericId: generics.id, genericName: generics.name, favorite: fav,
    }).from(medicines).innerJoin(generics, eq(generics.id, medicines.genericId))
      .where(and(eq(medicines.active, true), or(ilike(medicines.brandName, like), ilike(generics.name, like))))
      .orderBy(sql`${fav} desc`, asc(medicines.brandName)).limit(20);
  });
}
