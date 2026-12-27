export function TwiggyChefLogo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_4px_8px_rgba(147,101,204,0.28)]"
    >
      <defs>
        <radialGradient id="twiggyChefTop" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#E6D5FA" />
          <stop offset="55%" stopColor="#B48CE2" />
          <stop offset="100%" stopColor="#895AC7" />
        </radialGradient>
        <linearGradient id="twiggyChefBand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#C4A5E8" />
          <stop offset="100%" stopColor="#9467CC" />
        </linearGradient>
      </defs>
      <circle cx="15.5" cy="19.5" r="8.5" fill="url(#twiggyChefTop)" />
      <circle cx="32.5" cy="19.5" r="8.5" fill="url(#twiggyChefTop)" />
      <circle cx="24" cy="14.5" r="9.5" fill="url(#twiggyChefTop)" />
      <rect x="12" y="25" width="24" height="13.5" rx="5.5" fill="url(#twiggyChefBand)" />
      <path
        d="M16 32.5H32"
        stroke="#F6EEFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

export function UserAvatarBadge({ name }: { name?: string }) {
  const initial = (name?.trim()[0] || 'T').toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#D8C1F4] to-[#9E71D4] text-sm font-extrabold text-white shadow-[0_3px_10px_rgba(167,122,219,0.3)] ring-2 ring-white"
    >
      {initial}
    </span>
  );
}

export function GenieMascot({
  size = 86,
  showSparkles = false,
}: {
  size?: number;
  showSparkles?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 124"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_10px_18px_rgba(130,96,178,0.22)]"
    >
      <defs>
        <radialGradient id="genieBody" cx="34%" cy="25%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="58%" stopColor="#ECE3FA" />
          <stop offset="100%" stopColor="#C8B0E8" />
        </radialGradient>
        <radialGradient id="genieHat" cx="35%" cy="24%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#EFE9F8" />
          <stop offset="100%" stopColor="#D5C6EC" />
        </radialGradient>
        <linearGradient id="genieVisor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#433863" />
          <stop offset="100%" stopColor="#2A2242" />
        </linearGradient>
      </defs>

      {showSparkles && (
        <g stroke="#F8C65B" strokeWidth="3.5" strokeLinecap="round">
          <path d="M12 52L20 55" />
          <path d="M8 64L17 64" />
          <path d="M13 76L21 73" />
        </g>
      )}

      <circle cx="46" cy="24" r="13" fill="url(#genieHat)" />
      <circle cx="74" cy="24" r="13" fill="url(#genieHat)" />
      <circle cx="60" cy="18" r="15" fill="url(#genieHat)" />
      <rect x="42" y="29" width="36" height="12" rx="6" fill="url(#genieHat)" />

      <rect x="24" y="54" width="11" height="20" rx="5.5" fill="#B894E4" />
      <rect x="85" y="54" width="11" height="20" rx="5.5" fill="#B894E4" />

      <rect x="30" y="38" width="60" height="48" rx="22" fill="url(#genieBody)" />
      <rect x="38" y="47" width="44" height="30" rx="13" fill="url(#genieVisor)" />

      <circle cx="51" cy="60" r="4.5" fill="#E8D8FF" />
      <circle cx="52.5" cy="58.5" r="1.4" fill="#FFFFFF" />
      <circle cx="69" cy="60" r="4.5" fill="#E8D8FF" />
      <circle cx="70.5" cy="58.5" r="1.4" fill="#FFFFFF" />
      <path
        d="M54 68.5C56.8 71.5 63.2 71.5 66 68.5"
        stroke="#E8D8FF"
        strokeWidth="2.6"
        strokeLinecap="round"
      />

      <path
        d="M41 90C41 85.5 44.5 82 49 82H71C75.5 82 79 85.5 79 90V112C79 116.5 75.5 120 71 120H49C44.5 120 41 116.5 41 112V90Z"
        fill="url(#genieBody)"
      />
      <rect x="29" y="88" width="11" height="24" rx="5.5" fill="url(#genieBody)" />
      <rect x="80" y="88" width="11" height="24" rx="5.5" fill="url(#genieBody)" />
    </svg>
  );
}

