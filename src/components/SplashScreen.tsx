import React from 'react';
import { BrandEmblem } from './BrandEmblem';

interface SplashScreenProps {
  onContinue?: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onContinue }) => {
  return (
    <div
      onClick={onContinue}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#070709] px-6 py-14 text-center select-none overflow-hidden"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 80% 55% at 50% 42%, rgba(212,168,58,0.16) 0%, rgba(7,7,9,0.96) 65%, #070709 100%)',
      }}
    >
      <div />
      <div className="flex flex-col items-center">
        <BrandEmblem size="lg" />
        <h1 className="mt-5 text-3xl sm:text-4xl font-bold tracking-tight text-[#F0CB6B]">
          Micro Finance
        </h1>
        <p className="mt-1.5 text-base font-medium text-[#F3E8D0]">
          Collection Manager · தினசரி பேரேடு
        </p>
      </div>

      <div className="w-full max-w-[220px] space-y-3">
        <p className="text-xs tracking-wide text-[#C8BFA8]">
          Loan · Collection · Customers
        </p>
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#A97E1F] via-[#F0CB6B] to-[#D4A83A]" />
        </div>
      </div>
    </div>
  );
};
