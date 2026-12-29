import React from 'react';

interface SoftwareLogoProps {
  variant?: 'header' | 'login';
}

export const SoftwareLogo: React.FC<SoftwareLogoProps> = ({ variant = 'header' }) => {
  if (variant === 'login') {
    return (
      <div className="flex flex-col items-center gap-2.5">
        <img
          src="/assets/aistudio/IDAI_STORES_43_Logo__removed__background__793919d5.png"
          alt="IDAI STORES 43"
          className="w-28 h-28 object-contain drop-shadow-xs"
        />
        <div className="text-center">
          <h1 className="text-lg font-bold tracking-tight text-slate-900">
            IDAI STORES 43
          </h1>
          <p className="text-[11px] font-semibold text-[#5f7f35] tracking-wide mt-0.5">
            Purpose Is More Important Than Need
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2 whitespace-nowrap shrink-0 select-none"
      title="IDAI STORES 43"
    >
      <img
        src="/assets/aistudio/IDAI_STORES_43_Logo__removed__background__793919d5.png"
        alt="IDAI STORES 43"
        className="w-8 h-8 object-contain shrink-0 drop-shadow-xs"
      />
      <div className="leading-tight">
        <span className="font-bold tracking-wide text-white text-sm font-[var(--font-display)] block">
          IDAI STORES 43
        </span>
      </div>
    </div>
  );
};
