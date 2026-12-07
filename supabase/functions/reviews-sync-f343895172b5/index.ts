import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * Reviews maintenance: pulls Google Business Profile reviews through the connected connector
 * and keeps the public review store current. Facebook and BBB offer no read API, so their rows
 * are added here from the admin and can be hidden again.
 */

const GATEWAY = "https://api.enter.pro/code/api/v1/edge-function/connectors/operations";
const OP_ACCOUNTS = "81d17072-eaed-49e8-bdf2-1e9f9cc0d196";
const OP_LOCATIONS = "0dd8230b-9585-44f4-a167-0d0667f4661f";
const OP_REVIEWS = "2724480a-712a-4ca9-80ab-d22535e5d900";

/** Visitors trigger the sync in the background; this keeps provider calls rare. */
const SYNC_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_LOCATIONS = 5;
const REVIEWS_PER_LOCATION = 50;
const REVIEW_SOURCES = ["facebook", "bbb"] as const;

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

  // locationReviews / grouped shapes nest the reviews per location.
  for (const value of Object.values(record)) {
    if (!Array.isArray(value)) continue;
    const nested = value.flatMap((item) => {
      const entry = item && typeof item === "object" ? findReviewItems(item, depth + 1) : [];
      return entry;
    });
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

async function callOperation(
  token: string,
  operationId: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const response = await fetch(`${GATEWAY}/${operationId}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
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

/** True when this Google location is the business this site belongs to. */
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
 * found. A location is only ever used when its title matches the business, so reviews from other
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
      if (!rawName) continue;
      if (!isThisBusiness(item)) continue;

      // Google returns location ids either as accounts/{a}/locations/{l} or as locations/{l}.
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

interface ReviewRow {
  source: "google";
  external_id: string;
  author_name: string;
  rating: number;
  body: string;
  reviewed_at: string;
  source_url: string | null;
  is_published: boolean;
  updated_at: string;
}

function toReviewRows(
  items: Record<string, unknown>[],
  locationName: string,
  profileUrl: string | null,
): ReviewRow[] {
  const now = new Date().toISOString();

  return items.flatMap((item) => {
    const rating = ratingOf(item.starRating ?? item.rating);
    if (!rating) return [];

    const reviewer = asObjects([item.reviewer])[0] ?? {};
    const authorName =
      text(item.reviewerName) || text(reviewer.displayName) || text(item.authorName) || "Google user";

    const externalId =
      text(item.reviewId) || text(item.name) || `${locationName}:${text(item.createTime)}:${authorName}`;

    const reviewedAt =
      text(item.createTime) || text(item.updateTime) || text(item.reviewedAt) || now;

    return [{
      source: "google" as const,
      external_id: externalId,
      author_name: authorName.slice(0, 120),
      rating,
      body: (text(item.comment) || text(item.reviewText) || text(item.body)).slice(0, 4000),
      reviewed_at: Number.isNaN(Date.parse(reviewedAt)) ? now : reviewedAt,
      source_url: profileUrl,
      is_published: true,
      updated_at: now,
    }];
  });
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
        .select("source, label, profile_url, is_automatic, last_synced_at, last_status, last_message");
      if (error) return json({ error: "Could not read the review sync status.", detail: error.message }, 500);
      return json({ status: data ?? [] });
    }

    if (action === "add") {
      const source = text(body.source);
      if (!REVIEW_SOURCES.includes(source as (typeof REVIEW_SOURCES)[number])) {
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

    if (action === "hide") {
      const id = text(body.id);
      if (!id) return json({ error: "Missing review id." }, 400);

      const { data, error } = await supabase
        .from("site_reviews")
        .update({ is_published: false, updated_at: new Date().toISOString() })
        .eq("id", id)
        .in("source", [...REVIEW_SOURCES])
        .select("id");

      if (error) return json({ error: "Could not hide the review.", detail: error.message }, 500);
      if (!data?.length) return json({ error: "That review is not an editable Facebook or BBB review." }, 404);
      return json({ ok: true });
    }

    if (action !== "sync") {
      return json({ error: `Unknown action: ${action}` }, 400);
    }

    const { data: googleStatus } = await supabase
      .from("review_sync_status")
      .select("location_names, last_synced_at, profile_url")
      .eq("source", "google")
      .maybeSingle();

    const lastSyncedAt = googleStatus?.last_synced_at ? Date.parse(googleStatus.last_synced_at) : 0;
    const force = body.force === true;

    if (!force && lastSyncedAt && Date.now() - lastSyncedAt < SYNC_TTL_MS) {
      return json({
        synced: false,
        reason: "fresh",
        last_synced_at: googleStatus?.last_synced_at ?? null,
      });
    }

    const token = Deno.env.get("CONNECTOR_RUNTIME_TOKEN_f343895172b5_1663");
    if (!token) {
      return json({ error: "The Google Business Profile credential is not provisioned." }, 500);
    }

    const cachedLocations = Array.isArray(googleStatus?.location_names)
      ? (googleStatus.location_names as unknown[]).map(text).filter(Boolean)
      : [];

    let locations: string[];
    try {
      locations = await resolveLocations(token, cachedLocations);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not resolve Google locations.";
      await supabase.from("review_sync_status").upsert({
        source: "google",
        label: "Google",
        location_names: cachedLocations,
        last_status: "error",
        last_message: message.slice(0, 400),
        updated_at: new Date().toISOString(),
      });
      return json({ error: message }, 502);
    }

    const rows: ReviewRow[] = [];
    const responseKeys = new Set<string>();
    let returned = 0;

    for (const locationName of locations) {
      const reviews = await callOperation(token, OP_REVIEWS, {
        location_name: locationName,
        page_size: REVIEWS_PER_LOCATION,
        order_by: "updateTime desc",
      });

      if (reviews && typeof reviews === "object") {
        for (const key of Object.keys(reviews as object)) responseKeys.add(key);
      }

      const items = findReviewItems(reviews);
      returned += items.length;
      rows.push(...toReviewRows(items, locationName, googleStatus?.profile_url ?? null));
    }

    if (rows.length) {
      const { error } = await supabase
        .from("site_reviews")
        .upsert(rows, { onConflict: "source,external_id" });
      if (error) {
        await supabase.from("review_sync_status").upsert({
          source: "google",
          label: "Google",
          location_names: locations,
          last_status: "error",
          last_message: `Could not store the reviews: ${error.message}`.slice(0, 400),
          updated_at: new Date().toISOString(),
        });
        return json({ error: "Could not store the Google reviews.", detail: error.message }, 500);
      }
    }

    const syncedAt = new Date().toISOString();
    await supabase.from("review_sync_status").upsert({
      source: "google",
      label: "Google",
      location_names: locations,
      last_synced_at: syncedAt,
      last_status: "ok",
      last_message: [
        `${rows.length} stored`,
        `${returned} returned by Google`,
        `from ${locations.length} location${locations.length === 1 ? "" : "s"}`,
        responseKeys.size ? `fields: ${[...responseKeys].join(", ")}` : "no fields returned",
      ].join(" · ").slice(0, 400),
      updated_at: syncedAt,
    });

    return json({ synced: true, stored: rows.length, locations: locations.length, last_synced_at: syncedAt });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The review sync failed.";
    return json({ error: message.slice(0, 400) }, 500);
  }
});
