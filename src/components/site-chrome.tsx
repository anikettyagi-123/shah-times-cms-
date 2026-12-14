"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CalendarDays, MapPin, CloudSun, Home, ChevronDown, Newspaper,
  PlayCircle, Search, Menu, X, ArrowUpRight, Globe
} from "lucide-react";
import { DEMO_NEWS, NEWS_CATEGORIES } from "@/lib/demo-news";

const mainNav = NEWS_CATEGORIES.map((item) => ({
  href: `/category/${item.slug}`,
  label: item.name,
  english: item.english
}));

function SocialMark({ kind }: { kind: "youtube" | "facebook" | "instagram" | "x" | "whatsapp" }) {
  if (kind === "youtube") return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor"/><path d="M10 9v6l5-3z" fill="#8b1118"/></svg>;
  if (kind === "facebook") return <span aria-hidden="true" className="social-letter">f</span>;
  if (kind === "instagram") return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2.3"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2.1"/><circle cx="17.5" cy="6.8" r="1.2" fill="currentColor"/></svg>;
  if (kind === "x") return <span aria-hidden="true" className="social-letter social-x-letter">𝕏</span>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.7a8.3 8.3 0 0 1-12.3 7.2L3 20l1.2-5a8.3 8.3 0 1 1 16.3-3.3Z" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M9 8.3c.2-.5.5-.5.8-.5h.5c.2 0 .4.1.5.4l.7 1.6c.1.3.1.5-.1.7l-.5.6c-.2.2-.2.4-.1.6.5.9 1.2 1.6 2.1 2.1.2.1.4.1.6-.1l.7-.7c.2-.2.4-.2.7-.1l1.5.7c.3.1.4.3.4.6v.5c0 .3-.1.6-.5.8-.5.3-1.3.4-2.2.1-1-.3-2.3-1.1-3.5-2.3-1.1-1.1-1.9-2.5-2.2-3.4-.3-.8-.2-1.7.1-2.1Z" fill="currentColor"/></svg>;
}

function SocialLinks() {
  const links = [
    { kind: "youtube" as const, href: "https://www.youtube.com/watch?v=OkWk7zurzNc", label: "YouTube" },
    { kind: "facebook" as const, href: "#", label: "Facebook" },
    { kind: "instagram" as const, href: "#", label: "Instagram" },
    { kind: "x" as const, href: "#", label: "X" },
    { kind: "whatsapp" as const, href: "https://wa.me/", label: "WhatsApp" }
  ];
  return <div className="social-links">{links.map((item) => (
    <a key={item.kind} className={`social social-${item.kind}`} href={item.href} target={item.href === "#" ? undefined : "_blank"} rel="noreferrer" aria-label={item.label} title={item.label}>
      <SocialMark kind={item.kind} />
    </a>
  ))}</div>;
}

