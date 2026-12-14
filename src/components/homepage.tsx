"use client";

import { useEffect, useMemo, useState, type ComponentType } from "react";
import Link from "next/link";
import {
  Clock3, Flame, Map, Landmark, ShieldAlert, GraduationCap, HeartPulse,
  Wheat, BriefcaseBusiness, Trophy, Clapperboard, Cpu, FileText, MapPin,
  Play, ArrowUpRight, ChevronRight
} from "lucide-react";
import { DEMO_NEWS, DEMO_CATEGORY_STORIES, NEWS_CATEGORIES } from "@/lib/demo-news";
import { SiteHeader, LiveTicker, SiteFooter } from "@/components/site-chrome";
import { EpaperPanel } from "@/components/epaper-panel";
import { ClippingsStrip } from "@/components/clippings-strip";
import { LatestNewsList, MiniNewsRow, NewsCard, SectionHeading } from "@/components/news-card";
import { SafeImage } from "@/components/safe-image";

const VIDEO_URL = "https://www.youtube.com/watch?v=OkWk7zurzNc";
const SHORTS_URL = "https://www.youtube.com/shorts/aMHtzMULruE";

const categoryIcons: Record<string, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  map: Map, politics: Landmark, crime: ShieldAlert, education: GraduationCap,
  health: HeartPulse, agriculture: Wheat, business: BriefcaseBusiness,
  sports: Trophy, culture: Landmark, entertainment: Clapperboard,
  technology: Cpu, editorial: FileText
};

function HeroCarousel() {
  const slides = [...DEMO_NEWS].sort((a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt)).slice(0, 4);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % slides.length);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const story = slides[active];

  return (
    <section className="hero-carousel" aria-label="मुख्य खबरें">
      <Link href={`/news/${story.slug}`} className="hero-image-link" key={story.slug}>
        <SafeImage src={story.image} alt={story.imageAlt} className="hero-image" priority />
        <span className="hero-category">{story.category}</span>
        <span className="hero-photo-note">{story.imageNote}</span>
        <div className="hero-shade" />
        <div className="hero-copy">
          <small><Flame size={14} fill="currentColor" /> आज की बड़ी खबर</small>
          <h1>{story.title}</h1>
          <p>{story.summary}</p>
          <div className="hero-meta"><span><Clock3 size={12} /> {story.readTime}</span><i /><span><MapPin size={12} /> {story.location}</span></div>
        </div>
      </Link>
      <div className="hero-indicators" aria-label="मुख्य खबर स्लाइड">
        {slides.map((slide, index) => (
          <button key={slide.slug} onClick={() => setActive(index)} className={active === index ? "active" : ""} aria-label={`मुख्य खबर ${index + 1}`}>
            <span />
          </button>
        ))}
      </div>
    </section>
  );
}

function CategoryTiles() {
  const tileOrder = ["uttar-pradesh", "desh", "rajniti", "shiksha", "krishi", "swasthya", "khel", "dharma-sanskriti"];
  const visible = tileOrder.map((slug) => NEWS_CATEGORIES.find((item) => item.slug === slug)).filter((item): item is (typeof NEWS_CATEGORIES)[number] => Boolean(item));
  return (
    <div className="category-tiles" aria-label="समाचार श्रेणियां">
      {visible.map((category) => {
        const Icon = categoryIcons[category.icon] ?? FileText;
        return (
          <Link href={`/category/${category.slug}`} key={category.slug} className={`category-tile category-${category.slug}`}>
            {category.slug === "desh" ? <span className="india-flag">🇮🇳</span> : <Icon size={26} strokeWidth={2.1} />}
            <b>{category.name}</b>
            <small>की खबरें</small>
          </Link>
        );
      })}
    </div>
  );
}

function CategoryPanel({ category }: { category: (typeof NEWS_CATEGORIES)[number] }) {
  const categoryIndex = NEWS_CATEGORIES.findIndex((item) => item.slug === category.slug);
  const baseStories = DEMO_CATEGORY_STORIES.slice(0, 6);
  const stories = [...baseStories.slice(categoryIndex % 6), ...baseStories.slice(0, categoryIndex % 6)];
  const lead = stories[0];
  const Icon = categoryIcons[category.icon] ?? FileText;
  return (
    <section className="category-panel">
      <div className="category-panel-heading">
        <h2><span className={`category-panel-icon icon-${category.icon}`}>{category.icon === "india" ? "🇮🇳" : <Icon size={18} strokeWidth={2.4} />}</span>{category.name}</h2>
        <Link href={`/category/${category.slug}`}>सभी देखें <ChevronRight size={15} /></Link>
      </div>
      <div className="category-panel-content">
        <article className="category-feature">
          <Link href={`/news/${lead.slug}`} className="category-feature-image"><SafeImage src={lead.image} alt={lead.imageAlt} /></Link>
          <small>{lead.category} <span>•</span> {lead.readTime}</small>
          <h3><Link href={`/news/${lead.slug}`}>{lead.title}</Link></h3>
        </article>
        <div className="category-mini-list">
          {stories.slice(1, 6).map((story) => <MiniNewsRow key={story.slug} story={story} />)}
        </div>
      </div>
    </section>
  );
}

