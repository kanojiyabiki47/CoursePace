import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { SAMPLE_THUMBNAIL_FALLBACKS } from '../data/sampleCourses';
import { resolveSafeThumbnailUrl } from '../utils/courseMath';

interface CourseThumbnailProps {
  src: string;
  alt: string;
  category: string;
  youtubeVideoId?: string;
  className?: string;
}

export function CourseThumbnail({
  src,
  alt,
  category,
  youtubeVideoId,
  className = '',
}: CourseThumbnailProps) {
  const primarySrc = resolveSafeThumbnailUrl(src, youtubeVideoId, SAMPLE_THUMBNAIL_FALLBACKS);
  const ytFallbackSrc = resolveSafeThumbnailUrl('', youtubeVideoId);
  const [useYtFallback, setUseYtFallback] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setUseYtFallback(false);
    setFailed(false);
  }, [primarySrc, ytFallbackSrc]);

  const activeSrc = useYtFallback ? ytFallbackSrc : primarySrc;

  if (!activeSrc || failed) {
    return (
      <div
        className={`w-full h-full bg-[var(--cp-surface-alt)] flex flex-col items-center justify-center p-6 text-[var(--cp-text-muted)] ${className}`}
      >
        <BookOpen className="w-7 h-7 text-[var(--cp-accent-text)] mb-2" aria-hidden="true" />
        <span className="text-xs font-medium text-[var(--cp-text)] text-center line-clamp-1">
          {category || 'Self-Paced Course'}
        </span>
      </div>
    );
  }

  return (
    <img
      key={activeSrc}
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!useYtFallback && ytFallbackSrc && ytFallbackSrc !== activeSrc) {
          setUseYtFallback(true);
        } else {
          setFailed(true);
        }
      }}
      className={`object-cover w-full h-full ${className}`}
    />
  );
}
