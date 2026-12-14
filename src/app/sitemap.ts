import type { MetadataRoute } from "next";
import { DEMO_MODE, DEMO_NEWS, NEWS_CATEGORIES } from "@/lib/demo-news";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  const home: MetadataRoute.Sitemap = [{
    url: siteUrl,
    lastModified: new Date(),
    changeFrequency: "hourly",
    priority: 1
  }];

  if (DEMO_MODE) return home;

  const categories: MetadataRoute.Sitemap = NEWS_CATEGORIES.map((category) => ({
    url: `${siteUrl}/category/${category.slug}`,
    lastModified: new Date(),
    changeFrequency: "hourly",
    priority: 0.7
  }));

  const articles: MetadataRoute.Sitemap = DEMO_NEWS.map((story) => ({
    url: `${siteUrl}/news/${story.slug}`,
    lastModified: new Date(story.publishedAt),
    changeFrequency: "weekly",
    priority: 0.8
  }));

  return [...home, ...categories, ...articles];
}
