import React from 'react';
import type { CourseCoverType, SubNotebookCoverKind } from '../types';

export function SparkIcon({ className = 'w-5 h-5', color = '#A3E635' }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2C12.7 7.3 16.7 11.3 22 12C16.7 12.7 12.7 16.7 12 22C11.3 16.7 7.3 12.7 2 12C7.3 11.3 11.3 7.3 12 2Z"
        fill={color}
      />
    </svg>
  );
}

export function SparkOutlineIcon({
  className = 'w-5 h-5',
  color = '#84CC16',
}: {
  className?: string;
  color?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5C12.7 7.6 16.4 11.3 21.5 12C16.4 12.7 12.7 16.4 12 21.5C11.3 16.4 7.6 12.7 2.5 12C7.6 11.3 11.3 7.6 12 2.5Z"
        stroke={color}
        strokeWidth="1.6"
        strokeLinejoin="round"
        fill={color}
        fillOpacity="0.14"
      />
    </svg>
  );
}

export function TwinSparkles({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M9.5 3C10 6.5 12.5 9 16 9.5C12.5 10 10 12.5 9.5 16C9 12.5 6.5 10 3 9.5C6.5 9 9 6.5 9.5 3Z"
        stroke="#84CC16"
        strokeWidth="1.5"
        fill="#A3E635"
        fillOpacity="0.22"
      />
      <path
        d="M21 10C21.3 12.4 23 14.1 25.4 14.4C23 14.7 21.3 16.4 21 18.8C20.7 16.4 19 14.7 16.6 14.4C19 14.1 20.7 12.4 21 10Z"
        stroke="#84CC16"
        strokeWidth="1.4"
        fill="#A3E635"
        fillOpacity="0.2"
      />
    </svg>
  );
}

export function KetavLogoMark({
  dark = false,
  className = 'w-8 h-7',
}: {
  dark?: boolean;
  className?: string;
}) {
  const primaryStroke = dark ? '#FAF8F2' : '#093626';
  const gradId = dark ? 'ketavMarkLimeDark' : 'ketavMarkLimeLight';

  return (
    <svg viewBox="0 0 104 88" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="16" y1="74" x2="80" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A3E635" />
          <stop offset="55%" stopColor="#BEF264" />
          <stop offset="100%" stopColor="#84CC16" />
        </linearGradient>
      </defs>
      <path
        d="M16 70C27 49 44 21 63 18C77 16 83 32 70 46C58 58 46 60 58 67"
        stroke={`url(#${gradId})`}
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M42 12C32 30 27 50 31 63C35 76 50 67 62 55C74 44 90 48 89 63C88 76 70 78 58 67"
        stroke={primaryStroke}
        strokeWidth="10.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function KetavAppTile({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-xl bg-[#093626] border border-[#1B5C43]/60 shadow-sm p-1.5 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <KetavLogoMark dark className="w-full h-full" />
    </span>
  );
}

export function KetavWordmark({
  dark = false,
  brandLabel = 'Ketav-Li',
  onClick,
}: {
  dark?: boolean;
  brandLabel?: 'Ketav-Li' | 'כתב-לי';
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      dir="ltr"
      className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A3E635] rounded-lg px-1 py-0.5"
    >
      <KetavLogoMark dark={dark} className="w-7 h-6 shrink-0" />
      <span
        className={`text-lg font-extrabold tracking-tight ${dark ? 'text-white' : 'text-[#093626]'}`}
      >
        {brandLabel}
      </span>
    </button>
  );
}

