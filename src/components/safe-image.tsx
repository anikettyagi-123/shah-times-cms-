"use client";

import { useState } from "react";

type SafeImageProps = {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
};

export function SafeImage({ src, alt, className = "", priority = false }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      src={failed ? "/images/news-fallback.webp" : src}
      alt={alt}
      className={className}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
