import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Quote, Star } from "lucide-react";
import { useReviews, type ReviewSource } from "@/hooks/useReviews";

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 flex-shrink-0" fill="none" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
  </svg>
);

const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 flex-shrink-0" fill="#1877F2" aria-hidden="true">
    <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.96h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.09 24 18.1 24 12.07z" />
  </svg>
);

const BbbMark = () => (
  <span
    className="text-[10px] font-extrabold tracking-[0.04em] leading-none text-[hsl(210,85%,32%)]"
    aria-hidden="true"
  >
    BBB
  </span>
);

const SOURCE_LABEL: Record<ReviewSource, string> = {
  google: "Google",
  facebook: "Facebook",
  bbb: "BBB",
};

const SourceMark = ({ source }: { source: ReviewSource }) =>
  source === "google" ? <GoogleIcon /> : source === "facebook" ? <FacebookIcon /> : <BbbMark />;

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "GM";

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-CA", { month: "long", year: "numeric" });
};

const CARDS_PER_PAGE = 3;

const Reviews = () => {
  const { reviews, statuses, loading } = useReviews();
  const [filter, setFilter] = useState<ReviewSource | "all">("all");
  const [page, setPage] = useState(0);

  const counts = useMemo(
    () =>
      reviews.reduce<Record<string, number>>((acc, review) => {
        acc[review.source] = (acc[review.source] ?? 0) + 1;
        return acc;
      }, {}),
    [reviews]
  );

  const average = useMemo(() => {
    if (!reviews.length) return null;
    return reviews.reduce((total, review) => total + review.rating, 0) / reviews.length;
  }, [reviews]);

  const filtered = useMemo(
    () => (filter === "all" ? reviews : reviews.filter((review) => review.source === filter)),
    [reviews, filter]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / CARDS_PER_PAGE));
  const currentPage = Math.min(page, totalPages - 1);
  const visible = filtered.slice(currentPage * CARDS_PER_PAGE, currentPage * CARDS_PER_PAGE + CARDS_PER_PAGE);

  useEffect(() => {
    setPage(0);
  }, [filter]);

  const googleStatus = statuses.find((status) => status.source === "google");
  const profiles = statuses.length
    ? statuses
    : [
        { source: "google" as ReviewSource, label: "Google", profile_url: "https://www.google.com/search?q=cbs+masonry+victoria+bc" },
        { source: "facebook" as ReviewSource, label: "Facebook", profile_url: "https://www.facebook.com/CbsMasonry/reviews/" },
        { source: "bbb" as ReviewSource, label: "BBB", profile_url: "https://www.bbb.org/ca/bc/langford/profile/mason-contractors/cbs-masonry-ltd-0047-26662" },
      ];

  const updatedLabel = googleStatus?.last_synced_at ? formatDate(googleStatus.last_synced_at) : "";

  // The headline mirrors the Google Business Profile itself (e.g. 4.9 from 95 reviews) rather
  // than an average of the subset of reviews we have fetched.
  const googleRating = googleStatus?.average_rating != null ? Number(googleStatus.average_rating) : null;
  const googleTotal = googleStatus?.total_reviews ?? null;
  const hasGoogleAggregate = googleRating !== null && googleTotal !== null;
  const headlineRating = hasGoogleAggregate ? googleRating : average;
  const headlineCaption = hasGoogleAggregate
    ? `${googleTotal} Google reviews`
    : reviews.length
    ? `${reviews.length} review${reviews.length === 1 ? "" : "s"} on the site`
    : "Reviews loading";

  return (
    <section id="reviews" className="py-20 bg-card">
      <div className="mx-auto px-6 md:px-10 max-w-[1280px]">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-8">
          <div>
            <h2 className="text-[clamp(22px,3vw,32px)] font-bold text-foreground mb-3">
              What Our Clients Say
            </h2>
            <div className="w-10 h-[3px] rounded-full bg-primary mb-4" />
            <p className="text-muted-foreground text-sm max-w-md">
              The newest reviews from Google, Facebook and BBB — most recent first.
            </p>
          </div>

          {/* Rating summary */}
          <div className="flex items-center gap-4 px-5 py-4 rounded border border-border bg-background flex-shrink-0">
            <div className="text-4xl font-extrabold text-foreground leading-none">
              {headlineRating === null ? "—" : headlineRating.toFixed(1)}
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-4 h-4 ${
                      headlineRating !== null && star <= Math.round(headlineRating)
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-border"
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs text-muted-foreground">{headlineCaption}</span>
              <span className="text-[11px] text-muted-foreground/80">
                {hasGoogleAggregate ? `${reviews.length} shown here` : ""}
                {hasGoogleAggregate && updatedLabel ? " · " : ""}
                {updatedLabel ? `synced ${updatedLabel}` : ""}
              </span>
            </div>
          </div>
        </div>

        {/* Source filters */}
        <div className="flex flex-wrap items-center gap-2 mb-8">
          <button
            onClick={() => setFilter("all")}
            className={`px-3.5 py-1.5 rounded text-[12px] font-semibold transition-colors ${
              filter === "all"
                ? "bg-primary text-primary-foreground"
                : "bg-background border border-border text-muted-foreground hover:text-foreground hover:border-primary/50"
            }`}
          >
            All sources{reviews.length ? ` (${reviews.length})` : ""}
          </button>
          {(["google", "facebook", "bbb"] as ReviewSource[]).map((source) => (
            <button
              key={source}
              onClick={() => setFilter(source)}
              disabled={!counts[source]}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-[12px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                filter === source
                  ? "bg-primary text-primary-foreground"
                  : "bg-background border border-border text-muted-foreground hover:text-foreground hover:border-primary/50"
              }`}
            >
              <SourceMark source={source} />
              {SOURCE_LABEL[source]}
              {counts[source] ? ` (${counts[source]})` : ""}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
            {[0, 1, 2].map((index) => (
              <div key={index} className="bg-background border border-border rounded p-5 h-56 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-background border border-dashed border-border rounded px-6 py-12 text-center mb-8">
            <Quote className="w-7 h-7 text-muted-foreground/60 mx-auto mb-4" />
            <p className="text-[15px] font-semibold text-foreground mb-2">
              {reviews.length ? "No reviews from this source yet" : "Reviews are syncing"}
            </p>
            <p className="text-sm text-muted-foreground max-w-md mx-auto mb-5">
              {reviews.length
                ? "Pick another source to see the reviews we have."
                : "Our newest Google reviews load automatically. You can also read them on each of our profiles."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {profiles.map((profile) => (
                <a
                  key={profile.source}
                  href={profile.profile_url ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-border text-[12px] font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  <SourceMark source={profile.source} />
                  {profile.label}
                </a>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
              {visible.map((review) => (
                <article
                  key={review.id}
                  className="bg-background border border-border rounded p-5 flex flex-col gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-xs font-bold text-primary-foreground flex-shrink-0">
                        {initialsOf(review.author_name)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-foreground truncate">
                          {review.author_name}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {formatDate(review.reviewed_at)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0 opacity-80">
                      <SourceMark source={review.source} />
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {SOURCE_LABEL[review.source]}
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-3 h-3 ${
                          star <= review.rating ? "fill-yellow-400 text-yellow-400" : "text-border"
                        }`}
                      />
                    ))}
                  </div>

                  {review.body ? (
                    <p className="text-[13px] leading-relaxed text-muted-foreground flex-1">
                      "{review.body}"
                    </p>
                  ) : (
                    <p className="text-[13px] italic text-muted-foreground/70 flex-1">
                      Rated {review.rating} stars
                    </p>
                  )}
                </article>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={() => setPage(Math.max(0, currentPage - 1))}
                  disabled={currentPage === 0}
                  className="w-9 h-9 rounded-full border border-border bg-background text-muted-foreground flex items-center justify-center hover:border-primary hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                  aria-label="Previous reviews"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {totalPages <= 7 ? (
                  <div className="flex gap-2">
                    {Array.from({ length: totalPages }).map((_, index) => (
                      <button
                        key={index}
                        onClick={() => setPage(index)}
                        aria-label={`Reviews page ${index + 1}`}
                        className={`h-1.5 rounded-full transition-all duration-200 border-none ${
                          index === currentPage ? "w-6 bg-primary" : "w-1.5 bg-border hover:bg-muted-foreground"
                        }`}
                      />
                    ))}
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-muted-foreground px-2">
                    Page {currentPage + 1} of {totalPages}
                  </span>
                )}
                <button
                  onClick={() => setPage(Math.min(totalPages - 1, currentPage + 1))}
                  disabled={currentPage === totalPages - 1}
                  className="w-9 h-9 rounded-full border border-border bg-background text-muted-foreground flex items-center justify-center hover:border-primary hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                  aria-label="Next reviews"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        )}

        {/* Profile links */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          {profiles.map((profile) => (
            <a
              key={profile.source}
              href={profile.profile_url ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded border border-border bg-background text-[12px] font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
            >
              <SourceMark source={profile.source} />
              Read {profile.label} reviews
              <ExternalLink className="w-3 h-3" />
            </a>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Reviews;
