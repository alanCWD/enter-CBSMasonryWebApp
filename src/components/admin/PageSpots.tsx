import { ImageIcon, Star, X } from "lucide-react";
import type { ManagedPage, MediaFileRecord, PageSpot } from "@/lib/media";

interface PageSpotsProps {
  page: ManagedPage;
  slots: Record<string, string>;
  selectedSlot: string | null;
  onSelect: (key: string) => void;
  onClear: (key: string) => void;
  /** Photos currently featured on the home page (home page mode only). */
  featuredFiles: MediaFileRecord[];
  onToggleFeatured: (file: MediaFileRecord) => void;
}

interface SlotCardProps {
  spot: PageSpot;
  image?: string;
  isSelected: boolean;
  aspect: string;
  numbered?: boolean;
  onSelect: (key: string) => void;
  onClear: (key: string) => void;
}

const SlotCard = ({ spot, image, isSelected, aspect, numbered, onSelect, onClear }: SlotCardProps) => (
  <div
    onClick={() => onSelect(spot.key)}
    title={`${spot.label} — ${spot.hint}`}
    className={`relative rounded-lg border bg-background overflow-hidden cursor-pointer transition-all ${
      isSelected
        ? "border-primary ring-2 ring-primary/25 shadow-md"
        : "border-border hover:border-primary/60"
    }`}
  >
    <div className="relative" style={{ aspectRatio: aspect }}>
      {image ? (
        <img
          src={image}
          alt={spot.label}
          className="w-full h-full object-cover"
          crossOrigin="anonymous"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="w-full h-full bg-muted/50 flex flex-col items-center justify-center gap-1">
          <ImageIcon className="w-4 h-4 text-muted-foreground/70" />
          <span className="text-[10px] text-muted-foreground">Empty</span>
        </div>
      )}

      {numbered && (
        <span className="absolute bottom-1 left-1 min-w-4 h-4 px-1 rounded-sm bg-black/60 text-[9px] font-semibold text-white flex items-center justify-center">
          {spot.galleryIndex}
        </span>
      )}

      {image && (
        <button
          onClick={(event) => {
            event.stopPropagation();
            onClear(spot.key);
          }}
          title="Clear this spot"
          className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 flex items-center justify-center hover:bg-destructive transition-colors"
        >
          <X className="w-3 h-3 text-white" />
        </button>
      )}
    </div>

    {!numbered && (
      <div className="px-2.5 py-2 border-t border-border">
        <p className="text-[11px] font-semibold text-foreground truncate">{spot.label}</p>
        <p className="text-[10px] text-muted-foreground leading-snug mt-0.5 truncate" title={spot.hint}>
          {spot.hint}
        </p>
      </div>
    )}
  </div>
);

/**
 * The spots for one page. Service pages get their hero, feature, Before / After and numbered
 * gallery positions; the home page shows the pool of photos featured in its gallery.
 */
const PageSpots = ({
  page,
  slots,
  selectedSlot,
  onSelect,
  onClear,
  featuredFiles,
  onToggleFeatured,
}: PageSpotsProps) => {
  const filledSpots = page.spots.filter((spot) => slots[spot.key]).length;
  const filledGallery = page.gallery.filter((spot) => slots[spot.key]).length;

  return (
    <div className="flex flex-col overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border bg-card/60 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
          {page.isHome ? "Home page gallery" : "Page spots"}
        </span>
        {selectedSlot ? (
          <span className="text-[10px] text-primary font-medium animate-pulse whitespace-nowrap">
            Pick a photo →
          </span>
        ) : (
          <span className="text-[10px] text-muted-foreground whitespace-nowrap">
            {page.isHome
              ? `${featuredFiles.length} featured`
              : `${filledSpots + filledGallery}/${page.spots.length + page.gallery.length}`}
          </span>
        )}
      </div>

      <div className="lg:flex-1 lg:overflow-y-auto p-3 space-y-4">
        {page.isHome ? (
          <>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              The home page gallery rotates through these photos. Use the star in the library to
              add a photo, or the × here to take one out.
            </p>
            {featuredFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-3 py-8 text-center">
                <Star className="w-4 h-4 text-muted-foreground/70 mx-auto mb-2" />
                <p className="text-[11px] text-muted-foreground">
                  No photos featured yet — the gallery shows placeholder photos until you add some.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {featuredFiles.map((file) => (
                  <div
                    key={file.cdnUrl}
                    className="relative rounded overflow-hidden border border-border"
                    style={{ aspectRatio: "1" }}
                  >
                    <img
                      src={file.cdnUrl}
                      alt={file.fileName}
                      className="w-full h-full object-cover"
                      crossOrigin="anonymous"
                      loading="lazy"
                      decoding="async"
                    />
                    <button
                      onClick={() => onToggleFeatured(file)}
                      title="Remove from the home page gallery"
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 flex items-center justify-center hover:bg-destructive transition-colors"
                    >
                      <X className="w-3 h-3 text-white" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              {page.spots.map((spot) => (
                <SlotCard
                  key={spot.key}
                  spot={spot}
                  image={slots[spot.key]}
                  isSelected={selectedSlot === spot.key}
                  aspect="16/10"
                  onSelect={onSelect}
                  onClear={onClear}
                />
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Project gallery
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-sm ${
                    filledGallery === page.gallery.length
                      ? "bg-primary/10 text-primary"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {filledGallery}/{page.gallery.length}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {page.gallery.map((spot) => (
                  <SlotCard
                    key={spot.key}
                    spot={spot}
                    image={slots[spot.key]}
                    isSelected={selectedSlot === spot.key}
                    aspect="1"
                    numbered
                    onSelect={onSelect}
                    onClear={onClear}
                  />
                ))}
              </div>
              {filledGallery === page.gallery.length && (
                <p className="text-[10px] text-muted-foreground mt-2 leading-snug">
                  Gallery full — pick a position, then a photo in the library to swap it.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PageSpots;