export function SiteHeader() {
  const [english, setEnglish] = useState(false);
  const [fontSize, setFontSize] = useState(1);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const dateText = useMemo(() => new Intl.DateTimeFormat("hi-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata"
  }).format(new Date()), []);
  const results = useMemo(() => {
    const term = searchTerm.trim().toLocaleLowerCase("hi-IN");
    if (!term) return [];
    return DEMO_NEWS.filter((story) =>
      `${story.title} ${story.summary} ${story.tags.join(" ")}`.toLocaleLowerCase("hi-IN").includes(term)
    ).slice(0, 5);
  }, [searchTerm]);

  function changeFont(delta: number) {
    const next = Math.min(1.16, Math.max(.9, Number((fontSize + delta).toFixed(2))));
    setFontSize(next);
    document.documentElement.style.setProperty("--reader-scale", String(next));
  }

  return (
    <>
      <div className="utility-bar">
        <div className="site-container utility-inner">
          <div className="utility-meta">
            <span><CalendarDays size={15} /> {dateText}</span>
            <i />
            <span className="utility-location"><MapPin size={16} /> मुजफ्फरनगर, उत्तर प्रदेश</span>
            <i />
            <span className="weather-meta"><CloudSun size={17} /> 24°C</span>
          </div>
          <div className="utility-actions">
            <span className="follow-label">हमें फॉलो करें:</span>
            <SocialLinks />
            <i />
            <button className="language-button" onClick={() => setEnglish((v) => !v)}><Globe size={14} /> {english ? "हिन्दी" : "English"}</button>
            <span className="font-controls" aria-label="Font size controls">
              <button onClick={() => changeFont(-.04)} aria-label="Decrease text size">A-</button>
              <button onClick={() => changeFont(0)} aria-label="Reset text size">A</button>
              <button onClick={() => changeFont(.04)} aria-label="Increase text size">A+</button>
            </span>
          </div>
        </div>
      </div>

      <header className="masthead">
        <img className="masthead-art" src="/images/header-decoration.webp" alt="" aria-hidden="true" />
        <div className="site-container masthead-inner">
          <button className="mobile-menu-button" onClick={() => setMobileOpen((v) => !v)} aria-label={mobileOpen ? "मेन्यू बंद करें" : "मेन्यू खोलें"}>
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          <Link href="/" className="brand-logo" aria-label="शाह टाइम्स होम">
            <img src="/images/shah-times-logo.webp" alt="शाह टाइम्स — सच छुपाता नहीं, छापता है" />
          </Link>
        </div>
      </header>

      <nav className={`main-navigation ${mobileOpen ? "is-open" : ""}`} aria-label="मुख्य नेविगेशन">
        <div className="site-container nav-inner">
          <Link href="/" className="home-nav" aria-label="होम" onClick={() => setMobileOpen(false)}><Home size={22} fill="currentColor" strokeWidth={2.3} /></Link>
          {mainNav.map((item) => (
            <Link href={item.href} key={item.href} onClick={() => setMobileOpen(false)}>
              {english ? item.english : item.label}
              {item.href === "/category/uttar-pradesh" && <ChevronDown size={12} />}
            </Link>
          ))}
          <Link href="/#epaper" className="nav-special" onClick={() => setMobileOpen(false)}><Newspaper size={16} /> {english ? "E-paper" : "ई-पेपर"}</Link>
          <Link href="/#videos" className="nav-special" onClick={() => setMobileOpen(false)}><PlayCircle size={16} /> {english ? "Videos" : "वीडियो"}</Link>
          <button className="nav-search" aria-label="खबर खोजें" onClick={() => setSearchOpen((v) => !v)}><Search size={20} /></button>
        </div>
      </nav>

      {searchOpen && (
        <div className="search-panel">
          <div className="site-container search-panel-inner">
            <div className="search-input-wrap"><Search size={18} /><input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="खबर खोजें — शीर्षक, विषय या टैग..." autoFocus /><button onClick={() => { setSearchOpen(false); setSearchTerm(""); }} aria-label="खोज बंद करें"><X size={18} /></button></div>
            {searchTerm.trim() && <div className="search-results">
              {results.length ? results.map((story) => <Link href={`/news/${story.slug}`} key={story.slug} onClick={() => setSearchOpen(false)}>{story.title}<ArrowUpRight size={14} /></Link>) : <p>इस शब्द से कोई खबर नहीं मिली।</p>}
            </div>}
          </div>
        </div>
      )}
    </>
  );
}

export function LiveTicker() {
  const headlines = [...DEMO_NEWS].sort((a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt)).map((story) => story.title);
  const repeated = [...headlines, ...headlines];
  return (
    <div className="ticker-wrap">
      <div className="site-container ticker-inner">
        <div className="live-pill"><span /> LIVE NEWS</div>
        <div className="ticker-label">ताज़ा अपडेट <b>›</b></div>
        <div className="ticker-window"><div className="ticker-track">
          {repeated.map((headline, index) => <span key={`${index}-${headline}`}>{headline}<i>●</i></span>)}
        </div></div>
      </div>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container footer-grid">
        <div className="footer-brand"><img src="/images/shah-times-logo.webp" alt="शाह टाइम्स" /><p>सच छुपाता नहीं, छापता है।<br />क्योंकि छिपता नहीं सच।</p></div>
        <div><h3>शाह टाइम्स</h3><Link href="/">होम पेज</Link><Link href="/#epaper">ई-पेपर</Link><Link href="/#videos">वीडियो रिपोर्ट</Link></div>
        <div><h3>मुख्य श्रेणियां</h3>{NEWS_CATEGORIES.slice(0, 7).map((item) => <Link key={item.slug} href={`/category/${item.slug}`}>{item.name}</Link>)}</div>
        <div><h3>हमसे जुड़ें</h3><p>आपकी खबर, आपका सुझाव — हमें लिखें।</p><SocialLinks /><b className="footer-motto">निष्पक्ष खबर • विश्वसनीय आवाज़</b></div>
      </div>
      <div className="copyright"><div className="site-container"><span>© {new Date().getFullYear()} शाह टाइम्स. सर्वाधिकार सुरक्षित।</span><span>सच छुपाता नहीं, छापता है।</span></div></div>
    </footer>
  );
}
