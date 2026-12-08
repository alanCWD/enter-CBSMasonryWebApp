import { useMemo, useState } from "react";
import Navbar from "@/components/Navbar";
import CTABanner from "@/components/CTABanner";
import BBBSection from "@/components/BBBSection";
import Footer from "@/components/Footer";
import QuoteModal from "@/components/QuoteModal";
import ServiceHero from "@/components/service/ServiceHero";
import ServiceIntro from "@/components/service/ServiceIntro";
import ServiceSections from "@/components/service/ServiceSections";
import BeforeAfter from "@/components/service/BeforeAfter";
import ProjectGallery, { type GalleryPhoto } from "@/components/service/ProjectGallery";
import NotFound from "./NotFound";
import { useMediaSlots } from "@/hooks/useMediaSlots";
import { servicePageBySlug, slotKeysForPage } from "@/lib/servicePages";

interface ServicePageProps {
  slug: string;
}

/** Stable empty list, so the gallery is not re-rendered on every render. */
const NO_PHOTOS: GalleryPhoto[] = [];

/**
 * Shared layout for every service page, driven by the definitions in lib/servicePages.
 * Every photo comes from a spot in the media library: hero, feature, Before / After and
 * the fixed gallery positions.
 */
const ServicePage = ({ slug }: ServicePageProps) => {
  const [quoteOpen, setQuoteOpen] = useState(false);
  const { slots, loading } = useMediaSlots();
  const page = servicePageBySlug(slug);
  const keys = useMemo(() => (page ? slotKeysForPage(page) : null), [page]);

  const galleryPhotos = useMemo<GalleryPhoto[]>(() => {
    if (!page || !keys) return NO_PHOTOS;
    return keys.gallery
      .map((key) => slots[key])
      .filter((src): src is string => Boolean(src))
      .map((src) => ({ src, alt: `${page.title} project by CBS Masonry Ltd.` }));
  }, [keys, page, slots]);

  if (!page || !keys) return <NotFound />;

  const heroSrc = slots[keys.hero] ?? galleryPhotos[0]?.src;
  const featureSrc = slots[keys.feature] ?? galleryPhotos[1]?.src ?? galleryPhotos[0]?.src;
  const asideSrc = page.media?.aside ? slots[page.media.aside.slotKey] : undefined;
  const media = page.media
    ? {
        videoId: page.media.videoId,
        videoCaption: page.media.videoCaption,
        aside:
          page.media.aside && asideSrc
            ? { src: asideSrc, caption: page.media.aside.caption }
            : undefined,
      }
    : undefined;

  return (
    <div className="min-h-screen bg-background">
      <Navbar onGetQuote={() => setQuoteOpen(true)} isInnerPage />

      <main>
        <ServiceHero
          title={page.title}
          subtitle={page.subtitle}
          imageSrc={heroSrc}
          icon={page.icon}
        />
        <ServiceIntro
          heading={page.introHeading}
          lead={page.lead}
          highlights={page.highlights}
          media={media}
          supportingImage={featureSrc}
          supportingAlt={`${page.title} project by CBS Masonry`}
        />
        <ServiceSections sections={page.sections} />
        <BeforeAfter before={slots[keys.before]} after={slots[keys.after]} />
        <ProjectGallery photos={galleryPhotos} loading={loading} />
        <CTABanner onGetQuote={() => setQuoteOpen(true)} />
      </main>

      <BBBSection />
      <Footer />
      <QuoteModal open={quoteOpen} onClose={() => setQuoteOpen(false)} />
    </div>
  );
};

export default ServicePage;
