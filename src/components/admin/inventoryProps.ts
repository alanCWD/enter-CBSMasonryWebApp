import type { Category } from "@/hooks/useCategories";
import type { MediaFileRecord } from "@/lib/media";

/** Shared contract for the two ways the photo inventory can be displayed. */
export interface MediaInventoryProps {
  files: MediaFileRecord[];
  categories: Category[];
  /** Page labels each photo is currently placed on, keyed by CDN URL. */
  pagesByPhoto: Map<string, string[]>;
  /** True while a page spot is waiting for a photo to be picked. */
  slotSelected: boolean;
  selected: Set<string>;
  saving: Set<string>;
  onCardClick: (file: MediaFileRecord) => void;
  onToggleSelected: (cdnUrl: string) => void;
  onToggleFeatured: (file: MediaFileRecord) => void;
  onMove: (file: MediaFileRecord) => void;
}
