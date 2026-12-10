import Image from "next/image";

import {assertOwnOriginEditorialImage} from "@/components/marketing/institutional-page-intro";

export type MediaGalleryProps = Readonly<{
  images: readonly Readonly<{src: string; alt: string; width?: number; height?: number}>[];
}>;

export function MediaGallery({images}: MediaGalleryProps) {
  const validatedImages = images.map((image) => ({
    ...image,
    src: assertOwnOriginEditorialImage(image.src),
  }));

  if (validatedImages.length === 0) return null;

  return (
    <ul className="grid gap-6 md:grid-cols-2">
      {validatedImages.map((image, index) => {
        // src is not unique: the commemorative-book gallery lists one file twice (C6 L924).
        const width = image.width ?? 960;
        const height = image.height ?? 640;
        // A portrait file in the default 960×640 cover frame loses the top of
        // the picture. The ICT welcoming-remarks photo is 1067×1600, and the
        // screen line sits above the speaker.
        const portrait = height > width;
        return (
          <li className="overflow-hidden rounded-shell-lg bg-muted" data-orientation={portrait ? "portrait" : "landscape"} key={`${image.src}-${index}`}>
            <Image
              alt={image.alt}
              className={portrait ? "h-auto w-full object-contain" : "h-auto w-full object-cover"}
              height={height}
              loading="lazy"
              sizes="(min-width: 768px) 50vw, 100vw"
              src={image.src}
              style={portrait ? {height: "auto", objectFit: "contain", width: "100%"} : undefined}
              width={width}
            />
          </li>
        );
      })}
    </ul>
  );
}
