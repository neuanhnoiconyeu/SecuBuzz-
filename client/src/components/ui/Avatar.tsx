import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { cx } from './utils';
import type { BadgeStatus } from './Badge';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  name: string;
  src?: string;
  status?: Extract<BadgeStatus, 'online' | 'offline' | 'busy' | 'away'>;
  size?: AvatarSize;
  className?: string;
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? '')
    .join('')
    .toUpperCase();
}

export function Avatar({ className, name, size = 'md', src, status }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    if (failedSrc && failedSrc !== src) setFailedSrc(null);
  }, [src, failedSrc]);
  const showImage = Boolean(src && failedSrc !== src);
  useEffect(() => {
    const node = imgRef.current;
    if (!node || !src || !showImage) return;
    // Attach native listener via ref so Next/Image skips its `img.src = img.src` reassignment.
    const handleError = () => setFailedSrc(src);
    node.addEventListener('error', handleError);
    return () => node.removeEventListener('error', handleError);
  }, [src, showImage]);

  return (
    <span
      className={cx('ui-avatar', `ui-avatar--${size}`, className)}
      role="img"
      aria-label={status ? `${name}, ${status}` : name}
    >
      <span className="ui-avatar-content">{showImage ? (
        <Image key={src} ref={imgRef} src={src!} alt="" width={64} height={64} unoptimized className="ui-avatar-image" />
      ) : (
        getInitials(name)
      )}</span>
      {status ? <span aria-hidden="true" className={cx('ui-avatar-presence', `ui-avatar-presence--${status}`)} /> : null}
    </span>
  );
}

export default Avatar;
