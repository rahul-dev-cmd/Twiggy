import type { ReactNode } from 'react';
import { BackgroundRoomLayer, CozyBoyHeroIllustration } from './AuthIllustration';
import { ClaySparkleIcon } from './ClaySparkleIcon';
import { TwiggyLogo } from './TwiggyLogo';

export interface AuthLayoutProps {
  heading: string;
  description: ReactNode;
  animationKey: string;
  children: ReactNode;
}

export function AuthLayout({ heading, description, animationKey, children }: AuthLayoutProps) {
  return (
    <div className="flex flex-col sm:flex-row w-full min-h-[100dvh] sm:h-[100dvh] sm:max-h-[960px] bg-[#FFF8F4] text-[#37304F] overflow-x-hidden sm:overflow-hidden font-sans">
      {/* Left section (55.5%): branding, welcome & 3D clay hero scene */}
      <section className="w-full sm:w-[55.5%] relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#FFF8F4] via-[#FDF3EC] to-[#F7E8DE]">
        <BackgroundRoomLayer />

        {/* Full-width wooden desk layer flush to bottom edge */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[19%] pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, #F9DFC2 0%, #ECC69E 55%, #DCAD81 82%, #CE9E71 100%)',
          }}
        />

        <div className="relative z-20 px-7 sm:px-9 pt-6 sm:pt-7 pb-0 max-w-full sm:max-w-[66%]">
          <header>
            <TwiggyLogo />
          </header>

          <div key={`left-${animationKey}`} className="twiggy-fade mt-5 sm:mt-6">
            <h1 className="text-[32px] md:text-[38px] lg:text-[42px] font-extrabold tracking-tight text-[#37304F] leading-[1.1]">
              {heading}
              <ClaySparkleIcon />
            </h1>
            <p className="mt-2.5 text-[15px] md:text-[16px] font-semibold text-[#4E4663] leading-[1.45]">
              {description}
            </p>
          </div>
        </div>

        {/* Zero vertical gap between welcome text and clay boy illustration */}
        <div className="relative z-10 flex-1 min-h-0 w-full flex items-end -mt-3 sm:-mt-5">
          <CozyBoyHeroIllustration />
        </div>
      </section>

      {/* Right section (44.5%): floating white auth card */}
      <main className="w-full sm:w-[44.5%] sm:h-full sm:py-3.5 sm:pr-5 sm:pl-2 flex items-center justify-center relative z-30">
        <div className="w-full sm:h-full bg-[#FFFFFF] rounded-t-[28px] sm:rounded-[28px] shadow-[-12px_8px_40px_rgba(92,70,122,0.09)] border border-[#F2EBF8]/80 flex flex-col px-6 sm:px-9 lg:px-12 py-4 sm:py-5 sm:overflow-y-auto">
          <div
            key={`card-${animationKey}`}
            className="twiggy-fade w-full max-w-[390px] mx-auto my-auto"
          >
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