export function LimeUnderline({ className = 'w-44 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M6 12C54 5 138 3 214 9"
        stroke="#84CC16"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M42 15C96 10 156 10 198 13"
        stroke="#A3E635"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

export function CourseCoverIllustration({ type }: { type: CourseCoverType }) {
  if (type === 'ml') {
    return (
      <svg viewBox="0 0 180 86" fill="none" className="w-full h-20">
        <g stroke="#2B4237" strokeWidth="1.4" strokeLinecap="round">
          <line x1="36" y1="18" x2="78" y2="26" />
          <line x1="36" y1="18" x2="78" y2="54" />
          <line x1="36" y1="43" x2="78" y2="26" />
          <line x1="36" y1="43" x2="78" y2="54" />
          <line x1="36" y1="68" x2="78" y2="26" />
          <line x1="36" y1="68" x2="78" y2="54" />
          <line x1="78" y1="26" x2="112" y2="41" />
          <line x1="78" y1="54" x2="112" y2="41" />
          <line x1="112" y1="41" x2="132" y2="41" />
        </g>
        <circle cx="36" cy="18" r="6" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.4" />
        <circle cx="36" cy="43" r="6" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.4" />
        <circle cx="36" cy="68" r="6" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.4" />
        <circle cx="78" cy="26" r="6" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.4" />
        <circle cx="78" cy="54" r="6" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.4" />
        <circle cx="112" cy="41" r="7.5" fill="#DCE9DB" stroke="#65A30D" strokeWidth="1.6" />
        <text x="138" y="46" fill="#2B4237" fontSize="14" fontStyle="italic" fontFamily="STIX Two Text, serif">
          f(x)
        </text>
      </svg>
    );
  }

  if (type === 'os') {
    return (
      <svg viewBox="0 0 180 86" fill="none" className="w-full h-20">
        <rect x="26" y="20" width="34" height="22" rx="4" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.4" />
        <rect x="74" y="20" width="34" height="22" rx="4" fill="#DDE9DF" stroke="#65A30D" strokeWidth="1.5" />
        <line x1="78" y1="42" x2="90" y2="20" stroke="#65A30D" strokeWidth="1" opacity="0.55" />
        <line x1="88" y1="42" x2="100" y2="20" stroke="#65A30D" strokeWidth="1" opacity="0.55" />
        <line x1="98" y1="42" x2="108" y2="24" stroke="#65A30D" strokeWidth="1" opacity="0.55" />
        <rect x="122" y="20" width="34" height="22" rx="4" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.4" />
        <path d="M60 31H71M68 28L72 31L68 34" stroke="#2B4237" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M108 31H119M116 28L120 31L116 34" stroke="#2B4237" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        <path
          d="M139 42V56C139 60 136 62 132 62H49C45 62 43 60 43 56V45M40 48L43 44L46 48"
          stroke="#2B4237"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (type === 'opto') {
    return (
      <svg viewBox="0 0 180 86" fill="none" className="w-full h-20">
        <path
          d="M28 45C33 38 38 52 43 45C48 38 53 52 58 45C63 38 68 52 73 45"
          stroke="#65A30D"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="M69 42L75 45L69 48" stroke="#65A30D" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <text x="36" y="33" fill="#2B4237" fontSize="13" fontStyle="italic" fontFamily="STIX Two Text, serif">
          hν
        </text>
        <line x1="80" y1="45" x2="100" y2="45" stroke="#2B4237" strokeWidth="1.6" />
        <polygon points="100,32 100,58 122,45" fill="#F6F2E9" stroke="#2B4237" strokeWidth="1.6" strokeLinejoin="round" />
        <line x1="122" y1="30" x2="122" y2="60" stroke="#2B4237" strokeWidth="1.8" />
        <line x1="122" y1="45" x2="145" y2="45" stroke="#2B4237" strokeWidth="1.6" />
        <path d="M126 24L135 16M135 28L144 20" stroke="#65A30D" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  if (type === 'prob') {
    return (
      <svg viewBox="0 0 180 86" fill="none" className="w-full h-20">
        {/* Left die tilted */}
        <g transform="translate(52 16) rotate(-14 22 22)">
          <rect x="4" y="4" width="38" height="38" rx="7" fill="#DCE8D8" stroke="#2B4237" strokeWidth="1.4" />
          <circle cx="15" cy="15" r="2.6" fill="#2B4237" />
          <circle cx="31" cy="15" r="2.6" fill="#2B4237" />
          <circle cx="23" cy="23" r="2.6" fill="#65A30D" />
          <circle cx="15" cy="31" r="2.6" fill="#2B4237" />
          <circle cx="31" cy="31" r="2.6" fill="#2B4237" />
        </g>
        {/* Right die in front */}
        <g transform="translate(96 24) rotate(8 20 20)">
          <rect x="2" y="2" width="38" height="38" rx="7" fill="#FBF8F1" stroke="#2B4237" strokeWidth="1.4" />
          <circle cx="14" cy="14" r="2.7" fill="#65A30D" />
          <circle cx="21" cy="21" r="2.7" fill="#2B4237" />
          <circle cx="28" cy="28" r="2.7" fill="#65A30D" />
        </g>
        {/* Subtle scatter dots */}
        <circle cx="144" cy="22" r="2" fill="#84CC16" opacity="0.7" />
        <circle cx="42" cy="64" r="2" fill="#84CC16" opacity="0.6" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 180 86" fill="none" className="w-full h-20">
      <path d="M35 62H145" stroke="#2B4237" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M46 20V68" stroke="#2B4237" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M46 56C68 54 88 26 132 24" stroke="#65A30D" strokeWidth="2" strokeLinecap="round" />
      <circle cx="90" cy="36" r="4" fill="#A3E635" stroke="#2B4237" strokeWidth="1.3" />
    </svg>
  );
}

export function SubNotebookIllustration({ kind }: { kind: SubNotebookCoverKind }) {
  if (kind === 'lectures') {
    return (
      <svg viewBox="0 0 160 80" fill="none" className="w-full h-18">
        <line x1="26" y1="62" x2="136" y2="62" stroke="#2B4237" strokeWidth="1.3" />
        <line x1="28" y1="16" x2="28" y2="66" stroke="#2B4237" strokeWidth="1.3" />
        <path d="M25 20L28 14L31 20" stroke="#2B4237" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M132 59L138 62L132 65" stroke="#2B4237" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="18" y="22" fontSize="11" fontStyle="italic" fill="#2B4237" className="font-math">
          E
        </text>
        <text x="139" y="66" fontSize="11" fontStyle="italic" fill="#2B4237" className="font-math">
          x
        </text>
        <path
          d="M32 42 C46 18, 60 18, 74 42 C88 66, 102 66, 116 42 C122 31, 128 31, 132 38"
          stroke="#65A30D"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
        <line x1="46" y1="42" x2="46" y2="25" stroke="#2B4237" strokeWidth="1" opacity="0.55" />
        <line x1="60" y1="42" x2="60" y2="25" stroke="#2B4237" strokeWidth="1" opacity="0.55" />
        <line x1="94" y1="42" x2="94" y2="59" stroke="#2B4237" strokeWidth="1" opacity="0.55" />
        <circle cx="53" cy="24" r="3" fill="#2B4237" />
        <circle cx="95" cy="59" r="3" fill="#84CC16" stroke="#2B4237" strokeWidth="1" />
      </svg>
    );
  }

  if (kind === 'recitations') {
    return (
      <div dir="ltr" className="w-full h-18 flex items-center justify-center">
        <div className="px-3 py-1.5 font-math italic text-lg sm:text-xl text-[#1A3327] tracking-wide">
          n₁ sin θ₁ = n₂ sin θ₂
        </div>
      </div>
    );
  }

  if (kind === 'summaries') {
    return (
      <svg viewBox="0 0 160 80" fill="none" className="w-full h-18">
        <g transform="rotate(-7 80 42)">
          <rect x="48" y="14" width="52" height="54" rx="4" fill="#FBF8F1" stroke="#6B7F74" strokeWidth="1.2" />
        </g>
        <g transform="rotate(-2 80 42)">
          <rect x="54" y="13" width="52" height="54" rx="4" fill="#E3ECD9" stroke="#65A30D" strokeWidth="1.3" />
        </g>
        <g transform="rotate(4 80 42)">
          <rect x="58" y="15" width="52" height="54" rx="4" fill="#FBF8F1" stroke="#2B4237" strokeWidth="1.4" />
          <line x1="66" y1="27" x2="100" y2="27" stroke="#65A30D" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="66" y1="36" x2="102" y2="36" stroke="#2B4237" strokeWidth="1.2" opacity="0.5" strokeLinecap="round" />
          <line x1="66" y1="45" x2="96" y2="45" stroke="#2B4237" strokeWidth="1.2" opacity="0.5" strokeLinecap="round" />
          <line x1="66" y1="54" x2="92" y2="54" stroke="#2B4237" strokeWidth="1.2" opacity="0.5" strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 160 80" fill="none" className="w-full h-18">
      <circle
        cx="80"
        cy="40"
        r="27"
        stroke="#84CC16"
        strokeWidth="1.4"
        strokeDasharray="4 4"
        opacity="0.7"
      />
      <path
        d="M80 18L85.4 31.8L100 32.8L88.8 42.2L92.4 56.5L80 48.6L67.6 56.5L71.2 42.2L60 32.8L74.6 31.8L80 18Z"
        fill="#E5F1DA"
        stroke="#4D7C0F"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RecentCardThumbnail({
  coverType,
  formula,
}: {
  coverType: CourseCoverType;
  formula?: string;
}) {
  if (coverType === 'opto') {
    return (
      <div className="w-24 h-18 rounded-xl bg-lined-paper-tight border border-[#DFD8CA] flex items-center justify-center shrink-0 overflow-hidden">
        <svg viewBox="0 0 96 68" fill="none" className="w-full h-full">
          <line x1="48" y1="6" x2="48" y2="62" stroke="#94A3B8" strokeDasharray="3 2" strokeWidth="1" />
          <line x1="8" y1="34" x2="88" y2="34" stroke="#334155" strokeWidth="1.2" />
          <rect x="8" y="34" width="80" height="28" fill="#65A30D" fillOpacity="0.1" />
          <path d="M18 10L48 34L66 60" stroke="#093626" strokeWidth="1.6" />
          <text x="58" y="25" fontSize="9" fill="#093626" className="font-math" fontStyle="italic">
            n₁
          </text>
          <text x="64" y="49" fontSize="9" fill="#093626" className="font-math" fontStyle="italic">
            n₂
          </text>
        </svg>
      </div>
    );
  }

  if (coverType === 'os') {
    return (
      <div className="w-24 h-18 rounded-xl bg-lined-paper-tight border border-[#DFD8CA] flex items-center justify-center shrink-0 overflow-hidden">
        <svg viewBox="0 0 96 68" fill="none" className="w-full h-full">
          <rect x="10" y="14" width="26" height="14" rx="4" fill="#FBF8F1" stroke="#334155" strokeWidth="1" />
          <text x="23" y="24" textAnchor="middle" fontSize="7" fill="#093626" fontWeight="600">CPU</text>
          <rect x="60" y="14" width="26" height="14" rx="4" fill="#DCE9D6" stroke="#65A30D" strokeWidth="1" />
          <text x="73" y="24" textAnchor="middle" fontSize="7" fill="#093626" fontWeight="600">RAM</text>
          <rect x="35" y="42" width="26" height="14" rx="4" fill="#FEF3C7" stroke="#D97706" strokeWidth="1" />
          <text x="48" y="52" textAnchor="middle" fontSize="7" fill="#78350F" fontWeight="600">Disk</text>
          <path d="M36 21H58" stroke="#475569" strokeWidth="1" />
          <path d="M23 28V49H34" stroke="#475569" strokeWidth="1" />
          <path d="M73 28V49H62" stroke="#475569" strokeWidth="1" />
        </svg>
      </div>
    );
  }

  return (
    <div dir="ltr" className="w-24 h-18 rounded-xl bg-lined-paper-tight border border-[#DFD8CA] px-2 flex flex-col items-center justify-center shrink-0 overflow-hidden text-center">
      <span className="font-math italic text-[11px] font-semibold text-[#1E3B2B] leading-tight line-clamp-2">
        {formula || 'y = Xθ + ε'}
      </span>
    </div>
  );
}