function VideoCard({ title, short = false }: { title: string; short?: boolean }) {
  const href = short ? SHORTS_URL : VIDEO_URL;
  return (
    <a className="media-video-card" href={href} target="_blank" rel="noreferrer">
      <SafeImage src={short ? "/images/news-city.webp" : "/images/video-thumb.webp"} alt="शाह टाइम्स की वीडियो रिपोर्ट" />
      <span><Play size={24} fill="currentColor" /></span>
      <b>{title}</b>
      {short && <em>SHORTS</em>}
    </a>
  );
}

function VideoRail() {
  return (
    <section className="rail-card video-rail" id="videos">
      <div className="rail-heading"><Play size={18} fill="currentColor" /><h2>शाह टाइम्स TV</h2></div>
      <a className="video-cover" href={VIDEO_URL} target="_blank" rel="noreferrer">
        <SafeImage src="/images/video-thumb.webp" alt="शाह टाइम्स वीडियो रिपोर्ट" />
        <span className="play-button"><Play size={23} fill="currentColor" /></span>
        <b>शाह टाइम्स की विशेष वीडियो रिपोर्ट</b>
      </a>
      <div className="shorts-link"><a href={SHORTS_URL} target="_blank" rel="noreferrer"><span>SHORTS</span> ताजा वीडियो अपडेट <ArrowUpRight size={13} /></a></div>
    </section>
  );
}

function LocalNewsPanel() {
  return (
    <section className="local-panel">
      <div className="local-panel-heading">
        <div><small>GROUND REPORT • WESTERN UTTAR PRADESH</small><h2>आपका शहर, आपकी खबर</h2></div>
        <MapPin size={31} />
      </div>
      <div className="district-grid">
        {["मुजफ्फरनगर", "शामली", "सहारनपुर", "मेरठ", "बागपत", "गाजियाबाद", "नोएडा", "लखनऊ"].map((district, index) => (
          <Link href="/category/uttar-pradesh" key={district}><small>{String(index + 1).padStart(2, "0")}</small>{district}<ArrowUpRight size={13} /></Link>
        ))}
      </div>
    </section>
  );
}

export default function Homepage() {
  const latest = useMemo(() => [...DEMO_NEWS].sort((a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt)), []);
  return (
    <main className="shah-site">
      <SiteHeader />
      <LiveTicker />

      <div className="site-container page-content">
        <div className="lead-layout">
          <HeroCarousel />
          <LatestNewsList stories={latest.slice(0, 5)} />
          <aside className="right-rail">
            <EpaperPanel />
            <VideoRail />
          </aside>
        </div>

        <CategoryTiles />

        <section className="news-section main-headlines">
          <SectionHeading eyebrow="SHAH TIMES • TOP STORIES" title="मुख्य खबरें" href="/category/uttar-pradesh" linkLabel="सभी मुख्य खबरें देखें" />
          <div className="news-grid main-news-grid">
            {latest.slice(0, 4).map((story, index) => <NewsCard key={story.slug} story={story} number={index + 1} />)}
          </div>
        </section>

        <LocalNewsPanel />

        <section className="category-mosaic" aria-label="श्रेणीवार खबरें">
          {NEWS_CATEGORIES.map((category) => <CategoryPanel key={category.slug} category={category} />)}
        </section>

        <ClippingsStrip />

        <section className="media-section">
          <div className="media-video-panel">
            <SectionHeading eyebrow="WATCH • UNDERSTAND • KNOW" title="वीडियो और शॉर्ट्स" href={VIDEO_URL} linkLabel="वीडियो देखें" />
            <div className="media-video-grid">
              <VideoCard title="शाह टाइम्स की विशेष वीडियो रिपोर्ट" />
              <VideoCard title="शाह टाइम्स की वीडियो रिपोर्ट" />
              <VideoCard title="शॉर्ट्स पर ताजा अपडेट" short />
            </div>
          </div>
          <aside className="editorial-card">
            <small>BEYOND THE HEADLINES</small>
            <h2>खबर से आगे,<br /><em>सच की गहराई तक।</em></h2>
            <p>जमीनी रिपोर्ट, जनहित के मुद्दे और आपके शहर की आवाज़।</p>
            <Link href="/category/sampadkiya">संपादकीय पढ़ें <ArrowUpRight size={15} /></Link>
            <span className="editorial-watermark">शाह टाइम्स</span>
          </aside>
        </section>

        <div className="trending-strip"><b>✦ लोकप्रिय विषय</b>{["#उत्तरप्रदेश", "#मुजफ्फरनगर", "#शिक्षा", "#किसान", "#देश", "#जनहित"].map((tag) => <Link href="/category/uttar-pradesh" key={tag}>{tag}</Link>)}</div>
      </div>
      <SiteFooter />
    </main>
  );
}
