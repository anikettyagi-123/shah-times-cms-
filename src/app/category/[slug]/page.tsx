import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen, CalendarDays } from "lucide-react";
import { DEMO_MODE, NEWS_CATEGORIES, getStoriesForCategory } from "@/lib/demo-news";
import { SiteFooter, SiteHeader, LiveTicker } from "@/components/site-chrome";
import { NewsCard, SectionHeading } from "@/components/news-card";

export const dynamicParams = false;

export function generateStaticParams() {
  return NEWS_CATEGORIES.map((category) => ({ slug: category.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const category = NEWS_CATEGORIES.find((item) => item.slug === slug);
  if (!category) return { title: "श्रेणी नहीं मिली | शाह टाइम्स" };
  return {
    title: `${category.name} की ताज़ा खबरें`,
    description: `शाह टाइम्स पर पढ़ें ${category.name} से जुड़ी हिंदी खबरें, महत्वपूर्ण अपडेट और विशेष रिपोर्ट।`,
    keywords: [category.name, `${category.name} समाचार`, "हिंदी न्यूज़", "शाह टाइम्स"],
    alternates: { canonical: `/category/${slug}` },
    robots: { index: !DEMO_MODE, follow: true }
  };
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = NEWS_CATEGORIES.find((item) => item.slug === slug);
  if (!category) notFound();
  const stories = getStoriesForCategory(slug);

  return (
    <main className="shah-site">
      <SiteHeader />
      <LiveTicker />
      <div className="site-container category-page">
        <div className="article-breadcrumb"><Link href="/">होम</Link><span>›</span><span>{category.name}</span></div>
        <header className="category-page-heading">
          <small>SHAH TIMES • CATEGORY DESK</small>
          <h1>{category.name} की खबरें</h1>
          <p>{category.name} से जुड़ी खबरें, महत्वपूर्ण अपडेट और विशेष रिपोर्ट।</p>
          <span><CalendarDays size={14} /> नवीनतम अपडेट पहले</span>
        </header>
        <div className="demo-category-note"><BookOpen size={15} /> डेमो मोड: अभी सभी श्रेणियों में छह नमूना खबरें दिखाई जा रही हैं। वास्तविक खबरें CMS से जोड़ने पर यही लेआउट बना रहेगा।</div>
        <SectionHeading eyebrow={`SHAH TIMES • ${category.name}`} title="ताज़ा खबरें" href="/" linkLabel="होम पेज" />
        <div className="news-grid category-page-grid">
          {stories.map((story, index) => <NewsCard key={`${category.slug}-${story.slug}`} story={story} number={index + 1} />)}
        </div>
        <div className="category-bottom-link"><Link href="/"><ArrowRight size={16} /> होम पेज पर वापस जाएं</Link></div>
      </div>
      <SiteFooter />
    </main>
  );
}