export function ProfileBoyIllustration({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 640 540"
      fill="none"
      role="img"
      aria-label="Cozy Twiggy dining illustration"
      className={
        className ?? (compact ? 'h-52 w-full object-cover sm:h-64' : 'h-full w-full object-cover')
      }
      preserveAspectRatio="xMidYMax slice"
    >
      <defs>
        <linearGradient id="profWall" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF5ED" />
          <stop offset="100%" stopColor="#FBE8DA" />
        </linearGradient>
        <linearGradient id="profDesk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F3D2AE" />
          <stop offset="65%" stopColor="#E6BA8E" />
          <stop offset="100%" stopColor="#D3A172" />
        </linearGradient>
        <radialGradient id="profSkin" cx="42%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#FFE4CC" />
          <stop offset="65%" stopColor="#F7C9A5" />
          <stop offset="100%" stopColor="#E3AA82" />
        </radialGradient>
        <radialGradient id="profHair" cx="35%" cy="22%" r="75%">
          <stop offset="0%" stopColor="#7C533D" />
          <stop offset="55%" stopColor="#563626" />
          <stop offset="100%" stopColor="#3B2318" />
        </radialGradient>
        <radialGradient id="profHoodie" cx="35%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#CBB1EC" />
          <stop offset="55%" stopColor="#A97FDE" />
          <stop offset="100%" stopColor="#8155BE" />
        </radialGradient>
        <radialGradient id="profBun" cx="40%" cy="25%" r="70%">
          <stop offset="0%" stopColor="#F7C67A" />
          <stop offset="100%" stopColor="#D69447" />
        </radialGradient>
        <radialGradient id="profLeaf" cx="35%" cy="25%" r="72%">
          <stop offset="0%" stopColor="#BEE39B" />
          <stop offset="100%" stopColor="#7AA95D" />
        </radialGradient>
        <filter id="profSoftShadow" x="-15%" y="-15%" width="130%" height="135%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#78523A" floodOpacity="0.16" />
        </filter>
      </defs>

      <rect width="640" height="540" fill="url(#profWall)" />

      <g filter="url(#profSoftShadow)">
        <rect x="0" y="138" width="150" height="18" rx="9" fill="#E8C29B" />
        <path d="M24 98H84L77 138H31L24 98Z" fill="#DFB086" />
        <ellipse cx="44" cy="86" rx="18" ry="13" fill="url(#profLeaf)" />
        <ellipse cx="66" cy="82" rx="16" ry="12" fill="url(#profLeaf)" />
        <ellipse cx="55" cy="72" rx="15" ry="11" fill="url(#profLeaf)" />
      </g>

      <g filter="url(#profSoftShadow)">
        <rect x="0" y="270" width="160" height="18" rx="9" fill="#E8C29B" />
        <rect x="18" y="206" width="24" height="64" rx="6" fill="#E8A9B4" />
        <rect x="46" y="196" width="24" height="74" rx="6" fill="#B89CE0" />
        <rect x="74" y="212" width="24" height="58" rx="6" fill="#B5D89B" />
        <rect x="102" y="202" width="22" height="68" rx="6" fill="#F2CE84" />
      </g>

      <g filter="url(#profSoftShadow)">
        <rect x="385" y="42" width="176" height="218" rx="18" fill="#E9C5A0" />
        <rect x="399" y="56" width="148" height="190" rx="10" fill="#FFF9F3" />
        {['Good', 'Food', 'Good', 'Mood'].map((word, index) => (
          <text
            key={`${word}-${index}`}
            x="473"
            y={102 + index * 30}
            textAnchor="middle"
            fill="#6C5248"
            fontSize="24"
            fontWeight="800"
            fontFamily="var(--font-nunito), Nunito, sans-serif"
          >
            {word}
          </text>
        ))}
        <circle cx="461" cy="212" r="3" fill="#6C5248" />
        <circle cx="485" cy="212" r="3" fill="#6C5248" />
        <path
          d="M460 222C466 230 480 230 486 222"
          stroke="#6C5248"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      <ellipse cx="320" cy="462" rx="370" ry="86" fill="url(#profDesk)" />
      <rect x="0" y="458" width="640" height="82" fill="url(#profDesk)" />

      <g filter="url(#profSoftShadow)">
        <path
          d="M150 388C155 322 198 294 268 294C338 294 378 320 392 384L370 432H172L150 388Z"
          fill="url(#profHoodie)"
        />
        <ellipse cx="268" cy="306" rx="68" ry="26" fill="#996FD4" />
        <path d="M236 322V376" stroke="#D9C3F7" strokeWidth="5" strokeLinecap="round" />
        <path d="M298 322V376" stroke="#D9C3F7" strokeWidth="5" strokeLinecap="round" />
        <rect x="246" y="274" width="44" height="36" rx="18" fill="url(#profSkin)" />
        <circle cx="188" cy="212" r="20" fill="url(#profSkin)" />
        <circle cx="348" cy="212" r="20" fill="url(#profSkin)" />
        <rect x="192" y="138" width="152" height="150" rx="68" fill="url(#profSkin)" />
        <circle cx="212" cy="144" r="36" fill="url(#profHair)" />
        <circle cx="254" cy="126" r="42" fill="url(#profHair)" />
        <circle cx="304" cy="134" r="38" fill="url(#profHair)" />
        <circle cx="338" cy="164" r="28" fill="url(#profHair)" />
        <circle cx="196" cy="172" r="24" fill="url(#profHair)" />
        <circle cx="274" cy="150" r="26" fill="url(#profHair)" />
        <path
          d="M220 186C228 180 240 180 248 186"
          stroke="#4D2F20"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M288 186C296 180 308 180 316 186"
          stroke="#4D2F20"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <ellipse cx="238" cy="214" rx="13" ry="15" fill="#2A1B14" />
        <circle cx="242" cy="208" r="4.5" fill="#FFFFFF" />
        <ellipse cx="300" cy="214" rx="13" ry="15" fill="#2A1B14" />
        <circle cx="304" cy="208" r="4.5" fill="#FFFFFF" />
        <ellipse cx="216" cy="236" rx="13" ry="8" fill="#F29F9B" opacity="0.45" />
        <ellipse cx="322" cy="236" rx="13" ry="8" fill="#F29F9B" opacity="0.45" />
        <circle cx="272" cy="226" r="6" fill="#E8AC85" />
        <path
          d="M258 248C268 258 286 258 296 248"
          stroke="#6A3E2A"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M346 332C376 328 408 312 418 282"
          stroke="url(#profHoodie)"
          strokeWidth="44"
          strokeLinecap="round"
        />
        <circle cx="424" cy="272" r="22" fill="url(#profSkin)" />
        <g transform="translate(362, 224)">
          <rect x="6" y="42" width="84" height="16" rx="8" fill="url(#profBun)" />
          <rect x="4" y="32" width="88" height="13" rx="6" fill="#7D4930" />
          <path
            d="M4 32Q20 24 38 31T74 30T92 32"
            stroke="#97C96B"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path d="M8 28C8 6 88 6 88 28H8Z" fill="url(#profBun)" />
          <circle cx="34" cy="17" r="2.2" fill="#FFF3D6" />
          <circle cx="52" cy="14" r="2.2" fill="#FFF3D6" />
          <circle cx="66" cy="19" r="2.2" fill="#FFF3D6" />
        </g>
        <path
          d="M192 346C174 378 186 410 218 422"
          stroke="url(#profHoodie)"
          strokeWidth="42"
          strokeLinecap="round"
        />
        <circle cx="226" cy="422" r="20" fill="url(#profSkin)" />
      </g>

      <g filter="url(#profSoftShadow)">
        <ellipse cx="300" cy="442" rx="108" ry="28" fill="#FAF5F0" />
        <ellipse cx="300" cy="438" rx="86" ry="18" fill="#EDE4DC" />
        <rect
          x="242"
          y="416"
          width="54"
          height="12"
          rx="6"
          transform="rotate(-12 242 416)"
          fill="#F8C846"
        />
        <rect
          x="272"
          y="408"
          width="58"
          height="12"
          rx="6"
          transform="rotate(8 272 408)"
          fill="#FAD35E"
        />
        <rect
          x="296"
          y="420"
          width="58"
          height="12"
          rx="6"
          transform="rotate(-6 296 420)"
          fill="#F5BE38"
        />
        <rect
          x="256"
          y="426"
          width="60"
          height="12"
          rx="6"
          transform="rotate(4 256 426)"
          fill="#F9CE54"
        />
        <rect
          x="316"
          y="412"
          width="52"
          height="12"
          rx="6"
          transform="rotate(14 316 412)"
          fill="#F6C342"
        />
      </g>

      <g filter="url(#profSoftShadow)">
        <rect x="484" y="302" width="10" height="50" rx="5" fill="#EDE4F7" />
        <path
          d="M446 348H532L520 456C519 462 514 466 508 466H470C464 466 459 462 458 456L446 348Z"
          fill="#FAF4FC"
        />
        <rect x="440" y="338" width="98" height="16" rx="8" fill="#E6DAF4" />
        <circle cx="489" cy="404" r="15" fill="#C4A5E8" opacity="0.65" />
      </g>

      <g filter="url(#profSoftShadow)">
        <path
          d="M36 420H116L106 492C105 498 100 502 94 502H58C52 502 47 498 46 492L36 420Z"
          fill="#DFB48E"
        />
        <ellipse
          cx="56"
          cy="390"
          rx="18"
          ry="34"
          transform="rotate(-24 56 390)"
          fill="url(#profLeaf)"
        />
        <ellipse
          cx="96"
          cy="394"
          rx="17"
          ry="30"
          transform="rotate(26 96 394)"
          fill="url(#profLeaf)"
        />
        <ellipse cx="76" cy="376" rx="16" ry="36" fill="url(#profLeaf)" />
      </g>
    </svg>
  );
}
