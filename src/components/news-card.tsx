import Link from "next/link";
import { Clock3, ArrowUpRight, MapPin } from "lucide-react";
import type { DemoStory } from "@/lib/demo-news";
import { formatHindiDate } from "@/lib/demo-news";
import { SafeImage } from "@/components/safe-image";

export function NewsCard({ story, compact = false, number }: { story: DemoStory; compact?: boolean; number?: number }) {
  return (
    <article className={`news-card ${compact ? "news-card-compact" : ""}`}>
      <Link href={`/news/${story.slug}`} className="news-card-image" aria-label={story.title}>
        <SafeImage src={story.image} alt={story.imageAlt} />
        {typeof number === "number" && <span className="card-number">{String(number).padStart(2, "0")}</span>}
        <span className="image-note">{story.imageNote}</span>
      </Link>
      <div className="news-card-copy">
        <div className="card-meta-top"><span>{story.category}</span><span>{formatHindiDate(story.publishedAt)}</span></div>
        <h3><Link href={`/news/${story.slug}`}>{story.title}</Link></h3>
        {!compact && <p>{story.summary}</p>}
        <div className="card-bottom"><span><Clock3 size={12} /> {story.readTime}</span><Link href={`/news/${story.slug}`} aria-label="खबर पढ़ें"><ArrowUpRight size={15} /></Link></div>
      </div>
    </article>
  );
}

export function SectionHeading({ eyebrow, title, href, linkLabel = "सभी खबरें देखें" }: { eyebrow?: string; title: string; href: string; linkLabel?: string }) {
  return (
    <div className="section-heading">
      <div className="section-title-wrap"><span className="section-mark" /><div><small>{eyebrow ?? "SHAH TIMES • NEWS DESK"}</small><h2>{title}</h2></div></div>
      <Link href={href}>{linkLabel}<ArrowUpRight size={16} /></Link>
    </div>
  );
}

export function LatestNewsList({ stories }: { stories: DemoStory[] }) {
  return (
    <aside className="latest-panel">
      <div className="panel-heading"><h2><span className="flame-mark">ϟ</span> ताज़ा खबरें</h2><Link href="/category/uttar-pradesh">सभी देखें <ArrowUpRight size={14} /></Link></div>
      <div className="latest-list">
        {stories.slice(0, 4).map((story) => (
          <article className="latest-item" key={story.slug}>
            <Link href={`/news/${story.slug}`} className="latest-thumb"><SafeImage src={story.image} alt={story.imageAlt} /></Link>
            <div><small>{story.category}</small><h3><Link href={`/news/${story.slug}`}>{story.title}</Link></h3><span><MapPin size={11} /> {story.location} · {story.readTime}</span></div>
          </article>
        ))}
      </div>
    </aside>
  );
}

export function MiniNewsRow({ story }: { story: DemoStory }) {
  return (
    <article className="mini-news-row">
      <Link href={`/news/${story.slug}`} className="mini-news-image"><SafeImage src={story.image} alt={story.imageAlt} /></Link>
      <h3><Link href={`/news/${story.slug}`}>{story.title}</Link></h3>
    </article>
  );
}
