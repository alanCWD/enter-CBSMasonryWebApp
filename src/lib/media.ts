/**
 * Shared photo conventions: which spots exist on each page, and how a photo's page
 * placements are derived from its upload category + home-page feature flag.
 */

import { Home, type LucideIcon } from "lucide-react";
import {
  SERVICE_PAGES,
  slotKeysForPage,
  type ServicePageDef,
} from "./servicePages";

export interface MediaFileRecord {
  cdnUrl: string;
  fileName: string;
  folder: string;
  featuredHome: boolean;
}

/** How many tiles the rotating home page gallery shows at once. */
export const HOME_GALLERY_TILE_COUNT = 12;

/** How often the home page gallery swaps a tile. */
export const HOME_GALLERY_ROTATE_MS = 6000;

/** How many project photos a service page gallery reveals per batch. */
export const SERVICE_GALLERY_BATCH = 12;

export const HOME_PAGE_LABEL = "Home page";

const VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "m4v", "ogv", "ogg", "avi", "mkv"];

/** Whether a stored file is a video rather than a photo, judged by its extension. */
export const isVideoFileName = (fileName: string): boolean => {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_EXTENSIONS.includes(extension);
};


/** Slug of the home page entry in MANAGED_PAGES (it has no fixed photo spots). */
export const HOME_MANAGED_SLUG = "home";

export interface PageSpot {
  key: string;
  label: string;
  hint: string;
  /** Value written to the slot's page field. */
  page: string;
  /** 1-based position in the page gallery; absent for one-off spots. */
  galleryIndex?: number;
}

export interface ManagedPage {
  slug: string;
  label: string;
  icon: LucideIcon;
  /** The home page gallery is the pool of featured photos rather than fixed spots. */
  isHome: boolean;
  /** Upload category whose photos fill this page's gallery. */
  folder: string;
  /** One-off spots: hero, feature, Before / After, optional diagram. */
  spots: PageSpot[];
  /** Fixed gallery spots, in display order. */
  gallery: PageSpot[];
}

const spotsForPage = (page: ServicePageDef) => {
  const keys = slotKeysForPage(page);

  const spots: PageSpot[] = [
    {
      key: keys.hero,
      label: "Hero image",
      hint: "Banner across the top of the page",
      page: page.slug,
    },
    {
      key: keys.feature,
      label: "Feature image",
      hint: "Photo beside the opening text",
      page: page.slug,
    },
    {
      key: keys.before,
      label: "Before photo",
      hint: "Left half of the Before & After block",
      page: page.slug,
    },
    {
      key: keys.after,
      label: "After photo",
      hint: "Right half of the Before & After block",
      page: page.slug,
    },
  ];

  if (page.media?.aside) {
    spots.push({
      key: page.media.aside.slotKey,
      label: "System diagram",
      hint: page.media.aside.caption,
      page: page.slug,
    });
  }

  const gallery: PageSpot[] = keys.gallery.map((key, index) => ({
    key,
    label: `Gallery ${index + 1}`,
    hint: `Project photo in position ${index + 1}`,
    page: page.slug,
    galleryIndex: index + 1,
  }));

  return { spots, gallery };
};

/**
 * Everything the admin manages, in page order: the home page (featured photo pool) and
 * then each service page with its own hero, feature, Before / After and gallery spots.
 */
export const MANAGED_PAGES: ManagedPage[] = [
  {
    slug: HOME_MANAGED_SLUG,
    label: HOME_PAGE_LABEL,
    icon: Home,
    isHome: true,
    folder: "",
    spots: [],
    gallery: [],
  },
  ...SERVICE_PAGES.map((page) => {
    const { spots, gallery } = spotsForPage(page);
    return {
      slug: page.slug,
      label: page.title,
      icon: page.icon,
      isHome: false,
      folder: page.folder,
      spots,
      gallery,
    };
  }),
];

export const managedPageBySlug = (slug: string): ManagedPage | undefined =>
  MANAGED_PAGES.find((page) => page.slug === slug);

export const allSpotsForPage = (page: ManagedPage): PageSpot[] => [...page.spots, ...page.gallery];
