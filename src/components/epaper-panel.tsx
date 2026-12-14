"use client";

import { useEffect, useState } from "react";
import { CalendarDays, FileText, ArrowUpRight, Newspaper, ChevronDown, ChevronUp } from "lucide-react";
import { getPublicEpaperBundle, type PublicEpaper, type PublicEpaperBundle } from "@/lib/epaper-public";
import { formatHindiDate } from "@/lib/demo-news";
import { SafeImage } from "@/components/safe-image";

export function EpaperPanel() {
  const [data, setData] = useState<PublicEpaperBundle>({ latest: null, archive: [], clippings: [] });
  const [loading, setLoading] = useState(true);
  const [showArchive, setShowArchive] = useState(false);

  useEffect(() => {
    let alive = true;
    getPublicEpaperBundle().then((value) => {
      if (alive) setData(value);
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  const paper: PublicEpaper | null = data.latest;

  return (
    <section className="rail-card epaper-card" id="epaper">
      <div className="rail-heading"><Newspaper size={20} /><h2>आज का ई-पेपर</h2></div>
      <div className="epaper-body">
        <div className="paper-preview">
          {paper?.coverUrl ? (
            <SafeImage src={paper.coverUrl} alt={`${paper.title} का पहला पृष्ठ`} />
          ) : (
            <div className="paper-placeholder">
              <b>शाह टाइम्स</b><span>दैनिक समाचार पत्र</span><i /><i /><i />
              <div><i /><i /><i /></div><i /><i /><small>सच छुपाता नहीं, छापता है</small>
            </div>
          )}
        </div>
        <div className="epaper-info">
          {loading ? <><small>लोड हो रहा है...</small><strong>आज का संस्करण</strong></> : paper ? <>
            <small><CalendarDays size={13} /> दिनांक: {formatHindiDate(paper.publishedAt)}</small>
            <strong>{paper.title}</strong>
            {paper.pdfUrl ? <a className="paper-read-button" href={paper.pdfUrl} target="_blank" rel="noreferrer"><FileText size={15} /> ई-पेपर पढ़ें (PDF) <ArrowUpRight size={13} /></a> : <small>PDF लिंक उपलब्ध नहीं है</small>}
          </> : <>
            <small><CalendarDays size={13} /> आज का अंक</small>
            <strong>अभी कोई प्रकाशित ई-पेपर उपलब्ध नहीं है।</strong>
            <span className="epaper-empty-note">नया अंक प्रकाशित होने पर यहां दिखेगा।</span>
          </>}
          {data.archive.length > 0 && <button className="old-issues" onClick={() => setShowArchive((v) => !v)}>{showArchive ? "पुराने अंक छिपाएं" : "पुराने अंक देखें"} {showArchive ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</button>}
        </div>
      </div>
      {showArchive && data.archive.length > 0 && (
        <div className="paper-archive">
          {data.archive.map((item) => <a key={item.id} href={item.pdfUrl} target="_blank" rel="noreferrer">{item.title} <ArrowUpRight size={12} /></a>)}
        </div>
      )}
    </section>
  );
}
