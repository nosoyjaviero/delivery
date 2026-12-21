"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import NextImage, { ImageProps } from "next/image";
import { getModeEnvironment, useAppMode } from "@/lib/mode";
import { normalizeMediaUrl } from "@/lib/utils/media-url";

export const FALLBACK_IMAGE_SRC = "/assets/images/png/freshGroceries.jpg";

export function resolveImageSource(
  src: ImageProps["src"] | null | undefined,
  mediaBaseUrl: string,
): ImageProps["src"] {
  if (typeof src !== "string") return src ?? FALLBACK_IMAGE_SRC;

  const normalizedSrc = normalizeMediaUrl(src, mediaBaseUrl);
  return normalizedSrc || FALLBACK_IMAGE_SRC;
}

export function shouldBypassOptimization(src: ImageProps["src"], mediaBaseUrl: string) {
  if (typeof src !== "string") return false;
  if (src.startsWith("blob:") || src.startsWith("data:")) return true;
  try {
    const url = new URL(src);
    return url.origin === new URL(mediaBaseUrl).origin &&
      url.pathname.startsWith("/media/visual-editor/");
  } catch {
    return false;
  }
}

function getImageKey(src: ImageProps["src"]) {
  if (typeof src === "string") return src;

  if (src && typeof src === "object" && "src" in src) {
    return src.src;
  }

  return String(src);
}

export default function Image(props: ImageProps) {
  const { mode } = useAppMode();
  const mediaBaseUrl = getModeEnvironment(mode).restUrl;
  const source = useMemo(
    () => resolveImageSource(props.src, mediaBaseUrl),
    [mediaBaseUrl, props.src],
  );
  const [imgSrc, setImgSrc] = useState(source);
  const latestSrcRef = useRef(source);

  useEffect(() => {
    latestSrcRef.current = source;
    setImgSrc(source);
  }, [source]);

  return (
    <NextImage
      {...props}
      key={getImageKey(imgSrc)}
      src={imgSrc}
      unoptimized={props.unoptimized ?? shouldBypassOptimization(imgSrc, mediaBaseUrl)}
      onError={(event) => {
        props.onError?.(event);

        if (
          imgSrc === latestSrcRef.current &&
          typeof imgSrc === "string" &&
          imgSrc !== FALLBACK_IMAGE_SRC &&
          !imgSrc.startsWith("blob:") &&
          !imgSrc.startsWith("data:")
        ) {
          setImgSrc(FALLBACK_IMAGE_SRC);
        }
      }}
    />
  );
}
