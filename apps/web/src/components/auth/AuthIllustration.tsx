export function BackgroundRoomLayer() {
  return (
    <div
      className="absolute inset-0 pointer-events-none overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Subtle Warm Wall Sunlight Glow */}
      <div
        className="absolute -top-12 right-0 w-[62%] h-[62%] rounded-full opacity-70"
        style={{
          background: 'radial-gradient(circle, rgba(255,253,249,0.95) 0%, rgba(255,248,244,0) 70%)',
        }}
      />

      {/* Arched Wooden Window: top 10% to 56%, tucked snugly on the right */}
      <div className="hidden sm:block absolute top-[10%] right-[2%] w-[27%] h-[46%]">
        <svg
          viewBox="0 0 180 280"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
          preserveAspectRatio="xMaxYMid meet"
        >
          <defs>
            <filter id="winShadow" x="-20%" y="-15%" width="140%" height="135%">
              <feDropShadow
                dx="-4"
                dy="10"
                stdDeviation="10"
                floodColor="#9E795E"
                floodOpacity="0.18"
              />
            </filter>
            <linearGradient id="winWood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FAE3C8" />
              <stop offset="55%" stopColor="#ECC59E" />
              <stop offset="100%" stopColor="#D6A87B" />
            </linearGradient>
            <linearGradient id="winSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#B8E2FA" />
              <stop offset="68%" stopColor="#DCF1FD" />
              <stop offset="100%" stopColor="#F2F9FE" />
            </linearGradient>
            <clipPath id="archGlassClip">
              <path d="M22 92 C22 30 158 30 158 92 L158 256 L22 256 Z" />
            </clipPath>
          </defs>

          <g filter="url(#winShadow)">
            <path
              d="M6 92 C6 10 174 10 174 92 L174 264 C174 271 168 276 161 276 L19 276 C12 276 6 271 6 264 Z"
              fill="url(#winWood)"
            />
            <path d="M19 92 C19 26 161 26 161 92 L161 259 L19 259 Z" fill="#D2A479" />

            <g clipPath="url(#archGlassClip)">
              <rect x="20" y="24" width="142" height="236" fill="url(#winSky)" />

              <g fill="#FFFFFF" opacity="0.96">
                <circle cx="46" cy="116" r="16" />
                <circle cx="65" cy="109" r="21" />
                <circle cx="86" cy="117" r="15" />
                <rect x="42" y="116" width="48" height="14" rx="7" />

                <circle cx="118" cy="176" r="14" />
                <circle cx="136" cy="170" r="18" />
                <circle cx="152" cy="177" r="13" />
                <rect x="114" y="176" width="42" height="12" rx="6" />
              </g>

              <circle cx="48" cy="250" r="38" fill="#A8D28B" />
              <circle cx="118" cy="256" r="40" fill="#92C174" />
              <circle cx="150" cy="236" r="28" fill="#A8D28B" />
            </g>

            <rect x="84" y="28" width="12" height="234" rx="5" fill="url(#winWood)" />
            <rect x="18" y="148" width="144" height="12" rx="5" fill="url(#winWood)" />
          </g>
        </svg>
      </div>

      {/* Nightstand / Side Table with Cream Pot & Plump Green Succulent */}
      <div className="hidden sm:block absolute top-[55%] right-[1%] w-[26%] h-[32%]">
        <svg
          viewBox="0 0 180 210"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
          preserveAspectRatio="xMaxYMax meet"
        >
          <defs>
            <filter id="nsShadow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow
                dx="-3"
                dy="8"
                stdDeviation="8"
                floodColor="#8B6850"
                floodOpacity="0.16"
              />
            </filter>
            <radialGradient id="nsLeaf" cx="35%" cy="25%" r="70%">
              <stop offset="0%" stopColor="#CBE8AE" />
              <stop offset="55%" stopColor="#9AC87B" />
              <stop offset="100%" stopColor="#6D9F52" />
            </radialGradient>
            <linearGradient id="nsPot" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFDF9" />
              <stop offset="60%" stopColor="#F4EAE0" />
              <stop offset="100%" stopColor="#DECDBE" />
            </linearGradient>
            <linearGradient id="nsWoodTop" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F9DFC2" />
              <stop offset="100%" stopColor="#E4BA90" />
            </linearGradient>
            <linearGradient id="nsWoodBody" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E9C199" />
              <stop offset="100%" stopColor="#D4A67A" />
            </linearGradient>
          </defs>

          <g filter="url(#nsShadow)">
            <ellipse
              cx="78"
              cy="44"
              rx="12"
              ry="22"
              transform="rotate(-30 78 44)"
              fill="url(#nsLeaf)"
            />
            <ellipse
              cx="112"
              cy="44"
              rx="12"
              ry="22"
              transform="rotate(30 112 44)"
              fill="url(#nsLeaf)"
            />
            <ellipse
              cx="87"
              cy="38"
              rx="11"
              ry="22"
              transform="rotate(-12 87 38)"
              fill="url(#nsLeaf)"
            />
            <ellipse
              cx="103"
              cy="38"
              rx="11"
              ry="22"
              transform="rotate(12 103 38)"
              fill="url(#nsLeaf)"
            />
            <ellipse cx="95" cy="34" rx="10" ry="23" fill="url(#nsLeaf)" />

            <path
              d="M68 54 L122 54 L116 90 C115 95 107 98 95 98 C83 98 75 95 74 90 Z"
              fill="url(#nsPot)"
            />
            <ellipse cx="95" cy="54" rx="27" ry="5" fill="#F8F0E7" />

            <rect x="26" y="96" width="144" height="18" rx="7" fill="url(#nsWoodTop)" />
            <rect x="34" y="114" width="128" height="96" rx="8" fill="url(#nsWoodBody)" />
            <rect x="46" y="126" width="104" height="48" rx="8" fill="#E1B58B" opacity="0.65" />
            <circle cx="98" cy="150" r="10" fill="#F3D1AE" />
            <circle cx="95" cy="147" r="4" fill="#FFF3E4" opacity="0.65" />
          </g>
        </svg>
      </div>
    </div>
  );
}

