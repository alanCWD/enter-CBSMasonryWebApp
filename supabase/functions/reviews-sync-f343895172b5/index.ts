import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * Reviews maintenance for the public site.
 *
 * Google: pulled from the connected Google Business Profile connector.
 * Facebook: collected by the Apify "Facebook Reviews Scraper" actor, because Meta has no reviews
 *   API. Apify bills per review, so automatic runs are capped and throttled.
 * BBB: no public API, so those rows are added by hand from the admin and can be hidden again.
 */

const GATEWAY = "https://api.enter.pro/code/api/v1/edge-function/connectors/operations";
const OP_ACCOUNTS = "81d17072-eaed-49e8-bdf2-1e9f9cc0d196";
const OP_LOCATIONS = "0dd8230b-9585-44f4-a167-0d0667f4661f";
const OP_REVIEWS = "2724480a-712a-4ca9-80ab-d22535e5d900";

const APIFY_ACTOR = "apify~facebook-reviews-scraper";
const FACEBOOK_PAGE_URL = "https://www.facebook.com/CbsMasonry/reviews";
const FACEBOOK_RESULT_LIMIT = 50;
/** Apify charges per review written to the dataset plus a small start fee. */
const APIFY_COST_PER_REVIEW = 0.0025;
const APIFY_START_FEE = 0.001;

/** Visitors trigger a refresh in the background; these keep provider spend bounded. */
const GOOGLE_TTL_MS = 6 * 60 * 60 * 1000;
const FACEBOOK_TTL_MS = 24 * 60 * 60 * 1000;

const MAX_LOCATIONS = 5;
const REVIEWS_PER_LOCATION = 50;
const GOOGLE_MAX_PAGES = 3;
const MANUAL_SOURCES = ["facebook", "bbb"] as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const asObjects = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    : [];

/** The connector wrapper shape is not fixed, so read the first list field that is present. */
const pickList = (data: unknown, keys: string[]): Record<string, unknown>[] => {
  if (!data || typeof data !== "object") return [];
  const record = data as Record<string, unknown>;
  for (const key of keys) {
    const list = asObjects(record[key]);
    if (list.length) return list;
  }
  return [];
};

/** Finds the review list wherever the connector wraps it, without assuming one depth. */
const findReviewItems = (data: unknown, depth = 0): Record<string, unknown>[] => {
  if (!data || typeof data !== "object" || depth > 3) return [];

  const direct = pickList(data, ["reviews", "reviewItems", "items", "reviewSummaries", "locationReviews"]);
  if (direct.length) return direct;

  const record = data as Record<string, unknown>;

  for (const value of Object.values(record)) {
    if (!Array.isArray(value)) continue;
    const nested = value.flatMap((item) =>
      item && typeof item === "object" ? findReviewItems(item, depth + 1) : [],
    );
    if (nested.length) return nested;
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = findReviewItems(value, depth + 1);
      if (nested.length) return nested;
    }
  }

  return [];
};

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const STAR_VALUES: Record<string, number> = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
  STAR_RATING_UNSPECIFIED: 0,
};

const ratingOf = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value)) {
    const rounded = Math.round(value);
    return rounded >= 1 && rounded <= 5 ? rounded : 0;
  }
  if (typeof value === "string") {
    const named = STAR_VALUES[value.toUpperCase()];
    if (named !== undefined) return named;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      const rounded = Math.round(numeric);
      return rounded >= 1 && rounded <= 5 ? rounded : 0;
    }
  }
  return 0;
};

interface ReviewRow {
  source: "google" | "facebook" | "bbb";
  external_id: string;
  author_name: string;
  rating: number;
  body: string;
  reviewed_at: string;
  source_url: string | null;
  is_published: boolean;
  updated_at: string;
}

interface SyncResult {
  source: "google" | "facebook";
  synced: boolean;
  stored: number;
  returned: number;
  message: string;
}

