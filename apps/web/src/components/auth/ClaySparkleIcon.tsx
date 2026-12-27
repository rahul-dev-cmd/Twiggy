export function ClaySparkleIcon() {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="inline-block align-middle ml-1.5 -mt-1.5 drop-shadow-[0_4px_8px_rgba(232,175,62,0.38)]"
    >
      <defs>
        <radialGradient id="sparkleGold" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#FFF4B8" />
          <stop offset="45%" stopColor="#FAD25A" />
          <stop offset="100%" stopColor="#E4A22B" />
        </radialGradient>
      </defs>
      <path
        d="M20 3 C21.8 13 27 18.2 37 20 C27 21.8 21.8 27 20 37 C18.2 27 13 21.8 3 20 C13 18.2 18.2 13 20 3 Z"
        fill="url(#sparkleGold)"
      />
      <circle cx="31" cy="9" r="2.6" fill="url(#sparkleGold)" />
    </svg>
  );
}
