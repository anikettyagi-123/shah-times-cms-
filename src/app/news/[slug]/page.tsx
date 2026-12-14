import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, CalendarDays, Clock3, MapPin, Share2 } from "lucide-react";
import { DEMO_NEWS, DEMO_MODE, NEWS_CATEGORIES, getDemoStory, formatHindiDate } from "@/lib/demo-news";
import { SiteFooter, SiteHeader, LiveTicker } from "@/components/site-chrome";
import { NewsCard, SectionHeading } from "@/components/news-card";
import { SafeImage } from "@/components/safe-image";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
export const dynamicParams = false;

export function generateStaticParams() {
  return DEMO_NEWS.map((story) => ({ slug: story.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const story = getDemoStory(slug);
  if (!story) return { title: "खबर नहीं मिली | शाह टाइम्स" };
  return {
    title: story.title,
    description: story.summary,
    keywords: [...story.tags, story.category, "हिंदी समाचार", "शाह टाइम्स"],
    alternates: { canonical: `/news/${story.slug}` },
    robots: { index: !DEMO_MODE, follow: true },
    openGraph: {
      title: story.title,
      description: story.summary,
      type: "article",
      locale: "hi_IN",
      publishedTime: story.publishedAt,
      images: [{ url: story.image, alt: story.imageAlt }]
    },
    twitter: { card: "summary_large_image", title: story.title, description: story.summary, images: [story.image] }
  };
}

export default async function NewsArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const story = getDemoStory(slug);
  if (!story) notFound();

  const categorySlug = NEWS_CATEGORIES.find((item) => item.name === story.category)?.slug ?? "uttar-pradesh";
  const related = DEMO_NEWS.filter((item) => item.slug !== story.slug).sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: story.title,
    description: story.summary,
    image: [`${SITE_URL}${story.image}`],
    datePublished: story.publishedAt,
    dateModified: story.publishedAt,
    author: { "@type": "Organization", name: story.author },
    publisher: {
      "@type": "Organization",
      name: "शाह टाइम्स",
      logo: { "@type": "ImageObject", url: `${SITE_URL}/images/shah-times-logo.webp` }
    },
    mainEntityOfPage: `${SITE_URL}/news/${story.slug}`
  };

  return (
    <main className="shah-site">
      <SiteHeader />
      <LiveTicker />
      <div className="site-container article-page">
        <div className="article-breadcrumb"><Link href="/">होम</Link><span>›</span><Link href={`/category/${categorySlug}`}>{story.category}</Link><span>›</span><span>खबर</span></div>

        <article className="article-main">
          <div className="demo-warning"><b>डेमो सामग्री</b><span>यह नमूना लेख सार्वजनिक रिपोर्ट के आधार पर तैयार किया गया है। प्रकाशन से पहले संपादकीय सत्यापन आवश्यक है।</span></div>
          <div className="article-kicker">{story.category} <span>•</span> शाह टाइम्स डेस्क</div>
          <h1>{story.title}</h1>
          <p className="article-summary">{story.summary}</p>
          <div className="article-meta">
            <span><CalendarDays size={15} /> {formatHindiDate(story.publishedAt)}</span><i />
            <span><Clock3 size={15} /> {story.readTime}</span><i />
            <span><MapPin size={15} /> {story.location}</span>
          </div>
          <figure className="article-cover">
            <SafeImage src={story.image} alt={story.imageAlt} priority />
            <figcaption>{story.imageNote} • चित्र केवल संदर्भ के लिए</figcaption>
          </figure>
          <div className="article-content-wrap">
            <div className="article-byline"><span>रिपोर्ट: <b>{story.author}</b></span><span>श्रेणी: <b>{story.category}</b></span></div>
            <div className="article-body">{story.body.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
            <div className="article-source"><b>मूल स्रोत:</b> <a href={story.sourceUrl} target="_blank" rel="noreferrer">{story.sourceLabel} पर प्रकाशित रिपोर्ट <ArrowUpRight size={14} /></a><small>यह शाह टाइम्स का डेमो सारांश है; मूल रिपोर्ट का विकल्प नहीं है।</small></div>
            <div className="article-tags">{story.tags.map((tag) => <span key={tag}>#{tag.replaceAll(" ", "")}</span>)}</div>
            <div className="article-share-row">
              <span><Share2 size={15} /> खबर साझा करें</span>
              <a href={`https://wa.me/?text=${encodeURIComponent(story.title + " " + SITE_URL + "/news/" + story.slug)}`} target="_blank" rel="noreferrer">WhatsApp</a>
              <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SITE_URL + "/news/" + story.slug)}`} target="_blank" rel="noreferrer">Facebook</a>
            </div>
          </div>
        </article>

        <section className="related-section">
          <SectionHeading eyebrow="KEEP READING • SHAH TIMES" title="यह भी पढ़ें" href={`/category/${categorySlug}`} linkLabel="श्रेणी की खबरें देखें" />
          <div className="news-grid related-news-grid">{related.map((item, index) => <NewsCard key={item.slug} story={item} number={index + 1} />)}</div>
        </section>
        <div className="article-back"><Link href="/"><ArrowLeft size={16} /> होम पेज पर वापस जाएं</Link></div>
      </div>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
    </main>
  );
}
