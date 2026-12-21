import NextImage, { ImageProps } from 'next/image';

const DIRECT_IMAGE_HOSTS = new Set(['assets.enatega.com']);

function shouldBypassOptimization(src: ImageProps['src']) {
  if (typeof src !== 'string') return false;
  if (src.startsWith('blob:') || src.startsWith('data:')) return true;

  try {
    const url = new URL(src);
    const { hostname, protocol } = url;
    const backendUrl = process.env.NEXT_PUBLIC_SERVER_URL;
    if (protocol === 'https:' && DIRECT_IMAGE_HOSTS.has(hostname)) return true;
    return !!backendUrl && url.origin === new URL(backendUrl).origin &&
      url.pathname.startsWith('/media/visual-editor/');
  } catch {
    return false;
  }
}

export default function Image(props: ImageProps) {
  return (
    <NextImage
      {...props}
      unoptimized={props.unoptimized ?? shouldBypassOptimization(props.src)}
    />
  );
}
