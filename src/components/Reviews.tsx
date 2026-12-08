import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Star } from "lucide-react";
import { useReviews, type Review, type ReviewSource } from "@/hooks/useReviews";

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

const BbbIcon = () => (
  <span
    className="w-4 h-4 rounded-[2px] bg-[hsl(215,90%,38%)] text-white text-[6.5px] font-extrabold tracking-tight flex items-center justify-center flex-shrink-0 leading-none"
    aria-hidden="true"
  >
    BBB
  </span>
);

const BBB_REVIEWS_URL =
  "https://www.bbb.org/ca/bc/langford/profile/mason-contractors/cbs-masonry-ltd-0047-26662";

const SOURCE_LABEL: Partial<Record<ReviewSource, string>> = {
  google: "Google",
  facebook: "Facebook",
  bbb: "BBB",
};

const PROFILE_LINKS = [
  {
    id: "google",
    label: "Google",
    url: "https://www.google.com/search?q=cbs+masonry+victoria+bc",
    mark: <GoogleIcon />,
  },
  {
    id: "facebook",
    label: "Facebook",
    url: "https://www.facebook.com/CbsMasonry/reviews/",
    mark: <FacebookIcon />,
  },
  {
    id: "bbb",
    label: "BBB",
    url: BBB_REVIEWS_URL,
    mark: <BbbIcon />,
  },
];

const SourceMark = ({ source }: { source: ReviewSource }) => {
  if (source === "facebook") return <FacebookIcon />;
  if (source === "bbb") return <BbbIcon />;
  return <GoogleIcon />;
};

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

const ReviewCard = ({ review }: { review: Review }) => (
  <article className="snap-start flex-shrink-0 w-[280px] sm:w-[320px] bg-background border border-border rounded p-5 flex flex-col gap-4">
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-xs font-bold text-primary-foreground flex-shrink-0">
          {initialsOf(review.author_name)}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground truncate">{review.author_name}</div>
          <div className="text-[11px] text-muted-foreground">{formatDate(review.reviewed_at)}</div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0 opacity-80">
        <SourceMark source={review.source} />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {SOURCE_LABEL[review.source] ?? review.source}
        </span>
      </div>
    </div>

    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`w-3 h-3 ${star <= review.rating ? "fill-yellow-400 text-yellow-400" : "text-border"}`}
        />
      ))}
    </div>

    {review.body ? (
      <p className="text-[13px] leading-relaxed text-muted-foreground line-clamp-6">{review.body}</p>
    ) : (
      <p className="text-[13px] italic text-muted-foreground/70">Rated {review.rating} stars</p>
    )}
  </article>
);

const Reviews = () => {
  const { reviews, statuses, loading } = useReviews();
  const rowRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  // One date-ordered list across both sources; hidden reviews never reach the browser.
  const ordered = useMemo(
    () =>
      [...reviews].sort(
        (a, b) => new Date(b.reviewed_at).getTime() - new Date(a.reviewed_at).getTime()
      ),
    [reviews]
  );

  const googleStatus = statuses.find((status) => status.source === "google");
  const googleRating =
    googleStatus?.average_rating != null ? Number(googleStatus.average_rating) : null;
  const googleTotal = googleStatus?.total_reviews ?? null;
  const fallbackAverage = reviews.length
    ? reviews.reduce((total, review) => total + review.rating, 0) / reviews.length
    : null;
  const shownRating = googleRating ?? fallbackAverage;
  const shownCaption =
    googleTotal != null
      ? `${googleTotal} Google reviews`
      : reviews.length
      ? `${reviews.length} review${reviews.length === 1 ? "" : "s"}`
      : "Reviews loading";

  const updateEdges = useCallback(() => {
    const element = rowRef.current;
    if (!element) return;
    setEdges({
      start: element.scrollLeft <= 4,
      end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    updateEdges();
    window.addEventListener("resize", updateEdges);
    return () => window.removeEventListener("resize", updateEdges);
  }, [updateEdges, ordered.length]);

  const scrollRow = (direction: 1 | -1) => {
    const element = rowRef.current;
    if (!element) return;
    const step = Math.min(element.clientWidth * 0.9, 700);
    element.scrollBy({ left: step * direction, behavior: "smooth" });
  };

  return (
    <section id="reviews" className="py-20 bg-card">
      <div className="mx-auto px-6 md:px-10 max-w-[1280px]">
        {/* Header: copy left, Google rating summary top right */}
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-8">
          <div>
            <h2 className="text-[clamp(22px,3vw,32px)] font-bold text-foreground mb-3">
              What Our Clients Say
            </h2>
            <div className="w-10 h-[3px] rounded-full bg-primary mb-4" />
            <p className="text-muted-foreground text-sm max-w-md">
              Check out our reviews from Google, Facebook & Better Business Bureau.
            </p>
          </div>

          <div className="flex items-center gap-3 px-5 py-3.5 rounded border border-border bg-background flex-shrink-0">
            <span className="text-4xl font-extrabold text-foreground leading-none">
              {shownRating === null ? "—" : shownRating.toFixed(1)}
            </span>
            <div className="flex flex-col gap-1">
              <div className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-4 h-4 ${
                      shownRating !== null && star <= Math.round(shownRating)
                        ? "fill-yellow-400 text-yellow-400"
                        : "text-border"
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs text-muted-foreground">{shownCaption}</span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex gap-5 overflow-hidden">
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className="flex-shrink-0 w-[280px] sm:w-[320px] bg-background border border-border rounded p-5 h-56 animate-pulse"
              />
            ))}
          </div>
        ) : ordered.length === 0 ? (
          <div className="bg-background border border-dashed border-border rounded px-6 py-12 text-center">
            <p className="text-[15px] font-semibold text-foreground mb-2">Reviews are syncing</p>
            <p className="text-sm text-muted-foreground max-w-md mx-auto mb-5">
              Our newest reviews load automatically. You can also read them on each of our profiles.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {PROFILE_LINKS.map((profile) => (
                <a
                  key={profile.id}
                  href={profile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-border text-[12px] font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  {profile.mark}
                  {profile.label}
                </a>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* One row of reviews, scrolled sideways */}
            <div
              ref={rowRef}
              onScroll={updateEdges}
              className="flex gap-5 overflow-x-auto snap-x snap-mandatory pb-2 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {ordered.map((review) => (
                <ReviewCard key={review.id} review={review} />
              ))}
            </div>

            {/* Scrolling controls */}
            <div className="mt-6 flex items-center justify-between gap-3">
              <span className="text-[12px] text-muted-foreground">
                {ordered.length} review{ordered.length === 1 ? "" : "s"} · scroll for more
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => scrollRow(-1)}
                  disabled={edges.start}
                  aria-label="Previous reviews"
                  className="w-10 h-10 rounded-full border border-border bg-background text-foreground flex items-center justify-center hover:border-primary hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => scrollRow(1)}
                  disabled={edges.end}
                  aria-label="Next reviews"
                  className="w-10 h-10 rounded-full border border-border bg-background text-foreground flex items-center justify-center hover:border-primary hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {PROFILE_LINKS.map((profile) => (
                <a
                  key={profile.id}
                  href={profile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded border border-border bg-background text-[12px] font-semibold text-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  {profile.mark}
                  Read {profile.label} reviews
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export default Reviews;
