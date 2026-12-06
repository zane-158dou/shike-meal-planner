import type { ComponentProps } from 'react';
import { assetPath } from '@/lib/site-runtime';

type BrowserImageProps = Omit<ComponentProps<'img'>, 'src' | 'alt'> & {
  src: string | { src: string; width: number; height: number };
  alt: string;
  unoptimized?: boolean;
};

export default function Image({ src, alt, width, height, unoptimized, ...props }: BrowserImageProps) {
  // This build has no Next image server: every image is served as-is.
  void unoptimized;
  const source = typeof src === 'string' ? src : src.src;
  /* eslint-disable-next-line @next/next/no-img-element -- Static builds have no image optimization server. */
  return <img {...props} src={assetPath(source)} alt={alt} width={width ?? (typeof src === 'string' ? undefined : src.width)}
    height={height ?? (typeof src === 'string' ? undefined : src.height)} />;
}
