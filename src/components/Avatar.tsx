import { useState } from 'react';
import { getAvatarOption } from '../lib/assets';
import type { OnlineStatus } from '../shared/types';

interface AvatarProps {
  avatarId: string;
  username: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'fill';
  status?: OnlineStatus;
  showStatusDot?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 rounded-lg text-xs',
  sm: 'w-9 h-9 rounded-xl text-xs',
  md: 'w-11 h-11 rounded-xl text-sm',
  lg: 'w-14 h-14 rounded-2xl text-base',
  xl: 'w-20 h-20 rounded-2xl text-xl',
  fill: 'w-full aspect-square rounded-xl text-base',
};

function EmblemSvg({ id, color }: { id: string; color: string }) {
  if (id === 'crown') {
    return (
      <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
        <path
          d="M9 33L6 16L17 24L24 11L31 24L42 16L39 33H9Z"
          stroke={color}
          strokeWidth="2.5"
          strokeLinejoin="round"
          fill={`${color}22`}
        />
        <rect x="9" y="36" width="30" height="3.5" rx="1.75" fill={color} />
      </svg>
    );
  }
  if (id === 'prism') {
    return (
      <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
        <polygon
          points="24,6 41,24 24,42 7,24"
          stroke={color}
          strokeWidth="2.5"
          fill={`${color}22`}
          strokeLinejoin="round"
        />
        <polygon points="24,15 32,24 24,33 16,24" fill={color} fillOpacity="0.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className="w-3/5 h-3/5" fill="none">
      <polygon
        points="24,6 40,15 40,33 24,42 8,33 8,15"
        stroke={color}
        strokeWidth="2.5"
        fill={`${color}22`}
        strokeLinejoin="round"
      />
      <circle cx="24" cy="24" r="6" fill={color} fillOpacity="0.7" />
    </svg>
  );
}

export function Avatar({
  avatarId,
  username,
  size = 'md',
  status,
  showStatusDot = false,
  className = '',
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const option = getAvatarOption(avatarId);
  const imgFailed = Boolean(option.image && failedSrc === option.image);

  const statusColor =
    status === 'online'
      ? 'bg-emerald-400'
      : status === 'in-match'
        ? 'bg-amber-400'
        : 'bg-zinc-600';

  return (
    <div className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]} ${className}`}>
      <div
        className="w-full h-full overflow-hidden rounded-[inherit] bg-[#0f1117] border border-white/10 flex items-center justify-center"
        aria-label={username}
      >
        {option.image && !imgFailed ? (
          <img
            src={option.image}
            alt={username}
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(option.image ?? null)}
            className="w-full h-full object-cover"
          />
        ) : (
          <EmblemSvg id={option.id} color={option.accent} />
        )}
      </div>
      {showStatusDot && status && (
        <span
          aria-label={status}
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0a0b0f] ${statusColor}`}
        />
      )}
    </div>
  );
}
