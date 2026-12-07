import { cx } from "./cx";
import { ICON_PATH } from "./brand-icon";

/**
 * The FeedYourBusiness icon (design v2, docs/DESIGN-V2.md 3.1, round two): a post, and a reply
 * that fits into it. The big shape is the one public post worth joining, with its corner open;
 * the small one is your reply, sized to fit, with a clear gap so it stays your own voice. One flat
 * shape on a 32-unit grid, drawn on whole pixels at 16 px with a 2 px gap.
 *
 * The path is generated from the one source, public/brand/fyb-icon.svg, by
 * scripts/brand/render-brand.mjs (brand-assets.test.ts checks they agree). The other concepts are
 * in docs/design/v2/icon-concepts/; passing one to the script swaps the icon everywhere.
 */
export { ICON_PATH };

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
