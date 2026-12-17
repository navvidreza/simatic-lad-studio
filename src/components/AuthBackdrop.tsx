import React from 'react';

const STAR_FIELD: Array<{
  cx: number;
  cy: number;
  r: number;
  opacity: number;
  twinkle?: boolean;
}> = [
  { cx: 52, cy: 48, r: 1.1, opacity: 0.75 },
  { cx: 118, cy: 92, r: 0.8, opacity: 0.55 },
  { cx: 185, cy: 36, r: 1.4, opacity: 0.9, twinkle: true },
  { cx: 248, cy: 118, r: 0.9, opacity: 0.6 },
  { cx: 312, cy: 62, r: 1.2, opacity: 0.8 },
  { cx: 388, cy: 28, r: 0.75, opacity: 0.5 },
  { cx: 452, cy: 104, r: 1.3, opacity: 0.85, twinkle: true },
  { cx: 526, cy: 52, r: 0.85, opacity: 0.6 },
  { cx: 604, cy: 132, r: 1.1, opacity: 0.7 },
  { cx: 678, cy: 42, r: 1.5, opacity: 0.95, twinkle: true },
  { cx: 745, cy: 88, r: 0.8, opacity: 0.55 },
  { cx: 816, cy: 34, r: 1.15, opacity: 0.8 },
  { cx: 892, cy: 110, r: 0.95, opacity: 0.65 },
  { cx: 964, cy: 56, r: 1.25, opacity: 0.85, twinkle: true },
  { cx: 1038, cy: 142, r: 0.85, opacity: 0.5 },
  { cx: 1112, cy: 38, r: 1.3, opacity: 0.88 },
  { cx: 1186, cy: 94, r: 0.9, opacity: 0.6 },
  { cx: 1260, cy: 48, r: 1.45, opacity: 0.9, twinkle: true },
  { cx: 1335, cy: 124, r: 0.8, opacity: 0.55 },
  { cx: 1396, cy: 66, r: 1.1, opacity: 0.75 },
  { cx: 88, cy: 176, r: 0.8, opacity: 0.5 },
  { cx: 162, cy: 214, r: 1.1, opacity: 0.65 },
  { cx: 274, cy: 184, r: 1.35, opacity: 0.82, twinkle: true },
  { cx: 348, cy: 238, r: 0.75, opacity: 0.45 },
  { cx: 422, cy: 166, r: 1.0, opacity: 0.65 },
  { cx: 504, cy: 222, r: 0.9, opacity: 0.55 },
  { cx: 580, cy: 190, r: 1.3, opacity: 0.78 },
  { cx: 656, cy: 248, r: 0.85, opacity: 0.48 },
  { cx: 734, cy: 172, r: 1.15, opacity: 0.72, twinkle: true },
  { cx: 842, cy: 212, r: 0.8, opacity: 0.52 },
  { cx: 928, cy: 164, r: 1.2, opacity: 0.75 },
  { cx: 1012, cy: 230, r: 0.9, opacity: 0.55 },
  { cx: 1094, cy: 182, r: 1.35, opacity: 0.85, twinkle: true },
  { cx: 1170, cy: 226, r: 0.75, opacity: 0.45 },
  { cx: 1252, cy: 168, r: 1.05, opacity: 0.68 },
  { cx: 1348, cy: 204, r: 1.2, opacity: 0.72 },
  { cx: 134, cy: 294, r: 0.8, opacity: 0.42 },
  { cx: 296, cy: 312, r: 1.05, opacity: 0.55 },
  { cx: 486, cy: 288, r: 0.85, opacity: 0.46 },
  { cx: 790, cy: 296, r: 1.1, opacity: 0.58 },
  { cx: 988, cy: 314, r: 0.8, opacity: 0.42 },
  { cx: 1216, cy: 284, r: 1.1, opacity: 0.54 },
];

