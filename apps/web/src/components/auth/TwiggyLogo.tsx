export function TwiggyLogo() {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="36"
        height="36"
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="drop-shadow-[0_4px_8px_rgba(167,122,219,0.35)]"
      >
        <defs>
          <radialGradient id="twiggyPetal" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#DEC9F7" />
            <stop offset="52%" stopColor="#A77ADB" />
            <stop offset="100%" stopColor="#7F53BA" />
          </radialGradient>
          <radialGradient id="twiggyCenter" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="62%" stopColor="#F2EAFB" />
            <stop offset="100%" stopColor="#CBB5E8" />
          </radialGradient>
        </defs>
        <circle cx="24" cy="11" r="7.7" fill="url(#twiggyPetal)" />
        <circle cx="35.3" cy="17.5" r="7.7" fill="url(#twiggyPetal)" />
        <circle cx="35.3" cy="30.5" r="7.7" fill="url(#twiggyPetal)" />
        <circle cx="24" cy="37" r="7.7" fill="url(#twiggyPetal)" />
        <circle cx="12.7" cy="30.5" r="7.7" fill="url(#twiggyPetal)" />
        <circle cx="12.7" cy="17.5" r="7.7" fill="url(#twiggyPetal)" />
        <circle cx="24" cy="24" r="6.8" fill="#683FA1" opacity="0.22" />
        <circle cx="24" cy="23.5" r="5.6" fill="url(#twiggyCenter)" />
      </svg>
      <span className="text-[22px] font-extrabold tracking-tight text-[#37304F]">Twiggy</span>
    </div>
  );
}
