import type { SVGProps } from "react";

// Sophon wordmark + checker lockup, inlined so it themes via
// `currentColor`. Source of truth: sophon-landing's
// public/images/landing/sophon-logo-lockup.svg (cf. its
// SophonLogo component in src/components/landing/sophon-logo.tsx).
// Native size 149.171 × 12 — the extension header sets the height in
// CSS and the width scales proportionally.

export function SophonLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 149.171 12"
      xmlns="http://www.w3.org/2000/svg"
      fill="currentColor"
      aria-label="SOPHON"
      role="img"
      {...props}
    >
      <g>
        <path d="M49.417 9.28279C49.417 10.7602 48.2193 11.9579 46.7419 11.9579H30.5263V9.1088H46.568V7.47461H33.2014C31.724 7.47461 30.5263 6.27693 30.5263 4.79951V2.6751C30.5263 1.19768 31.724 0 33.2014 0H49.417V2.84909H33.3754V4.62565H46.7419C48.2193 4.62565 49.417 5.82334 49.417 7.30076V9.28279Z" />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M66.7026 0C68.18 0 69.3777 1.19768 69.3777 2.6751V9.28279C69.3777 10.7602 68.18 11.9579 66.7026 11.9579H53.1621C51.6847 11.9579 50.487 10.7602 50.487 9.28279V2.6751C50.487 1.19768 51.6847 0 53.1621 0H66.7026ZM53.3361 2.84909V9.1088H66.5286V2.84909H53.3361Z"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M89.3383 4.79951C89.3383 6.27693 88.1406 7.47461 86.6632 7.47461H73.2967V11.9579H70.4478V0H86.6632C88.1406 0 89.3383 1.19768 89.3383 2.6751V4.79951ZM73.2967 4.62565H86.4894V2.84909H73.2967V4.62565Z"
        />
        <path d="M93.2573 4.62565H106.45V0H109.299V11.9579H106.45V7.47461H93.2573V11.9579H90.4084V0H93.2573V4.62565Z" />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M126.585 0C128.062 0 129.26 1.19768 129.26 2.6751V9.28279C129.26 10.7602 128.062 11.9579 126.585 11.9579H113.044C111.567 11.9579 110.369 10.7602 110.369 9.28279V2.6751C110.369 1.19768 111.567 0 113.044 0H126.585ZM113.218 2.84909V9.1088H126.411V2.84909H113.218Z"
        />
        <path d="M132.775 0C133.038 0 133.296 0.0777659 133.515 0.223546L146.322 8.73379V0H149.171V11.9579H146.723C146.461 11.9579 146.205 11.8811 145.987 11.737L133.179 3.29294V11.9579H130.33V0H132.775Z" />
      </g>
      <rect x="12" width="6" height="6" />
      <rect x="18" y="6" width="6" height="6" />
      <rect width="6" height="6" />
      <rect x="6" y="6" width="6" height="6" />
    </svg>
  );
}