async function callOperation(
  token: string,
  operationId: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const response = await fetch(`${GATEWAY}/${operationId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ input }),
  });

  const payload = await response.json().catch(() => null) as
    | { data?: unknown; error?: { code?: string; message?: string } }
    | null;

  if (!response.ok) {
    const code = payload?.error?.code ?? `HTTP_${response.status}`;
    const message = payload?.error?.message ?? "The review provider call failed.";
    throw new Error(`${code}: ${message}`);
  }

  return payload?.data ?? null;
}

/** The connected Google user may manage several businesses; only this one belongs on this site. */
const BUSINESS_NAME_HINTS = ["cbs masonry"];
const BUSINESS_PHONE_DIGITS = "2502949942";

const isThisBusiness = (item: Record<string, unknown>): boolean => {
  const title = text(item.title).toLowerCase();
  if (BUSINESS_NAME_HINTS.some((hint) => title.includes(hint))) return true;

  const phones = asObjects([item.phoneNumbers])[0] ?? {};
  const phoneText = [
    text(phones.primaryPhone),
    text(item.phoneNumber),
    ...(Array.isArray(phones.additionalPhones) ? phones.additionalPhones.map(text) : []),
  ].join(" ");

  return phoneText.replace(/\D/g, "").includes(BUSINESS_PHONE_DIGITS);
};

/**
 * Finds the verified Google locations belonging to this business, reusing what an earlier sync
 * found. A location is only ever used when it matches the business, so reviews from other
 * businesses on the same Google account are never published here.
 */
async function resolveLocations(token: string, cached: string[]): Promise<string[]> {
  if (cached.length) return cached.slice(0, MAX_LOCATIONS);

  const accounts = await callOperation(token, OP_ACCOUNTS, { page_size: 20 });
  const accountNames = pickList(accounts, ["accounts", "accountDetails", "items"])
    .map((account) => text(account.name))
    .filter((name) => name.startsWith("accounts/"));

  if (!accountNames.length) {
    throw new Error("No Google Business Profile account is available for the connected user.");
  }

  const matched: string[] = [];
  for (const accountName of accountNames) {
    const locations = await callOperation(token, OP_LOCATIONS, {
      account_name: accountName,
      read_mask: "name,title,phoneNumbers",
      page_size: 100,
    });

    for (const item of pickList(locations, ["locations", "locationDetails", "items"])) {
      const rawName = text(item.name);
      if (!rawName || !isThisBusiness(item)) continue;

      const fullName = rawName.startsWith("locations/") ? `${accountName}/${rawName}` : rawName;
      if (fullName.includes("/locations/") && !matched.includes(fullName)) matched.push(fullName);
    }

    if (matched.length) break;
  }

  if (!matched.length) {
    throw new Error(
      "No Google Business Profile location named \u201cCBS Masonry\u201d was found. The connected Google account needs manager access to that profile.",
    );
  }

  return matched.slice(0, MAX_LOCATIONS);
}

/** Reads the first present value among the connector's camelCase and snake_case spellings. */
const firstText = (item: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const value = text(item[key]);
    if (value) return value;
  }
  return "";
};

const firstRating = (item: Record<string, unknown>, keys: string[]): number => {
  for (const key of keys) {
    const rating = ratingOf(item[key]);
    if (rating) return rating;
  }
  // Last resort: any 1-5 integer stored under a star/rating shaped field.
  for (const [key, value] of Object.entries(item)) {
    if (/star|rating|score/i.test(key) && typeof value === "number") {
      const rating = ratingOf(value);
      if (rating) return rating;
    }
  }
  return 0;
};

function googleRows(
  items: Record<string, unknown>[],
  locationName: string,
  profileUrl: string | null,
): ReviewRow[] {
  const now = new Date().toISOString();

  return items.flatMap((item) => {
    // Some payloads wrap the review itself.
    const record = asObjects([item.review])[0] ? { ...item, ...asObjects([item.review])[0] } : item;

    const rating = firstRating(record, [
      "starRating",
      "star_rating",
      "rating",
      "stars",
      "ratingValue",
      "rating_value",
    ]);
    if (!rating) return [];

    const reviewer = asObjects([record.reviewer])[0] ?? asObjects([record.reviewer_info])[0] ?? {};
    const authorName =
      firstText(record, ["reviewerName", "reviewer_name", "authorName", "author_name"]) ||
      firstText(reviewer, ["displayName", "display_name", "name"]) ||
      "Google user";

    const externalId =
      firstText(record, ["reviewId", "review_id", "name", "id"]) ||
      `${locationName}:${firstText(record, ["createTime", "create_time"])}:${authorName}`;

    const reviewedAt =
      firstText(record, ["createTime", "create_time", "updateTime", "update_time", "reviewedAt", "reviewed_at", "date"]) ||
      now;

    return [{
      source: "google" as const,
      external_id: externalId,
      author_name: authorName.slice(0, 120),
      rating,
      body: firstText(record, ["comment", "reviewText", "review_text", "body", "text"]).slice(0, 4000),
      reviewed_at: Number.isNaN(Date.parse(reviewedAt)) ? now : reviewedAt,
      source_url: profileUrl,
      is_published: true,
      updated_at: now,
    }];
  });
}

/** Facebook "recommendations" are binary; a recommendation reads as five stars, a negative as one. */
function facebookRows(items: Record<string, unknown>[], profileUrl: string | null): ReviewRow[] {
  const now = new Date().toISOString();

  return items.flatMap((item) => {
    const externalId = text(item.id) || text(item.legacyId) || text(item.url);
    if (!externalId) return [];

    const recommended = item.isRecommended;
    const rating = recommended === true ? 5 : recommended === false ? 1 : 0;
    if (!rating) return [];

    const reviewer = asObjects([item.user])[0] ?? {};
    let authorName = text(reviewer.name);
    // Facebook hides some reviewer names; show a neutral label rather than a row of asterisks.
    if (!authorName || /^\*+$/.test(authorName)) authorName = "Facebook reviewer";

    const reviewedAt = text(item.date) || text(item.timestamp) || now;

    return [{
      source: "facebook" as const,
      external_id: `fb-${externalId}`,
      author_name: authorName.slice(0, 120),
      rating,
      body: text(item.text).slice(0, 4000),
      reviewed_at: Number.isNaN(Date.parse(reviewedAt)) ? now : reviewedAt,
      source_url: text(item.url) || profileUrl,
      is_published: true,
      updated_at: now,
    }];
  });
}

async function readStatus(supabase: ReturnType<typeof createClient>, source: string) {
  const { data } = await supabase
    .from("review_sync_status")
    .select("last_synced_at, last_status, profile_url, location_names")
    .eq("source", source)
    .maybeSingle();
  return data;
}

async function writeStatus(
  supabase: ReturnType<typeof createClient>,
  source: "google" | "facebook",
  patch: Record<string, unknown>,
) {
  await supabase.from("review_sync_status").upsert({
    source,
    label: source === "google" ? "Google" : "Facebook",
    updated_at: new Date().toISOString(),
    ...patch,
  });
}

/** Reviews this negative are held for the admin instead of publishing straight away. */
const AUTO_PUBLISH_MIN_RATING = 3;

async function storeRows(
  supabase: ReturnType<typeof createClient>,
  rows: ReviewRow[],
): Promise<string | null> {
  if (!rows.length) return null;

  // Hide / publish decisions made in the admin must survive later syncs, so the visibility of
  // a review that is already stored is never overwritten here.
  const { data: existing, error: readError } = await supabase
    .from("site_reviews")
    .select("external_id")
    .eq("source", rows[0].source);
  if (readError) return readError.message;

  const known = new Set((existing ?? []).map((row: { external_id: string }) => row.external_id));
  const fresh = rows
    .filter((row) => !known.has(row.external_id))
    .map((row) => ({ ...row, is_published: row.rating >= AUTO_PUBLISH_MIN_RATING }));
  // Visibility is left exactly as the admin set it, so no is_published column is sent here.
  const updates = rows
    .filter((row) => known.has(row.external_id))
    .map((row) => ({
      source: row.source,
      external_id: row.external_id,
      author_name: row.author_name,
      rating: row.rating,
      body: row.body,
      reviewed_at: row.reviewed_at,
      source_url: row.source_url,
      updated_at: row.updated_at,
    }));

  for (const batch of [fresh, updates]) {
    if (!batch.length) continue;
    const { error } = await supabase
      .from("site_reviews")
      .upsert(batch, { onConflict: "source,external_id" });
    if (error) return error.message;
  }

  return null;
}

async function syncGoogle(
  supabase: ReturnType<typeof createClient>,
  force: boolean,
): Promise<SyncResult> {
  const status = await readStatus(supabase, "google");
  const lastSynced = status?.last_synced_at ? Date.parse(status.last_synced_at) : 0;

  if (!force && lastSynced && Date.now() - lastSynced < GOOGLE_TTL_MS) {
    return { source: "google", synced: false, stored: 0, returned: 0, message: "Already fresh." };
  }

  const token = Deno.env.get("CONNECTOR_RUNTIME_TOKEN_f343895172b5_1663");
  if (!token) throw new Error("The Google Business Profile credential is not provisioned.");

  const cachedLocations = Array.isArray(status?.location_names)
    ? (status.location_names as unknown[]).map(text).filter(Boolean)
    : [];

  let locations: string[];
  try {
    locations = await resolveLocations(token, cachedLocations);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not resolve Google locations.";
    await writeStatus(supabase, "google", {
      location_names: cachedLocations,
      last_status: "error",
      last_message: message.slice(0, 400),
    });
    throw new Error(message);
  }

  const rows: ReviewRow[] = [];
  const responseKeys = new Set<string>();
  let returned = 0;
  let itemFields: string[] = [];
  let googleRating: number | null = null;
  let googleTotal: number | null = null;

  for (const locationName of locations) {
    let cursor: string | undefined;

    for (let page = 0; page < GOOGLE_MAX_PAGES; page += 1) {
      const reviews = await callOperation(token, OP_REVIEWS, {
        location_name: locationName,
        page_size: REVIEWS_PER_LOCATION,
        order_by: "updateTime desc",
        ...(cursor ? { cursor } : {}),
      });

      const record = reviews && typeof reviews === "object" ? (reviews as Record<string, unknown>) : {};
      for (const key of Object.keys(record)) responseKeys.add(key);

      // Google's own headline figures for the profile, not an average of the page we fetched.
      const apiRating = Number(record.average_rating ?? record.averageRating);
      if (Number.isFinite(apiRating) && apiRating > 0) googleRating = apiRating;
      const apiTotal = Number(record.total_review_count ?? record.totalReviewCount);
      if (Number.isFinite(apiTotal) && apiTotal > 0) googleTotal = Math.trunc(apiTotal);

      const items = findReviewItems(reviews);
      returned += items.length;
      if (!itemFields.length && items[0]) itemFields = Object.keys(items[0]).slice(0, 24);
      rows.push(...googleRows(items, locationName, status?.profile_url ?? null));

      cursor = text(record.next_cursor ?? record.nextCursor) || undefined;
      if (!cursor) break;
    }
  }

  const storeError = await storeRows(supabase, rows);
  if (storeError) {
    await writeStatus(supabase, "google", {
      location_names: locations,
      last_status: "error",
      last_message: `Could not store the reviews: ${storeError}`.slice(0, 400),
    });
    throw new Error("Could not store the Google reviews.");
  }

  const syncedAt = new Date().toISOString();
  const message = [
    `${rows.length} stored`,
    `${returned} returned by Google`,
    `from ${locations.length} location${locations.length === 1 ? "" : "s"}`,
    responseKeys.size ? `fields: ${[...responseKeys].join(", ")}` : "no fields returned",
    rows.length ? "" : `item fields: ${itemFields.join(", ") || "none"}`,
  ].filter(Boolean).join(" \u00b7 ").slice(0, 400);

  await writeStatus(supabase, "google", {
    location_names: locations,
    last_synced_at: syncedAt,
    last_status: "ok",
    last_message: message,
    is_automatic: true,
    average_rating: googleRating,
    total_reviews: googleTotal,
  });

  return { source: "google", synced: true, stored: rows.length, returned, message };
}

async function syncFacebook(
  supabase: ReturnType<typeof createClient>,
  force: boolean,
): Promise<SyncResult> {
  const status = await readStatus(supabase, "facebook");
  const lastSynced = status?.last_synced_at ? Date.parse(status.last_synced_at) : 0;

  if (!force && lastSynced && Date.now() - lastSynced < FACEBOOK_TTL_MS) {
    return { source: "facebook", synced: false, stored: 0, returned: 0, message: "Already fresh." };
  }

  const token = Deno.env.get("APIFY_TOKEN");
  if (!token) {
    await writeStatus(supabase, "facebook", {
      is_automatic: false,
      last_status: "error",
      last_message: "The Apify API token is not configured yet.",
    });
    throw new Error("The Apify API token is not configured yet.");
  }

  // run-sync returns the dataset items directly; the timeout keeps the whole call bounded.
  const response = await fetch(
    `https://api.apify.com/v2/acts/${APIFY_ACTOR}/run-sync-get-dataset-items?timeout=110`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        startUrls: [{ url: FACEBOOK_PAGE_URL }],
        resultsLimit: FACEBOOK_RESULT_LIMIT,
      }),
    },
  );

  const raw = await response.text();

  if (!response.ok) {
    const message = `Apify run failed (${response.status}): ${raw.slice(0, 240)}`;
    await writeStatus(supabase, "facebook", {
      is_automatic: true,
      last_status: "error",
      last_message: message.slice(0, 400),
    });
    throw new Error(message);
  }

  let items: Record<string, unknown>[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    items = asObjects(parsed);
  } catch {
    throw new Error("Apify returned a response that could not be read.");
  }

  const rows = facebookRows(items, status?.profile_url ?? null);
  const storeError = await storeRows(supabase, rows);
  if (storeError) {
    await writeStatus(supabase, "facebook", {
      is_automatic: true,
      last_status: "error",
      last_message: `Could not store the reviews: ${storeError}`.slice(0, 400),
    });
    throw new Error("Could not store the Facebook reviews.");
  }

  const syncedAt = new Date().toISOString();
  const cost = (items.length * APIFY_COST_PER_REVIEW + APIFY_START_FEE).toFixed(3);
  const message = [
    `${rows.length} stored`,
    `${items.length} returned by Apify`,
    `estimated cost $${cost}`,
    `limit ${FACEBOOK_RESULT_LIMIT} per run`,
  ].join(" \u00b7 ").slice(0, 400);

  await writeStatus(supabase, "facebook", {
    is_automatic: true,
    last_synced_at: syncedAt,
    last_status: "ok",
    last_message: message,
  });

  return { source: "facebook", synced: true, stored: rows.length, returned: items.length, message };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const action = text(body.action) || "sync";

  try {
    if (action === "status") {
      const { data, error } = await supabase
        .from("review_sync_status")
        .select("source, label, profile_url, is_automatic, last_synced_at, last_status, last_message, average_rating, total_reviews");
      if (error) return json({ error: "Could not read the review sync status.", detail: error.message }, 500);
      return json({ status: data ?? [] });
    }

    if (action === "add") {
      const source = text(body.source);
      if (!MANUAL_SOURCES.includes(source as (typeof MANUAL_SOURCES)[number])) {
        return json({ error: "Only Facebook and BBB reviews can be added by hand." }, 400);
      }

      const authorName = text(body.author_name).slice(0, 120);
      const reviewBody = text(body.body).slice(0, 4000);
      const rating = ratingOf(body.rating);
      const reviewedAt = text(body.reviewed_at);
      const parsedDate = reviewedAt ? new Date(reviewedAt) : new Date();

      if (!authorName) return json({ error: "Add the reviewer's name." }, 400);
      if (!rating) return json({ error: "Choose a rating between 1 and 5 stars." }, 400);
      if (!reviewBody) return json({ error: "Add the review text." }, 400);
      if (Number.isNaN(parsedDate.getTime())) return json({ error: "That review date is not valid." }, 400);

      const { error } = await supabase.from("site_reviews").insert({
        source,
        external_id: `manual-${crypto.randomUUID()}`,
        author_name: authorName,
        rating,
        body: reviewBody,
        reviewed_at: parsedDate.toISOString(),
        source_url: text(body.source_url) || null,
        is_published: true,
        updated_at: new Date().toISOString(),
      });

      if (error) return json({ error: "Could not save the review.", detail: error.message }, 500);
      return json({ ok: true });
    }

    if (action === "hide" || action === "publish") {
      const id = text(body.id);
      if (!id) return json({ error: "Missing review id." }, 400);

      const { data, error } = await supabase
        .from("site_reviews")
        .update({ is_published: action === "publish", updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id");

      if (error) return json({ error: "Could not update the review.", detail: error.message }, 500);
      if (!data?.length) return json({ error: "That review could not be found." }, 404);
      return json({ ok: true });
    }

    if (action === "list") {
      const { data, error } = await supabase
        .from("site_reviews")
        .select("id, source, author_name, rating, body, reviewed_at, is_published")
        .order("reviewed_at", { ascending: false })
        .limit(200);
      if (error) return json({ error: "Could not read the reviews.", detail: error.message }, 500);
      return json({ reviews: data ?? [] });
    }

    if (action !== "sync") {
      return json({ error: `Unknown action: ${action}` }, 400);
    }

    const source = text(body.source);
    const force = body.force === true;
    const results: SyncResult[] = [];
    const failures: string[] = [];

    if (source === "google" || source === "all" || source === "") {
      try {
        results.push(await syncGoogle(supabase, force));
      } catch (error) {
        failures.push(error instanceof Error ? error.message : "Google sync failed.");
      }
    }

    if (source === "facebook" || source === "all" || source === "") {
      try {
        results.push(await syncFacebook(supabase, force));
      } catch (error) {
        failures.push(error instanceof Error ? error.message : "Facebook sync failed.");
      }
    }

    if (!results.length && failures.length) {
      return json({ error: failures.join(" ").slice(0, 600) }, 502);
    }

    const stored = results.reduce((total, result) => total + result.stored, 0);

    return json({
      synced: results.some((result) => result.synced),
      stored,
      results,
      failures,
      last_synced_at: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The review sync failed.";
    return json({ error: message.slice(0, 400) }, 500);
  }
});
