"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Scissors, ArrowUpRight } from "lucide-react";
import { getPublicEpaperBundle, type PublicClipping } from "@/lib/epaper-public";
import { SafeImage } from "@/components/safe-image";
import { SectionHeading } from "@/components/news-card";

export function ClippingsStrip() {
  const [items, setItems] = useState<PublicClipping[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    getPublicEpaperBundle().then((bundle) => {
      if (alive) setItems(bundle.clippings);
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  return (
    <section className="clippings-section">
      <SectionHeading eyebrow="FROM THE PRINT EDITION" title="अखबार की खास कटिंग" href="/#epaper" linkLabel="ई-पेपर देखें" />
      {items.length > 0 ? (
        <div className="clippings-grid">
          {items.slice(0, 6).map((item) => (
            <a className="clipping-card" key={item.id} href={item.imageUrl} target="_blank" rel="noreferrer">
              <SafeImage src={item.imageUrl} alt={item.title} />
              <span>{item.title}</span>
            </a>
          ))}
        </div>
      ) : (
        <div className="clippings-empty">
          <Scissors size={23} />
          <div><b>{loading ? "अखबार की कटिंग लोड हो रही हैं..." : "कटिंग जल्द यहां दिखाई देंगी"}</b><span>ई-पेपर में सहेजी गई प्रकाशित कटिंग यहां अपने आप दिखाई देंगी।</span></div>
          <Link href="/#epaper">ई-पेपर देखें <ArrowUpRight size={14} /></Link>
        </div>
      )}
    </section>
  );
}
