import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type ReviewSource = "google" | "facebook" | "bbb";

export interface Review {
  id: string;
  source: ReviewSource;
  author_name: string;
  rating: number;
  body: string;
  reviewed_at: string;
  source_url: string | null;
}

export interface ReviewSourceStatus {
  source: ReviewSource;
  label: string;
  profile_url: string | null;
  is_automatic: boolean;
  last_synced_at: string | null;
  last_status: string;
  last_message: string | null;
  /** Google's own profile figures: what customers see on Search and Maps. */
  average_rating: number | null;
  total_reviews: number | null;
}

const SYNC_FUNCTION = "reviews-sync-f343895172b5";

/** Visitors refresh the Google reviews in the background at most this often. */
const CLIENT_SYNC_TTL_MS = 6 * 60 * 60 * 1000;
const SESSION_KEY = "cbs-reviews-sync-requested";

let syncInFlight = false;

/**
 * Reads the published reviews (newest first) plus each source's sync state. When the Google
 * copy is stale, one background sync is requested so the section stays current without a
 * scheduler; the backend enforces its own cooldown.
 */
export const useReviews = () => {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [statuses, setStatuses] = useState<ReviewSourceStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [reviewRows, statusRows] = await Promise.all([
      supabase
        .from("site_reviews")
        .select("id, source, author_name, rating, body, reviewed_at, source_url")
        .eq("is_published", true)
        .order("reviewed_at", { ascending: false })
        .limit(300),
      supabase
        .from("review_sync_status")
        .select("source, label, profile_url, is_automatic, last_synced_at, last_status, last_message, average_rating, total_reviews")
        .order("source"),
    ]);

    if (reviewRows.error) {
      setError("Could not load reviews.");
      setLoading(false);
      return;
    }

    setReviews((reviewRows.data ?? []) as Review[]);
    setStatuses((statusRows.data ?? []) as ReviewSourceStatus[]);
    setError("");
    setLoading(false);
    return statusRows.data ?? [];
  }, []);

  const requestSync = useCallback(async () => {
    if (syncInFlight) return;
    syncInFlight = true;
    try {
      const { data } = await supabase.functions.invoke(SYNC_FUNCTION, {
        body: { action: "sync" },
      });
      if (data?.synced) await load();
    } catch {
      // A failed background refresh must never break the page; the stored reviews stay visible.
    } finally {
      syncInFlight = false;
    }
  }, [load]);

  /** Manual refresh from the admin: always asks the providers and reports what happened. */
  const syncNow = useCallback(async (source: "google" | "facebook" | "all" = "all"): Promise<string> => {
    try {
      const { data, error: invokeError } = await supabase.functions.invoke(SYNC_FUNCTION, {
        body: { action: "sync", force: true, source },
      });
      if (invokeError) return invokeError.message || "The sync request failed.";
      if (data?.error) return String(data.error);

      await load();

      const parts: string[] = [];
      for (const result of data?.results ?? []) {
        const label = result.source === "google" ? "Google" : "Facebook";
        parts.push(`${label}: ${result.synced ? result.message : "already fresh"}`);
      }
      for (const failure of data?.failures ?? []) parts.push(String(failure));

      return parts.length ? parts.join(" · ") : "Nothing needed syncing.";
    } catch (err) {
      return err instanceof Error ? err.message : "The sync request failed.";
    }
  }, [load]);

  useEffect(() => {
    let active = true;

    const boot = async () => {
      const rows = await load();
      if (!active || !rows) return;

      const google = rows.find((row) => row.source === "google");
      const lastSynced = google?.last_synced_at ? Date.parse(google.last_synced_at) : 0;
      const stale = !lastSynced || Date.now() - lastSynced > CLIENT_SYNC_TTL_MS;
      const alreadyAsked = sessionStorage.getItem(SESSION_KEY);

      if (stale && !alreadyAsked) {
        sessionStorage.setItem(SESSION_KEY, "1");
        requestSync();
      }
    };

    boot();

    return () => {
      active = false;
    };
  }, [load, requestSync]);

  return { reviews, statuses, loading, error, refresh: load, syncNow };
};
