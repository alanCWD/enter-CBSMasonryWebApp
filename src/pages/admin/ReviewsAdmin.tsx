import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle, Eye, EyeOff, RefreshCw, Star } from "lucide-react";
import AdminLayout from "@/components/admin/AdminLayout";
import { useReviews, type ReviewSource } from "@/hooks/useReviews";
import { supabase } from "@/integrations/supabase/client";

const SYNC_FUNCTION = "reviews-sync-f343895172b5";

const SOURCE_LABEL: Record<ReviewSource, string> = {
  google: "Google",
  facebook: "Facebook",
  bbb: "BBB",
};

interface AdminReview {
  id: string;
  source: ReviewSource;
  author_name: string;
  rating: number;
  body: string;
  reviewed_at: string;
  is_published: boolean;
}

const formatDate = (value: string | null) => {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
};

const formatDateTime = (value: string | null) => {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleString("en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const ReviewsAdmin = () => {
  const { statuses, syncNow, loading } = useReviews();
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<"held" | "live">("held");
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [form, setForm] = useState({
    source: "bbb" as "facebook" | "bbb",
    author: "",
    rating: "5",
    date: new Date().toISOString().slice(0, 10),
    body: "",
  });
  const [saving, setSaving] = useState(false);

  const loadReviews = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke(SYNC_FUNCTION, {
      body: { action: "list" },
    });
    if (error || data?.error) {
      setLoadError(error?.message || String(data?.error) || "Could not load reviews.");
      return;
    }
    setLoadError("");
    setReviews((data?.reviews ?? []) as AdminReview[]);
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const googleStatus = statuses.find((status) => status.source === "google");
  const held = reviews.filter((review) => !review.is_published);
  const live = reviews.filter((review) => review.is_published);
  const visible = filter === "held" ? held : live;

  const handleSync = async (source: "google" | "facebook") => {
    setSyncing(true);
    setMessage(null);
    const result = await syncNow(source);
    const failed = /fail|could not|not configured|not provisioned|no verified|denied|error/i.test(result);
    setMessage({ kind: failed ? "error" : "ok", text: result });
    await loadReviews();
    setSyncing(false);
  };

  const handleVisibility = async (review: AdminReview) => {
    setBusyId(review.id);
    setMessage(null);
    const { data, error } = await supabase.functions.invoke(SYNC_FUNCTION, {
      body: { action: review.is_published ? "hide" : "publish", id: review.id },
    });
    if (error || data?.error) {
      setMessage({ kind: "error", text: error?.message || String(data?.error) });
    } else {
      setMessage({
        kind: "ok",
        text: review.is_published ? "Review hidden from the site." : "Review published to the site.",
      });
      await loadReviews();
    }
    setBusyId(null);
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);

    const { data, error } = await supabase.functions.invoke(SYNC_FUNCTION, {
      body: {
        action: "add",
        source: form.source,
        author_name: form.author,
        rating: Number(form.rating),
        reviewed_at: form.date,
        body: form.body,
      },
    });

    if (error || data?.error) {
      setMessage({ kind: "error", text: error?.message || String(data?.error) });
    } else {
      setMessage({ kind: "ok", text: `${SOURCE_LABEL[form.source]} review added to the site.` });
      setForm({ ...form, author: "", body: "" });
      await loadReviews();
    }
    setSaving(false);
  };

  return (
    <AdminLayout>
      <div className="mx-auto max-w-[1000px] px-6 py-8 space-y-6">
        <div>
          <h1 className="text-lg font-bold text-foreground">Reviews</h1>
          <p className="text-xs text-muted-foreground mt-1">
            Google reviews sync through your Google Business Profile. Facebook reviews are
            collected by Apify&apos;s Facebook Reviews Scraper (about $0.0025 per review; runs are
            capped at 50 reviews and happen at most once a day). BBB has no public API, so those are
            added by hand below. Reviews below 3 stars are held here instead of publishing
            automatically.
          </p>
        </div>

        {/* Source status */}
        <div className="grid gap-3 sm:grid-cols-3">
          {statuses.map((status) => (
            <div key={status.source} className="rounded-lg border border-border bg-background p-4">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-foreground">{status.label}</span>
                <span
                  className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-sm ${
                    status.is_automatic ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {status.is_automatic ? "Auto" : "Manual"}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-2">
                {status.is_automatic ? "Last sync" : "Last checked"}:{" "}
                <span className="text-foreground">{formatDateTime(status.last_synced_at)}</span>
              </p>
              {status.average_rating != null && status.total_reviews != null && (
                <p className="text-[11px] text-muted-foreground">
                  Profile:{" "}
                  <span className="text-foreground">
                    {Number(status.average_rating).toFixed(1)} · {status.total_reviews} reviews
                  </span>
                </p>
              )}
              <p className="text-[11px] text-muted-foreground">
                On site:{" "}
                <span className="text-foreground">
                  {reviews.filter((review) => review.source === status.source && review.is_published).length}
                </span>
              </p>
              {status.last_message && (
                <p
                  className={`text-[10px] mt-1.5 leading-snug ${
                    status.last_status === "error" ? "text-destructive" : "text-muted-foreground/80"
                  }`}
                >
                  {status.last_message}
                </p>
              )}
            </div>
          ))}
        </div>

        {/* Sync */}
        <div className="rounded-lg border border-border bg-background p-4 flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <p className="text-[12px] font-semibold text-foreground">Automatic sources</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Visitors refresh Google every 6 hours and Facebook once a day. Use these to pull now.
              {googleStatus?.last_status === "error" && (
                <span className="text-destructive"> Google&apos;s last attempt failed.</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleSync("google")}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2 text-[11px] font-bold uppercase tracking-wide bg-primary text-primary-foreground rounded-sm hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync Google
            </button>
            <button
              onClick={() => handleSync("facebook")}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2 text-[11px] font-bold uppercase tracking-wide border border-primary text-primary rounded-sm hover:bg-primary hover:text-primary-foreground disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync Facebook
            </button>
          </div>
        </div>

        {message && (
          <div
            className={`flex items-start gap-2 rounded border px-4 py-3 text-[11px] ${
              message.kind === "ok"
                ? "border-primary/30 bg-primary/5 text-foreground"
                : "border-destructive/30 bg-destructive/5 text-destructive"
            }`}
          >
            {message.kind === "ok" ? (
              <CheckCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            )}
            <span className="leading-relaxed">{message.text}</span>
          </div>
        )}

        {/* Reviews */}
        <div className="rounded-lg border border-border bg-background overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border bg-card/60 flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setFilter("held")}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                filter === "held"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              Held for review ({held.length})
            </button>
            <button
              onClick={() => setFilter("live")}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                filter === "live"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              On the site ({live.length})
            </button>
            <span className="text-[11px] text-muted-foreground ml-auto">
              {loading ? "Loading..." : `${reviews.length} total`}
            </span>
          </div>

          {loadError ? (
            <div className="px-4 py-6 text-[11px] text-destructive">
              {loadError}
              <button onClick={loadReviews} className="ml-2 text-primary hover:underline">
                Try again
              </button>
            </div>
          ) : visible.length === 0 ? (
            <p className="px-4 py-6 text-[11px] text-muted-foreground">
              {filter === "held"
                ? "Nothing is being held. Reviews below 3 stars appear here instead of on the site."
                : "No published reviews yet. Sync Google or Facebook above."}
            </p>
          ) : (
            <ul className="divide-y divide-border max-h-[480px] overflow-y-auto">
              {visible.map((review) => (
                <li key={review.id} className="px-4 py-3 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                    {review.author_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[12px] font-semibold text-foreground">
                        {review.author_name}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {SOURCE_LABEL[review.source]}
                      </span>
                      <span className="flex items-center gap-0.5">
                        {Array.from({ length: review.rating }).map((_, index) => (
                          <Star key={index} className="w-2.5 h-2.5 fill-yellow-400 text-yellow-400" />
                        ))}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {formatDate(review.reviewed_at)}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2">{review.body}</p>
                  </div>
                  <button
                    onClick={() => handleVisibility(review)}
                    disabled={busyId === review.id}
                    title={review.is_published ? "Hide from the site" : "Publish to the site"}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-[10px] font-bold uppercase tracking-wide border transition-colors disabled:opacity-50 flex-shrink-0 ${
                      review.is_published
                        ? "border-border text-muted-foreground hover:border-destructive hover:text-destructive"
                        : "border-primary text-primary hover:bg-primary hover:text-primary-foreground"
                    }`}
                  >
                    {review.is_published ? (
                      <>
                        <EyeOff className="w-3 h-3" />
                        Hide
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" />
                        Publish
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Add a manual review */}
        <form onSubmit={handleAdd} className="rounded-lg border border-border bg-background p-4 space-y-3">
          <p className="text-[12px] font-semibold text-foreground">Add a BBB review by hand</p>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-[11px] text-muted-foreground">
              Source
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value as "facebook" | "bbb" })}
                className="mt-1 w-full text-xs border border-border rounded px-2.5 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="bbb">BBB</option>
                <option value="facebook">Facebook</option>
              </select>
            </label>

            <label className="text-[11px] text-muted-foreground">
              Reviewer
              <input
                value={form.author}
                onChange={(e) => setForm({ ...form, author: e.target.value })}
                required
                maxLength={120}
                placeholder="Callie C."
                className="mt-1 w-full text-xs border border-border rounded px-2.5 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>

            <label className="text-[11px] text-muted-foreground">
              Stars
              <select
                value={form.rating}
                onChange={(e) => setForm({ ...form, rating: e.target.value })}
                className="mt-1 w-full text-xs border border-border rounded px-2.5 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {[5, 4, 3, 2, 1].map((value) => (
                  <option key={value} value={value}>
                    {value} star{value === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[11px] text-muted-foreground">
              Date
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
                className="mt-1 w-full text-xs border border-border rounded px-2.5 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </label>
          </div>

          <label className="block text-[11px] text-muted-foreground">
            Review text
            <textarea
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              required
              maxLength={4000}
              rows={3}
              placeholder="Paste the review exactly as it appears on the profile."
              className="mt-1 w-full text-xs border border-border rounded px-2.5 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"
            />
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-[11px] font-bold uppercase tracking-wide bg-primary text-primary-foreground rounded-sm hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              {saving ? "Saving..." : "Add review"}
            </button>
          </div>
        </form>
      </div>
    </AdminLayout>
  );
};

export default ReviewsAdmin;
