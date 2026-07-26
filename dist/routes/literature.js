import { Hono } from "hono";
import { eq, desc, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { literatureItems, literatureConfig, myWorks, literatureCitations } from "../db/schema.js";
import { requireAuth } from "../middleware/auth.js";
/* ── Auto-migrate: buat tabel jika belum ada ── */
async function ensureTables() {
    await db.execute(sql `
    CREATE TABLE IF NOT EXISTS \`my_works\` (
      \`id\`         INT AUTO_INCREMENT PRIMARY KEY,
      \`slug\`       VARCHAR(100) NOT NULL,
      \`title\`      TEXT NOT NULL,
      \`type\`       VARCHAR(20) NOT NULL DEFAULT 'dissertation',
      \`year\`       INT DEFAULT NULL,
      \`structure\`  TEXT DEFAULT '[]',
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY \`my_works_slug_idx\` (\`slug\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
    await db.execute(sql `
    CREATE TABLE IF NOT EXISTS \`literature_citations\` (
      \`id\`         INT AUTO_INCREMENT PRIMARY KEY,
      \`lit_id\`     INT NOT NULL,
      \`work_slug\`  VARCHAR(100) NOT NULL,
      \`section\`    VARCHAR(100) NOT NULL DEFAULT '',
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY \`lit_work_section_idx\` (\`lit_id\`, \`work_slug\`, \`section\`),
      KEY \`lit_id_idx\` (\`lit_id\`),
      KEY \`work_slug_idx\` (\`work_slug\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
    await db.execute(sql `
    CREATE TABLE IF NOT EXISTS \`literature_exclusions\` (
      \`zotero_key\`  VARCHAR(32) PRIMARY KEY,
      \`excluded_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
    // Add new columns to my_works if not exist (MySQL has no ADD COLUMN IF NOT EXISTS)
    for (const colDef of [
        "ADD COLUMN `venue`   VARCHAR(300) DEFAULT NULL",
        "ADD COLUMN `doi`     VARCHAR(200) DEFAULT NULL",
        "ADD COLUMN `authors` VARCHAR(500) DEFAULT NULL",
        "ADD COLUMN `status`  VARCHAR(20)  NOT NULL DEFAULT 'idea'",
    ]) {
        try {
            await db.execute(sql.raw(`ALTER TABLE \`my_works\` ${colDef}`));
        }
        catch { /* already exists */ }
    }
}
ensureTables().catch(err => console.error("[literature] ensureTables error:", err));
export const literatureRoutes = new Hono();
literatureRoutes.use("*", requireAuth);
/* ── helpers ── */
const parse = (s) => { try {
    return JSON.parse(s || "[]");
}
catch {
    return [];
} };
/* ── GET all my works ── */
literatureRoutes.get("/works", async (c) => {
    const rows = await db.select().from(myWorks).orderBy(myWorks.year);
    return c.json(rows.map(r => ({ ...r, structure: parse(r.structure) })));
});
/* ── POST add work ── */
literatureRoutes.post("/works", async (c) => {
    const b = await c.req.json();
    await db.insert(myWorks).values({
        slug: b.slug,
        title: b.title,
        type: b.type || "dissertation",
        status: b.status || "idea",
        year: b.year || null,
        venue: b.venue || null,
        doi: b.doi || null,
        authors: b.authors || null,
        structure: JSON.stringify(b.structure || []),
    });
    return c.json({ ok: true });
});
/* ── PATCH update work ── */
literatureRoutes.patch("/works/:slug", async (c) => {
    const slug = c.req.param("slug");
    const b = await c.req.json();
    const upd = {};
    if (b.title !== undefined)
        upd.title = b.title;
    if (b.type !== undefined)
        upd.type = b.type;
    if (b.status !== undefined)
        upd.status = b.status;
    if (b.year !== undefined)
        upd.year = b.year;
    if (b.venue !== undefined)
        upd.venue = b.venue;
    if (b.doi !== undefined)
        upd.doi = b.doi;
    if (b.authors !== undefined)
        upd.authors = b.authors;
    if (b.structure !== undefined)
        upd.structure = JSON.stringify(b.structure);
    await db.update(myWorks).set(upd).where(eq(myWorks.slug, slug));
    return c.json({ ok: true });
});
/* ── GET Zotero collections (for My Publications picker) ── */
literatureRoutes.get("/works/zotero-collections", async (c) => {
    const [uRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_user_id"));
    const [kRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_api_key"));
    if (!uRow?.value || !kRow?.value)
        return c.json({ error: "Zotero belum dikonfigurasi" }, 400);
    // Fetch regular collections
    const res = await fetch(`https://api.zotero.org/users/${uRow.value}/collections?format=json&limit=100&v=3`, { headers: { "Zotero-API-Key": kRow.value } });
    if (!res.ok)
        return c.json({ error: `Zotero error: ${res.status}` }, 502);
    const colls = (await res.json());
    // Probe total library count for "all library" option
    let totalCount = 0;
    try {
        const totRes = await fetch(`https://api.zotero.org/users/${uRow.value}/items?format=json&limit=1&v=3`, { headers: { "Zotero-API-Key": kRow.value } });
        if (totRes.ok)
            totalCount = parseInt(totRes.headers.get("Total-Results") || "0") || 0;
    }
    catch { /* ignore */ }
    // Probe My Publications count
    let myPubCount = -1; // -1 = not available
    try {
        const pubRes = await fetch(`https://api.zotero.org/users/${uRow.value}/publications/items?format=json&limit=1&v=3`, { headers: { "Zotero-API-Key": kRow.value } });
        if (pubRes.ok)
            myPubCount = parseInt(pubRes.headers.get("Total-Results") || "0") || 0;
    }
    catch { /* ignore */ }
    return c.json([
        { key: "__all_library__", name: "Seluruh Library (item akademik)", count: totalCount },
        ...(myPubCount >= 0 ? [{ key: "__my_publications__", name: "My Publications ★", count: myPubCount }] : []),
        ...colls.map(c => ({ key: c.data.key, name: c.data.name, count: c.meta?.numItems ?? 0 })),
    ]);
});
/* ── POST import works from Zotero collection ── */
literatureRoutes.post("/works/import-zotero", async (c) => {
    const { collectionKey } = await c.req.json();
    const [uRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_user_id"));
    const [kRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_api_key"));
    if (!uRow?.value || !kRow?.value)
        return c.json({ error: "Zotero belum dikonfigurasi" }, 400);
    const ZOTERO_TO_WORK_TYPE = {
        journalArticle: "article", conferencePaper: "conference_paper",
        thesis: "thesis", book: "book", report: "report",
        dissertation: "dissertation", manuscript: "article",
    };
    const ACADEMIC_TYPES = new Set([
        "journalArticle", "conferencePaper", "thesis", "book",
        "report", "dissertation", "manuscript", "preprint",
    ]);
    // Fetch items based on source type
    let allItems = [];
    if (collectionKey === "__my_publications__") {
        const res = await fetch(`https://api.zotero.org/users/${uRow.value}/publications/items?format=json&limit=100&v=3`, { headers: { "Zotero-API-Key": kRow.value } });
        if (res.status === 404)
            return c.json({
                error: "My Publications Zotero Anda kosong. Fitur ini memerlukan item yang dipublikasikan ke zotero.org. Coba pilih koleksi biasa atau 'Seluruh Library'.",
            }, 200);
        if (!res.ok)
            return c.json({ error: `Zotero error: ${res.status}` }, 502);
        allItems = (await res.json());
    }
    else if (collectionKey === "__all_library__") {
        // Paginated fetch, filter by academic types
        let start = 0;
        const limit = 100;
        while (true) {
            const res = await fetch(`https://api.zotero.org/users/${uRow.value}/items?format=json&limit=${limit}&start=${start}&v=3`, { headers: { "Zotero-API-Key": kRow.value } });
            if (!res.ok)
                return c.json({ error: `Zotero error: ${res.status}` }, 502);
            const batch = (await res.json());
            allItems.push(...batch.filter((item) => ACADEMIC_TYPES.has(item.data?.itemType)));
            if (batch.length < limit)
                break;
            start += limit;
        }
    }
    else {
        const res = await fetch(`https://api.zotero.org/users/${uRow.value}/collections/${collectionKey}/items?format=json&limit=100&v=3`, { headers: { "Zotero-API-Key": kRow.value } });
        if (!res.ok)
            return c.json({ error: `Zotero error: ${res.status}` }, 502);
        allItems = (await res.json());
    }
    const items = allItems;
    let imported = 0;
    for (const item of items) {
        const d = item.data;
        if (!d?.title || d.title.length < 5)
            continue;
        const slug = d.title.toLowerCase()
            .replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 60)
            + "-" + (d.date ? parseInt(d.date) || "" : "");
        const year = d.date ? parseInt(d.date) : null;
        const venue = d.publicationTitle || d.proceedingsTitle || d.bookTitle || d.conferenceName || "";
        const authors = (d.creators || [])
            .map((cr) => cr.lastName ? `${cr.lastName}, ${cr.firstName || ""}`.trim() : (cr.name || ""))
            .filter(Boolean).join("; ");
        await db.insert(myWorks).values({
            slug: slug.replace(/-$/, ""),
            title: d.title,
            type: ZOTERO_TO_WORK_TYPE[d.itemType] || "other",
            year: isNaN(year) ? null : year,
            venue: venue || null,
            doi: d.DOI || null,
            authors: authors || null,
            structure: "[]",
        }).onDuplicateKeyUpdate({
            set: { title: d.title, year: isNaN(year) ? null : year, venue: venue || null, doi: d.DOI || null, authors: authors || null },
        });
        imported++;
    }
    return c.json({ ok: true, imported });
});
/* ── DELETE work (POST fallback for Hostinger) ── */
literatureRoutes.post("/works/:slug/delete", async (c) => {
    const slug = c.req.param("slug");
    await db.delete(literatureCitations).where(eq(literatureCitations.workSlug, slug));
    await db.delete(myWorks).where(eq(myWorks.slug, slug));
    return c.json({ ok: true });
});
/* ── GET all items (with citations) ── */
literatureRoutes.get("/items", async (c) => {
    const rows = await db.select().from(literatureItems).orderBy(desc(literatureItems.updatedAt));
    const cits = await db.select().from(literatureCitations);
    const citMap = new Map();
    for (const c of cits) {
        if (!citMap.has(c.litId))
            citMap.set(c.litId, []);
        citMap.get(c.litId).push({ id: c.id, workSlug: c.workSlug, section: c.section });
    }
    return c.json(rows.map(r => ({
        ...r,
        themes: parse(r.themes),
        citedIn: citMap.get(r.id) ?? [],
    })));
});
/* ── POST citation ── */
literatureRoutes.post("/citations", async (c) => {
    const { litId, workSlug, section } = await c.req.json();
    await db.insert(literatureCitations)
        .values({ litId: Number(litId), workSlug, section: section || "" })
        .onDuplicateKeyUpdate({ set: { workSlug } });
    return c.json({ ok: true });
});
/* ── DELETE citation (POST fallback for Hostinger) ── */
literatureRoutes.post("/citations/:id/delete", async (c) => {
    await db.delete(literatureCitations).where(eq(literatureCitations.id, Number(c.req.param("id"))));
    return c.json({ ok: true });
});
/* ── POST add one ── */
literatureRoutes.post("/", async (c) => {
    const b = await c.req.json();
    await db.insert(literatureItems).values({
        title: b.title,
        authors: b.authors || "",
        year: b.year || null,
        journal: b.journal || "",
        doi: b.doi || "",
        themes: JSON.stringify(b.themes || []),
        status: b.status || "belum",
        relevance: b.relevance ?? 3,
        citedIn: JSON.stringify(b.citedIn || []),
        notes: b.notes || null,
    });
    return c.json({ ok: true });
});
/* ── PATCH update ── */
literatureRoutes.patch("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const b = await c.req.json();
    const upd = { updatedAt: new Date() };
    if (b.title !== undefined)
        upd.title = b.title;
    if (b.authors !== undefined)
        upd.authors = b.authors;
    if (b.year !== undefined)
        upd.year = b.year;
    if (b.journal !== undefined)
        upd.journal = b.journal;
    if (b.doi !== undefined)
        upd.doi = b.doi;
    if (b.themes !== undefined)
        upd.themes = JSON.stringify(b.themes);
    if (b.status !== undefined)
        upd.status = b.status;
    if (b.relevance !== undefined)
        upd.relevance = b.relevance;
    if (b.citedIn !== undefined)
        upd.citedIn = JSON.stringify(b.citedIn);
    if (b.notes !== undefined)
        upd.notes = b.notes;
    await db.update(literatureItems).set(upd).where(eq(literatureItems.id, id));
    return c.json({ ok: true });
});
/* ── DELETE ── */
literatureRoutes.delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [item] = await db.select({ zoteroKey: literatureItems.zoteroKey })
        .from(literatureItems).where(eq(literatureItems.id, id)).limit(1);
    await db.delete(literatureItems).where(eq(literatureItems.id, id));
    await db.delete(literatureCitations).where(eq(literatureCitations.litId, id));
    if (item?.zoteroKey)
        await db.execute(sql `INSERT IGNORE INTO \`literature_exclusions\` (\`zotero_key\`) VALUES (${item.zoteroKey})`);
    return c.json({ ok: true });
});
literatureRoutes.post("/:id/delete", async (c) => {
    const id = Number(c.req.param("id"));
    const [item] = await db.select({ zoteroKey: literatureItems.zoteroKey })
        .from(literatureItems).where(eq(literatureItems.id, id)).limit(1);
    await db.delete(literatureItems).where(eq(literatureItems.id, id));
    await db.delete(literatureCitations).where(eq(literatureCitations.litId, id));
    if (item?.zoteroKey)
        await db.execute(sql `INSERT IGNORE INTO \`literature_exclusions\` (\`zotero_key\`) VALUES (${item.zoteroKey})`);
    return c.json({ ok: true });
});
/* ── Zotero config ── */
literatureRoutes.get("/zotero-config", async (c) => {
    const [uRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_user_id"));
    const [kRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_api_key"));
    const configured = !!(uRow?.value && kRow?.value);
    return c.json({
        configured,
        userId: uRow?.value || "",
        apiKeyMasked: kRow?.value ? kRow.value.slice(0, 4) + "••••••••" + kRow.value.slice(-4) : "",
    });
});
literatureRoutes.post("/zotero-config", async (c) => {
    const { userId, apiKey } = await c.req.json();
    await db.insert(literatureConfig).values({ key: "zotero_user_id", value: userId })
        .onDuplicateKeyUpdate({ set: { value: userId } });
    await db.insert(literatureConfig).values({ key: "zotero_api_key", value: apiKey })
        .onDuplicateKeyUpdate({ set: { value: apiKey } });
    return c.json({ ok: true });
});
/* ── Sync from Zotero ── */
literatureRoutes.post("/sync-zotero", async (c) => {
    const [uRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_user_id"));
    const [kRow] = await db.select().from(literatureConfig).where(eq(literatureConfig.key, "zotero_api_key"));
    if (!uRow?.value || !kRow?.value)
        return c.json({ error: "Zotero belum dikonfigurasi" }, 400);
    const ACADEMIC_TYPES = new Set([
        "journalArticle", "conferencePaper", "book", "bookSection",
        "thesis", "report", "preprint", "manuscript", "encyclopediaArticle", "dictionaryEntry",
    ]);
    // Load exclusion list once before looping
    const exclRows = await db.execute(sql `SELECT zotero_key FROM \`literature_exclusions\``);
    const excluded = new Set((Array.isArray(exclRows) ? exclRows : exclRows.rows ?? []).map((r) => r.zotero_key));
    let synced = 0;
    let start = 0;
    const limit = 100;
    while (true) {
        const url = `https://api.zotero.org/users/${uRow.value}/items?format=json&limit=${limit}&start=${start}&v=3`;
        const res = await fetch(url, { headers: { "Zotero-API-Key": kRow.value } });
        if (!res.ok)
            return c.json({ error: `Zotero API error: ${res.status}` }, 502);
        const items = (await res.json());
        if (items.length === 0)
            break;
        for (const item of items) {
            const d = item.data;
            if (!d?.title || d.title.length < 5)
                continue;
            if (!ACADEMIC_TYPES.has(d.itemType))
                continue;
            if (d.key && excluded.has(d.key))
                continue; // skip blacklisted
            const authors = (d.creators || [])
                .map((cr) => cr.lastName || cr.name || "").filter(Boolean).join(", ");
            const year = d.date ? parseInt(d.date) : null;
            await db.insert(literatureItems).values({
                zoteroKey: d.key,
                title: d.title,
                authors,
                year: isNaN(year) ? null : year,
                journal: d.publicationTitle || d.proceedingsTitle || d.bookTitle || "",
                doi: d.DOI || "",
                themes: "[]", status: "belum", relevance: 3, citedIn: "[]",
            }).onDuplicateKeyUpdate({
                set: { title: d.title, authors, year: isNaN(year) ? null : year,
                    journal: d.publicationTitle || d.proceedingsTitle || d.bookTitle || "" },
            });
            synced++;
        }
        if (items.length < limit)
            break;
        start += limit;
    }
    return c.json({ ok: true, synced });
});
/* ── Import from .bib (parsed client-side) ── */
literatureRoutes.post("/import-bib", async (c) => {
    const { items } = await c.req.json();
    let imported = 0;
    for (const item of (items || [])) {
        if (!item.title)
            continue;
        await db.insert(literatureItems).values({
            title: item.title,
            authors: item.authors || "",
            year: item.year || null,
            journal: item.journal || "",
            doi: item.doi || "",
            themes: "[]", status: "belum", relevance: 3, citedIn: "[]",
        });
        imported++;
    }
    return c.json({ ok: true, imported });
});
//# sourceMappingURL=literature.js.map