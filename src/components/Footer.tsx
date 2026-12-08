import { Phone, MapPin, Clock, Facebook, Youtube, Linkedin, Instagram } from "lucide-react";
import { Link } from "react-router-dom";
import { SERVICE_PAGES } from "@/lib/servicePages";

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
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

const REVIEW_LINKS = {
  google: "https://www.google.com/search?q=cbs+masonry+victoria+bc",
  facebook: "https://www.facebook.com/CbsMasonry/reviews/",
  bbb: "https://www.bbb.org/ca/bc/langford/profile/mason-contractors/cbs-masonry-ltd-0047-26662",
};

const services = SERVICE_PAGES.map((page) => ({ label: page.navLabel, href: page.path }));

const hours = [
  { day: "Mon – Fri", time: "8:00 AM – 4:00 PM", open: true },
  { day: "Saturday", time: "Closed", open: false },
  { day: "Sunday", time: "Closed", open: false },
];

const social = [
  { icon: Facebook, href: "#", label: "Facebook" },
  { icon: Youtube, href: "#", label: "YouTube" },
  { icon: Linkedin, href: "#", label: "LinkedIn" },
  { icon: Instagram, href: "#", label: "Instagram" },
];

const Footer = () => (
  <footer className="bg-[hsl(222,40%,10%)] border-t border-white/10">
    <div className="mx-auto px-6 md:px-10 max-w-[1280px] py-14">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">

        {/* Brand */}
        <div>
          <div className="flex items-center gap-3 mb-4">
            <img
              src="https://grazia-prod.oss-ap-southeast-1.aliyuncs.com/resources/uid_100027458/9cc16a08-504a-4d.png"
              alt="CBS Masonry Ltd."
              crossOrigin="anonymous"
              className="h-10 w-auto object-contain"
            />
          </div>
          <p className="text-[13px] text-white/50 leading-relaxed mb-5 max-w-[240px]">
            Premier bricklaying and stone masonry serving Victoria, BC — 175+ combined years of experience.
          </p>
          <div className="flex gap-2">
            {social.map(({ icon: Icon, href, label }) => (
              <a
                key={label}
                href={href}
                aria-label={label}
                className="w-8 h-8 flex items-center justify-center rounded border border-white/10 text-white/40 hover:text-white hover:border-white/30 transition-all"
              >
                <Icon className="w-3.5 h-3.5" />
              </a>
            ))}
          </div>
        </div>

        {/* Services */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/40 mb-4">
            Services
          </h3>
          <ul className="space-y-2">
            {services.map((svc) => (
              <li key={svc.label}>
                <Link
                  to={svc.href}
                  className="text-[13px] text-white/50 hover:text-white transition-colors"
                >
                  {svc.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Contact */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/40 mb-4">
            Office
          </h3>
          <div className="space-y-3">
            <div className="flex gap-2">
              <MapPin className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
              <div className="text-[13px] text-white/50">
                1008 Braeburn Ave<br />Victoria, BC V9C 0H8
              </div>
            </div>
            <div className="flex gap-2">
              <Phone className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
              <a href="tel:2502949942" className="text-[13px] text-white/50 hover:text-white transition-colors">
                250-294-9942
              </a>
            </div>
            <div className="flex gap-2">
              <Clock className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                {hours.map(({ day, time, open }) => (
                  <div key={day} className="flex gap-4 text-[12px]">
                    <span className="text-white/40">{day}</span>
                    <span className={open ? "text-primary" : "text-white/30"}>{time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Reviews */}
        <div>
          <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/40 mb-4">
            Reviews
          </h3>
          <div className="space-y-2">
            <a
              href={REVIEW_LINKS.google}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded border border-white/10 text-[12px] text-white/50 hover:text-white hover:border-white/20 transition-all"
            >
              <GoogleIcon />
              Google Reviews
              <span className="ml-auto text-yellow-400 text-xs">★★★★★</span>
            </a>
            <a
              href={REVIEW_LINKS.facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded border border-white/10 text-[12px] text-white/50 hover:text-white hover:border-white/20 transition-all"
            >
              <Facebook className="w-4 h-4 text-[#1877F2]" />
              Facebook Reviews
              <span className="ml-auto text-yellow-400 text-xs">★★★★★</span>
            </a>
            <a
              href={REVIEW_LINKS.bbb}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded border border-white/10 text-[12px] text-white/50 hover:text-white hover:border-white/20 transition-all"
            >
              <BbbIcon />
              BBB Reviews
              <span className="ml-auto text-primary text-[11px] font-semibold">A+</span>
            </a>
          </div>
        </div>
      </div>
    </div>

    <div className="border-t border-white/8 py-4">
      <div className="mx-auto px-6 md:px-10 max-w-[1280px] flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-white/25">
        <span>© CBS Masonry Ltd. 2025 — All Rights Reserved.</span>
        <div className="flex gap-4">
          <a href="#" className="hover:text-white/40 transition-colors">Privacy</a>
          <a href="#" className="hover:text-white/40 transition-colors">Terms</a>
        </div>
      </div>
    </div>
  </footer>
);

export default Footer;
