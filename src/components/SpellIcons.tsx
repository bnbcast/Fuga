import React from 'react';
import type { SorcererClass, SpellId } from '../game/types';

interface IconProps {
  className?: string;
}

export const SpellIcon: React.FC<{
  id: SpellId;
  sorcererClass?: SorcererClass;
  className?: string;
}> = ({ id, sorcererClass = 'pyro', className = 'w-6 h-6' }) => {
  if (sorcererClass === 'void') {
    if (id === 'slash') {
      // Lapse: Azure converging gravity vortex
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="#38C8FF" strokeWidth="1.8" strokeDasharray="5 3" />
          <circle cx="12" cy="12" r="4.8" fill="#1D6BFF" stroke="#080A16" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="2.1" fill="#E8FAFF" />
        </svg>
      );
    }
    if (id === 'nova') {
      // Reversal: Red explosive shockwave burst
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.8" stroke="#FF2B4A" strokeWidth="1.6" />
          <path
            d="M12 2.5V6.5M12 17.5V21.5M2.5 12H6.5M17.5 12H21.5"
            stroke="#FF6B7E"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="4.2" fill="#FF2E4C" stroke="#0A060D" strokeWidth="1.2" />
          <circle cx="12" cy="12" r="1.8" fill="#FFF0F2" />
        </svg>
      );
    }
    if (id === 'fuga') {
      // Hollow Purple: Converging Azure + Red into Violet Imaginary Mass
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="8.5" cy="12" r="5.2" fill="#2A8CFF" opacity="0.82" />
          <circle cx="15.5" cy="12" r="5.2" fill="#FF2B52" opacity="0.82" />
          <circle cx="12" cy="12" r="4.8" fill="#9D46FF" stroke="#0B0516" strokeWidth="1.4" />
          <circle cx="12" cy="12" r="2.0" fill="#F8ECFF" />
        </svg>
      );
    }
    // Unlimited Void: Eclipse Black Hole + Photon Ring
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
        <ellipse
          cx="12"
          cy="12"
          rx="10"
          ry="4.2"
          transform="rotate(-22 12 12)"
          stroke="#6ED6FF"
          strokeWidth="1.7"
        />
        <circle cx="12" cy="12" r="5.2" fill="#06040C" stroke="#B678FF" strokeWidth="1.9" />
        <circle cx="12" cy="12" r="3.4" fill="#040308" />
      </svg>
    );
  }

  // Pyromancer of Ash icons
  if (id === 'slash') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
        <path
          d="M4 19C8 18 15 13 20 4C17 11 13 16 6 20L4 19Z"
          fill="#FF6A24"
          stroke="#0A070D"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M7 16C11 14 15 10 19 5"
          stroke="#FFF3D1"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (id === 'nova') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" stroke="#FF4A1C" strokeWidth="1.8" />
        <polygon
          points="12,3 14.5,9.5 21,12 14.5,14.5 12,21 9.5,14.5 3,12 9.5,9.5"
          fill="#FF8A2B"
          stroke="#0A070D"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="2.6" fill="#FFF7DF" />
      </svg>
    );
  }
  if (id === 'fuga') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
        <path
          d="M7 20C5 15 6 10 12 3C18 10 19 15 17 20H7Z"
          fill="#FF3C14"
          stroke="#0A070D"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M9.5 20C8.5 15.5 9.5 11.5 12 7C14.5 11.5 15.5 15.5 14.5 20H9.5Z"
          fill="#FFD15C"
        />
        <path d="M12 10.5L13.5 19.5H10.5L12 10.5Z" fill="#FFFFFF" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M3 7.5H21M5 10.5H19M7.5 10.5V20M16.5 10.5V20M12 7.5V10.5"
        stroke="#FF2B35"
        strokeWidth="2.1"
        strokeLinecap="square"
      />
      <circle cx="12" cy="15.5" r="2.4" fill="#FFF2E2" stroke="#0A070D" strokeWidth="1" />
    </svg>
  );
};

export const MuteIcon: React.FC<IconProps & { muted: boolean }> = ({ muted, className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    <path d="M4 9.5H8.5L14 5V19L8.5 14.5H4V9.5Z" fill="currentColor" />
    {muted ? (
      <path d="M17 9L22 15M22 9L17 15" stroke="#FF4A3D" strokeWidth="2.2" strokeLinecap="round" />
    ) : (
      <path
        d="M17.2 8.5C18.6 9.8 19.4 10.9 19.4 12C19.4 13.1 18.6 14.2 17.2 15.5M19.8 6C21.8 7.8 22.8 9.8 22.8 12C22.8 14.2 21.8 16.2 19.8 18"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    )}
  </svg>
);

export const PauseIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
    <rect x="6" y="5" width="4.2" height="14" rx="1" />
    <rect x="13.8" y="5" width="4.2" height="14" rx="1" />
  </svg>
);

export const RestartIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    <path
      d="M4.5 12A7.5 7.5 0 1 1 6.7 17.3M4.5 12V6.8M4.5 12H9.5"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const CinemaCamIcon: React.FC<IconProps & { active: boolean }> = ({
  active,
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    <path
      d="M3.5 8V5.5H7.5M16.5 5.5H20.5V8M20.5 16V18.5H16.5M7.5 18.5H3.5V16"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="square"
    />
    {active ? (
      <>
        <circle cx="12" cy="12" r="3.4" stroke="#FF7842" strokeWidth="1.8" />
        <path d="M5 17L19 7" stroke="#FFD26A" strokeWidth="1.4" opacity="0.85" />
      </>
    ) : (
      <>
        <line x1="6.5" y1="12" x2="17.5" y2="12" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      </>
    )}
  </svg>
);

export const GraphicsFxIcon: React.FC<IconProps & { high: boolean }> = ({
  high,
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    {high ? (
      <>
        <path
          d="M12 3L14.4 9.6L21 12L14.4 14.4L12 21L9.6 14.4L3 12L9.6 9.6L12 3Z"
          stroke="#FFD26A"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="2.2" fill="#FF7842" />
      </>
    ) : (
      <path
        d="M13 3L5.5 13.2H11.5L10.5 21L18.5 10.8H12.5L13 3Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    )}
  </svg>
);