export function CozyBoyHeroIllustration() {
  return (
    <svg
      viewBox="0 0 740 530"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMax meet"
      className="w-full h-full max-h-full block select-none"
      role="img"
      aria-label="3D clay illustration of a friendly young boy in an oversized lavender hoodie sitting at a wooden desk with a silver laptop, steaming coffee mug, floating shelf, heart clipboard, potted plant, and stacked books"
    >
      <defs>
        <filter id="claySoft" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#87634E" floodOpacity="0.17" />
        </filter>
        <filter id="clayMed" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="14" stdDeviation="13" floodColor="#634572" floodOpacity="0.19" />
        </filter>
        <filter id="clayGentle" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="7" stdDeviation="7" floodColor="#8C6751" floodOpacity="0.15" />
        </filter>

        <linearGradient id="shelfWood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FAE1C5" />
          <stop offset="65%" stopColor="#EAC29A" />
          <stop offset="100%" stopColor="#D3A478" />
        </linearGradient>
        <linearGradient id="deskSurface" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F9DFC2" />
          <stop offset="55%" stopColor="#ECC69E" />
          <stop offset="100%" stopColor="#DCAD81" />
        </linearGradient>
        <linearGradient id="deskFrontLip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#DFB387" />
          <stop offset="100%" stopColor="#C8986B" />
        </linearGradient>

        <radialGradient id="boySkin" cx="40%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#FFE8D2" />
          <stop offset="54%" stopColor="#F8CBA6" />
          <stop offset="100%" stopColor="#DF9F76" />
        </radialGradient>
        <radialGradient id="boyEar" cx="38%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FCDAC0" />
          <stop offset="100%" stopColor="#D99B72" />
        </radialGradient>
        <radialGradient id="boyBlush" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#F5948E" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#F5948E" stopOpacity="0" />
        </radialGradient>

        <radialGradient id="hairDeep" cx="36%" cy="26%" r="72%">
          <stop offset="0%" stopColor="#81553E" />
          <stop offset="48%" stopColor="#553525" />
          <stop offset="100%" stopColor="#351E14" />
        </radialGradient>
        <radialGradient id="hairLight" cx="34%" cy="24%" r="68%">
          <stop offset="0%" stopColor="#94664D" />
          <stop offset="56%" stopColor="#5E3B29" />
          <stop offset="100%" stopColor="#3B2217" />
        </radialGradient>

        <radialGradient id="hoodieBody" cx="34%" cy="24%" r="76%">
          <stop offset="0%" stopColor="#CCB0EF" />
          <stop offset="50%" stopColor="#A77ADB" />
          <stop offset="100%" stopColor="#7C51B5" />
        </radialGradient>
        <radialGradient id="hoodieArm" cx="30%" cy="24%" r="76%">
          <stop offset="0%" stopColor="#C5A6EC" />
          <stop offset="55%" stopColor="#9D6FD4" />
          <stop offset="100%" stopColor="#7247AA" />
        </radialGradient>
        <linearGradient id="hoodieNeckFold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9365CA" />
          <stop offset="100%" stopColor="#653D98" />
        </linearGradient>

        <linearGradient id="laptopShell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ECEAF0" />
          <stop offset="52%" stopColor="#CBC7D3" />
          <stop offset="100%" stopColor="#A5A0B0" />
        </linearGradient>
        <linearGradient id="laptopDeck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#D6D3DC" />
          <stop offset="100%" stopColor="#9590A0" />
        </linearGradient>

        <linearGradient id="creamClay" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FFFDF9" />
          <stop offset="55%" stopColor="#F5EBE0" />
          <stop offset="100%" stopColor="#DECDBE" />
        </linearGradient>
        <radialGradient id="clayLeaf" cx="34%" cy="24%" r="70%">
          <stop offset="0%" stopColor="#CCE9AE" />
          <stop offset="54%" stopColor="#9BC97B" />
          <stop offset="100%" stopColor="#6D9E51" />
        </radialGradient>
        <radialGradient id="lavenderPot" cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#D7BFF3" />
          <stop offset="58%" stopColor="#B188E0" />
          <stop offset="100%" stopColor="#885FBA" />
        </radialGradient>

        <linearGradient id="bookCoral" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FCDCD8" />
          <stop offset="100%" stopColor="#E9AEA8" />
        </linearGradient>
        <linearGradient id="bookCoral2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F7C7C1" />
          <stop offset="100%" stopColor="#DE9A93" />
        </linearGradient>
        <linearGradient id="bookMustard" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FDE28E" />
          <stop offset="100%" stopColor="#E0B44E" />
        </linearGradient>
        <linearGradient id="bookPlum" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#D4B5EE" />
          <stop offset="100%" stopColor="#9E73CC" />
        </linearGradient>
        <linearGradient id="noteBoard" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E5D4F9" />
          <stop offset="100%" stopColor="#C4A5E8" />
        </linearGradient>
      </defs>

      {/* 1. Floating Wooden Shelf */}
      <g filter="url(#clayGentle)" transform="translate(22, 68)">
        <rect x="92" y="14" width="22" height="78" rx="8" fill="url(#bookCoral)" />
        <rect x="116" y="26" width="19" height="66" rx="7" fill="url(#bookCoral2)" />
        <rect x="28" y="48" width="48" height="44" rx="14" fill="url(#creamClay)" />
        <circle cx="38" cy="38" r="15" fill="url(#clayLeaf)" />
        <circle cx="58" cy="33" r="16" fill="url(#clayLeaf)" />
        <circle cx="74" cy="46" r="14" fill="url(#clayLeaf)" />
        <circle cx="28" cy="54" r="13" fill="url(#clayLeaf)" />
        <circle cx="50" cy="52" r="15" fill="url(#clayLeaf)" />
        <ellipse cx="44" cy="96" rx="10" ry="13" fill="url(#clayLeaf)" />
        <ellipse cx="53" cy="118" rx="9" ry="12" fill="url(#clayLeaf)" />
        <ellipse cx="43" cy="139" rx="8" ry="11" fill="url(#clayLeaf)" />
        <ellipse cx="51" cy="158" rx="6.5" ry="9" fill="url(#clayLeaf)" />
        <rect x="6" y="88" width="144" height="17" rx="8.5" fill="url(#shelfWood)" />
      </g>

      {/* 2. Purple 3D Clay Note Board / Clipboard */}
      <g filter="url(#clayGentle)" transform="translate(422, 8)">
        <rect x="0" y="12" width="72" height="88" rx="15" fill="url(#noteBoard)" />
        <rect x="25" y="0" width="22" height="22" rx="7" fill="#9D6FD4" />
        <circle cx="36" cy="9" r="3.8" fill="#FFF8F4" />
        <path
          d="M23 44 C23 38.5 15 38.5 15 44 C15 49.5 23 55 23 55 C23 55 31 49.5 31 44 C31 38.5 23 38.5 23 44 Z"
          fill="#F5A39E"
        />
        <rect x="15" y="65" width="18" height="6" rx="3" fill="#9A6ECF" opacity="0.7" />
        <rect x="38" y="65" width="20" height="6" rx="3" fill="#9A6ECF" opacity="0.7" />
        <rect x="15" y="77" width="26" height="6" rx="3" fill="#9A6ECF" opacity="0.55" />
        <rect x="46" y="77" width="12" height="6" rx="3" fill="#9A6ECF" opacity="0.55" />
      </g>

      {/* 3. Rounded Beige Chair */}
      <rect
        x="166"
        y="272"
        width="186"
        height="136"
        rx="34"
        fill="#E5C6A7"
        filter="url(#clayGentle)"
      />

      {/* 4. Expressive 3D Clay Young Boy */}
      <g filter="url(#clayMed)">
        <path
          d="M188 418 C188 312 228 278 308 278 C388 278 428 312 428 418 Z"
          fill="url(#hoodieBody)"
        />
        <path
          d="M192 332 C160 342 152 388 172 408 C188 422 248 420 268 408 L262 356 Z"
          fill="url(#hoodieArm)"
        />
        <path
          d="M400 326 C428 338 450 340 476 330 C492 323 494 360 474 376 C448 396 410 396 392 380 Z"
          fill="url(#hoodieArm)"
        />
        <rect
          x="456"
          y="330"
          width="20"
          height="42"
          rx="10"
          transform="rotate(-14 456 330)"
          fill="#8E62C6"
        />

        <path
          d="M236 290 C236 258 272 248 308 248 C344 248 380 258 380 290 C380 318 348 330 308 330 C268 330 236 318 236 290 Z"
          fill="url(#hoodieNeckFold)"
        />
        <path
          d="M250 288 C250 266 276 260 308 260 C340 260 366 266 366 288 C366 308 338 316 308 316 C278 316 250 308 250 288 Z"
          fill="url(#hoodieBody)"
        />

        <path
          d="M286 314 Q283 344 287 360"
          stroke="#DFCBF8"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M330 314 Q333 344 329 360"
          stroke="#DFCBF8"
          strokeWidth="6"
          strokeLinecap="round"
        />

        <rect x="288" y="260" width="40" height="36" rx="16" fill="url(#boyEar)" />
        <circle cx="222" cy="206" r="22" fill="url(#boyEar)" />
        <circle cx="394" cy="206" r="22" fill="url(#boyEar)" />
        <rect x="228" y="122" width="160" height="156" rx="70" fill="url(#boySkin)" />
        <ellipse cx="262" cy="226" rx="22" ry="14" fill="url(#boyBlush)" />
        <ellipse cx="354" cy="226" rx="22" ry="14" fill="url(#boyBlush)" />

        <path
          d="M258 175 Q274 166 290 174"
          stroke="#4D2F20"
          strokeWidth="7"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M326 174 Q342 166 358 175"
          stroke="#4D2F20"
          strokeWidth="7"
          strokeLinecap="round"
          fill="none"
        />

        <g>
          <circle cx="274" cy="202" r="17" fill="#2B1911" />
          <circle cx="274" cy="204" r="11.5" fill="#4A2B1D" />
          <circle cx="268" cy="195" r="5.6" fill="#FFFFFF" />
          <circle cx="280" cy="209" r="2.4" fill="#FFFFFF" opacity="0.88" />

          <circle cx="342" cy="202" r="17" fill="#2B1911" />
          <circle cx="342" cy="204" r="11.5" fill="#4A2B1D" />
          <circle cx="336" cy="195" r="5.6" fill="#FFFFFF" />
          <circle cx="348" cy="209" r="2.4" fill="#FFFFFF" opacity="0.88" />
        </g>

        <ellipse cx="308" cy="218" rx="10" ry="7.2" fill="#E3A982" opacity="0.72" />
        <ellipse cx="307" cy="215.5" rx="7.2" ry="5" fill="#FBD5B8" />
        <path
          d="M287 240 Q308 256 329 240"
          stroke="#C27858"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
        />

        <g>
          <circle cx="232" cy="148" r="32" fill="url(#hairDeep)" />
          <circle cx="384" cy="148" r="32" fill="url(#hairDeep)" />
          <circle cx="264" cy="108" r="38" fill="url(#hairLight)" />
          <circle cx="314" cy="96" r="44" fill="url(#hairLight)" />
          <circle cx="362" cy="112" r="36" fill="url(#hairDeep)" />
          <circle cx="292" cy="64" r="32" fill="url(#hairLight)" />
          <circle cx="336" cy="68" r="30" fill="url(#hairDeep)" />
          <circle cx="252" cy="134" r="27" fill="url(#hairLight)" />
          <circle cx="294" cy="128" r="30" fill="url(#hairLight)" />
          <circle cx="338" cy="132" r="28" fill="url(#hairDeep)" />
          <circle cx="374" cy="146" r="22" fill="url(#hairDeep)" />
          <ellipse cx="230" cy="176" rx="13" ry="20" fill="url(#hairDeep)" />
          <ellipse cx="386" cy="176" rx="13" ry="20" fill="url(#hairDeep)" />
        </g>

        {/* 5. Coffee Mug with Purple 5-Petal Flower & Steam */}
        <g transform="translate(428, 256)">
          <path
            d="M32 -10 Q24 -26 33 -40 Q42 -52 32 -64"
            stroke="#FFFFFF"
            strokeWidth="7"
            strokeLinecap="round"
            fill="none"
            opacity="0.86"
            className="twiggy-steam"
          />
          <path
            d="M58 22 C76 22 76 54 58 54"
            stroke="#EADCD0"
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="2" y="6" width="62" height="68" rx="16" fill="url(#creamClay)" />
          <ellipse cx="33" cy="9" rx="30" ry="6.5" fill="#EFE2D6" />
          <g transform="translate(33, 42) scale(0.56)">
            <circle cx="0" cy="-14" r="9.5" fill="#A77ADB" />
            <circle cx="13" cy="-4" r="9.5" fill="#A77ADB" />
            <circle cx="8" cy="11" r="9.5" fill="#A77ADB" />
            <circle cx="-8" cy="11" r="9.5" fill="#A77ADB" />
            <circle cx="-13" cy="-4" r="9.5" fill="#A77ADB" />
            <circle cx="0" cy="0" r="6" fill="#FFF8F4" />
          </g>
          <ellipse cx="68" cy="34" rx="17" ry="13" fill="url(#boySkin)" />
          <ellipse cx="66" cy="48" rx="15" ry="10" fill="url(#boyEar)" />
        </g>
      </g>

      {/* 6. Integrated Wooden Desk Surface */}
      <g filter="url(#claySoft)">
        <path d="M0 426 L740 426 L740 530 L0 530 Z" fill="url(#deskSurface)" />
        <rect x="0" y="506" width="740" height="24" fill="url(#deskFrontLip)" />
      </g>

      {/* 7. Silver 3D Clay Laptop */}
      <g filter="url(#claySoft)" transform="translate(210, 344)">
        <ellipse cx="104" cy="126" rx="116" ry="10" fill="#7D5A40" opacity="0.18" />
        <path d="M-18 110 L192 110 L208 124 L-2 124 Z" fill="url(#laptopDeck)" />
        <path
          d="M26 0 L212 0 C222 0 230 8 228 18 L206 112 C204 119 198 123 190 123 L16 123 C8 123 2 118 4 110 L16 13 C17 5 21 0 26 0 Z"
          fill="url(#laptopShell)"
        />
        <g transform="translate(116, 62) scale(0.64)">
          <circle cx="0" cy="-14" r="9.5" fill="#FFFDFB" />
          <circle cx="13" cy="-4" r="9.5" fill="#FFFDFB" />
          <circle cx="8" cy="11" r="9.5" fill="#FFFDFB" />
          <circle cx="-8" cy="11" r="9.5" fill="#FFFDFB" />
          <circle cx="-13" cy="-4" r="9.5" fill="#FFFDFB" />
          <circle cx="0" cy="0" r="6" fill="#E6D8C8" />
        </g>
      </g>

      {/* 8. Left Desk Potted Plant */}
      <g filter="url(#clayGentle)" transform="translate(52, 342)">
        <ellipse
          cx="16"
          cy="36"
          rx="12"
          ry="28"
          transform="rotate(-32 16 36)"
          fill="url(#clayLeaf)"
        />
        <ellipse
          cx="62"
          cy="34"
          rx="12"
          ry="28"
          transform="rotate(28 62 34)"
          fill="url(#clayLeaf)"
        />
        <ellipse
          cx="32"
          cy="22"
          rx="13"
          ry="30"
          transform="rotate(-8 32 22)"
          fill="url(#clayLeaf)"
        />
        <ellipse
          cx="48"
          cy="26"
          rx="11"
          ry="26"
          transform="rotate(12 48 26)"
          fill="url(#clayLeaf)"
        />
        <path
          d="M10 60 L68 60 L61 116 C60 124 52 127 39 127 C26 127 18 124 17 116 Z"
          fill="url(#lavenderPot)"
        />
        <ellipse cx="39" cy="60" rx="29" ry="7" fill="#CBAEEB" />
      </g>

      {/* 9. Right Desk Stacked Books */}
      <g filter="url(#clayGentle)" transform="translate(498, 404)">
        <path d="M0 40 L114 24 L172 44 L58 62 Z" fill="url(#bookPlum)" />
        <path d="M0 40 L58 62 L58 80 L0 58 Z" fill="#9267C2" />
        <path d="M58 62 L172 44 L172 61 L58 80 Z" fill="#FFF8F0" />
        <path d="M12 14 L118 0 L168 18 L62 34 Z" fill="url(#bookMustard)" />
        <path d="M12 14 L62 34 L62 51 L12 31 Z" fill="#D4A641" />
        <path d="M62 34 L168 18 L168 34 L62 51 Z" fill="#FFFDF8" />
      </g>
    </svg>
  );
}
