import { cx } from "./cx";

/**
 * The FeedYourBusiness icon (design v2, docs/DESIGN-V2.md 3.1): a short stream of posts, drawn as
 * two plain bars, with the one in the middle turned into a speech bubble. It is the product's job
 * in one picture: in a feed of posts, the one conversation worth joining. One flat shape on a
 * 32-unit grid; at 16 px every bar is 2.5 px tall and every gap at least 1 px.
 *
 * The same path is in public/brand/fyb-icon.svg and src/app/icon.svg (brand-assets.test.ts).
 */
export const ICON_PATH =
  "M4.5 3h7a2.5 2.5 0 0 1 0 5h-7a2.5 2.5 0 0 1 0-5zM8 10h16a6 6 0 0 1 0 12h-1.5l4.5 7-9.5-7H8a6 6 0 0 1 0-12zM4.5 24h7a2.5 2.5 0 0 1 0 5h-7a2.5 2.5 0 0 1 0-5z";

/**
 * The icon alone, inline, painted in the text color of its surface: near-black on the white site,
 * the light text color in the dark app. Decorative: whatever holds it names the product. The
 * caller sets the size (size-6 in the wordmark).
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={cx("inline-block size-6 shrink-0", className)}
    >
      <path d={ICON_PATH} />
    </svg>
  );
}

/**
 * The icon with the name beside it, in the product sans (Geist), or the icon alone for tight
 * spaces, where the name is kept for assistive technology. Two separate pieces, so either can
 * change without the other.
 */
export function Wordmark({
  className,
  iconOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
}) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <BrandMark />
      {iconOnly ? (
        <span className="sr-only">FeedYourBusiness</span>
      ) : (
        <span className="font-sans text-[15px] font-semibold tracking-[-0.01em]">
          FeedYourBusiness
        </span>
      )}
    </span>
  );
}