export const AuthBackdrop: React.FC = () => (
  <div
    aria-hidden="true"
    className="auth-backdrop pointer-events-none fixed inset-0 overflow-hidden select-none"
  >
    {/* Strict grey-black nocturnal sky gradient */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'linear-gradient(180deg, #121922 0%, #131922 32%, #19212C 60%, #1E2733 82%, #131922 100%)',
      }}
    />

    {/* Subtle monochrome moonlit horizon mist */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'radial-gradient(ellipse 80% 52% at 50% 62%, rgba(232, 234, 237, 0.08) 0%, rgba(58, 63, 69, 0.22) 42%, rgba(31, 35, 40, 0) 76%)',
      }}
    />

    {/* Starry sky, crescent moon glow, layered alpine ridges, and pine forest silhouettes */}
    <svg
      className="absolute inset-0 w-full h-full"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMax slice"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <stop offset="45%" stopColor="#E8EAED" stopOpacity="0.11" />
          <stop offset="100%" stopColor="#1E2733" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="farMountainGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2B3644" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#1E2733" stopOpacity="0.96" />
        </linearGradient>
        <linearGradient id="midMountainGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#242F3D" />
          <stop offset="100%" stopColor="#19212C" />
        </linearGradient>
        <linearGradient id="nearMountainGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#19212C" />
          <stop offset="100%" stopColor="#161E29" />
        </linearGradient>
        <linearGradient id="mistBand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A7B0BC" stopOpacity="0" />
          <stop offset="55%" stopColor="#A7B0BC" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#131922" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Starfield */}
      <g>
        {STAR_FIELD.map((star, idx) => (
          <circle
            key={idx}
            cx={star.cx}
            cy={star.cy}
            r={star.r}
            fill="#E8EAED"
            opacity={star.opacity}
            className={star.twinkle ? 'animate-pulse' : undefined}
          />
        ))}
      </g>

      {/* Soft nocturnal moon halo & crescent in upper-right sky */}
      <g transform="translate(1150, 145)">
        <circle cx="0" cy="0" r="95" fill="url(#moonGlow)" />
        <path
          d="M 10 -24 A 24 24 0 1 0 24 14 A 19 19 0 1 1 10 -24 Z"
          fill="#E8EAED"
          opacity="0.88"
        />
      </g>

      {/* Distant mountain range */}
      <path
        d="M0 635 L110 560 L215 596 L355 470 L495 572 L620 492 L760 568 L910 458 L1065 562 L1200 486 L1335 554 L1440 510 L1440 900 L0 900 Z"
        fill="url(#farMountainGrad)"
      />

      {/* Subtle mist veil between distant & mid ranges */}
      <rect x="0" y="510" width="1440" height="170" fill="url(#mistBand)" />

      {/* Mid-ground alpine peaks */}
      <path
        d="M0 688 L95 618 L240 538 L378 634 L525 544 L675 642 L820 526 L985 628 L1135 548 L1285 626 L1440 562 L1440 900 L0 900 Z"
        fill="url(#midMountainGrad)"
      />
      {/* Crisp moonlit ridge highlights */}
      <path
        d="M240 538 L315 588 M525 544 L608 598 M820 526 L908 582 M1135 548 L1212 588"
        stroke="#A7B0BC"
        strokeOpacity="0.28"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Near mountain foothills */}
      <path
        d="M0 738 L165 662 L320 726 L485 654 L665 734 L860 668 L1045 732 L1235 656 L1440 722 L1440 900 L0 900 Z"
        fill="url(#nearMountainGrad)"
      />

      {/* Foreground evergreen pine forest silhouette framing the bottom horizon */}
      <path
        d="M0 900 L0 790 L16 742 L30 784 L44 734 L60 782 L76 754 L92 788 L108 722 L124 778 L142 746 L158 790 L176 738 L194 786 L212 752 L228 792 L248 726 L266 782 L284 748 L302 794 L322 762 L340 796 L360 742 L378 790 L398 754 L416 798 L438 768 L458 804 L480 756 L498 800 L520 770 L542 806 L564 762 L584 804 L606 776 L628 810 L652 768 L674 808 L698 782 L720 814 L744 772 L766 808 L790 778 L814 812 L838 766 L860 804 L884 774 L908 808 L932 760 L954 800 L978 768 L1002 804 L1026 752 L1048 796 L1072 762 L1094 800 L1118 746 L1140 792 L1164 756 L1186 796 L1210 738 L1232 786 L1256 748 L1278 790 L1302 732 L1324 782 L1348 746 L1370 788 L1394 728 L1416 780 L1440 744 L1440 900 Z"
        fill="#121922"
      />
      <path
        d="M0 900 L0 826 L28 794 L54 824 L82 788 L112 824 L140 796 L172 828 L206 792 L238 828 L272 798 L308 832 L344 804 L380 834 L418 808 L456 838 L496 814 L538 842 L580 818 L624 844 L670 822 L718 846 L766 820 L814 844 L862 818 L910 842 L958 814 L1006 838 L1054 810 L1102 836 L1150 806 L1198 834 L1246 800 L1294 830 L1342 796 L1390 826 L1440 792 L1440 900 Z"
        fill="#0F141C"
      />
    </svg>
  </div>
);
