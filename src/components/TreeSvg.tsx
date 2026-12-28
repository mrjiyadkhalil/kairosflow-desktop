import React from 'react';
import { TreeTypeId } from '../types';

interface TreeSvgProps {
  type: TreeTypeId;
  /** 0 to 1 progress across 5 growth stages: Seed -> Sprout -> Sapling -> Young -> Full */
  progress: number;
  size?: number;
  className?: string;
}

export function getTreeStageIndex(progress: number): 0 | 1 | 2 | 3 | 4 {
  if (progress < 0.15) return 0; // Seed
  if (progress < 0.35) return 1; // Sprout
  if (progress < 0.62) return 2; // Sapling
  if (progress < 0.88) return 3; // Young Tree
  return 4; // Full Tree
}

export function getTreeStageLabel(progress: number): string {
  const labels = ['Seed', 'Sprout', 'Sapling', 'Young Tree', 'Full Tree'];
  return labels[getTreeStageIndex(progress)];
}

const TREE_COLORS: Record<
  TreeTypeId,
  { trunk: string; primary: string; secondary: string; highlight: string }
> = {
  oak: {
    trunk: '#7c5333',
    primary: '#22c55e',
    secondary: '#16a34a',
    highlight: '#86efac',
  },
  sakura: {
    trunk: '#6b4c3e',
    primary: '#f472b6',
    secondary: '#ec4899',
    highlight: '#fbcfe8',
  },
  pine: {
    trunk: '#6e472b',
    primary: '#10b981',
    secondary: '#047857',
    highlight: '#6ee7b7',
  },
  maple: {
    trunk: '#71472c',
    primary: '#f97316',
    secondary: '#dc2626',
    highlight: '#fdba74',
  },
  bonsai: {
    trunk: '#85583a',
    primary: '#84cc16',
    secondary: '#4d7c0f',
    highlight: '#d9f99d',
  },
};

export const TreeSvg: React.FC<TreeSvgProps> = ({
  type,
  progress,
  size = 120,
  className = '',
}) => {
  const stage = getTreeStageIndex(progress);
  const colors = TREE_COLORS[type] || TREE_COLORS.oak;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={`${type} tree - ${getTreeStageLabel(progress)}`}
    >
      {/* Ground mound / bonsai pot */}
      {type === 'bonsai' ? (
        <g>
          <path d="M36 96 H84 L79 109 H41 Z" fill="#8c5a3c" />
          <rect x="33" y="92" width="54" height="5" rx="2.5" fill="#a8704e" />
          <ellipse cx="60" cy="92" rx="22" ry="3.5" fill="#4b3526" />
        </g>
      ) : (
        <ellipse cx="60" cy="102" rx="34" ry="7" fill="currentColor" opacity="0.14" />
      )}

      {/* Stage 0: Seed */}
      {stage === 0 && (
        <g>
          <ellipse cx="60" cy="96" rx="7" ry="5" fill={colors.trunk} />
          <path
            d="M57 94 C59 91 63 91 64 95"
            stroke={colors.highlight}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.7"
          />
        </g>
      )}

      {/* Stage 1: Sprout */}
      {stage === 1 && (
        <g>
          <path
            d="M60 99 C60 90 60 82 60 76"
            stroke={colors.secondary}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M60 80 C52 75 49 69 54 67 C59 65 61 73 60 80 Z"
            fill={colors.primary}
          />
          <path
            d="M60 77 C68 72 72 67 67 64 C62 62 59 71 60 77 Z"
            fill={colors.highlight}
          />
        </g>
      )}

      {/* Stage 2: Sapling */}
      {stage === 2 && (
        <g>
          <path
            d="M60 100 L60 58"
            stroke={colors.trunk}
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <path
            d="M60 76 L49 67"
            stroke={colors.trunk}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M60 70 L71 62"
            stroke={colors.trunk}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {type === 'pine' ? (
            <>
              <polygon points="60,34 42,64 78,64" fill={colors.primary} />
              <polygon points="60,48 40,76 80,76" fill={colors.secondary} />
            </>
          ) : (
            <>
              <circle cx="60" cy="50" r="14" fill={colors.primary} />
              <circle cx="48" cy="61" r="10" fill={colors.secondary} />
              <circle cx="72" cy="59" r="10" fill={colors.highlight} opacity="0.9" />
            </>
          )}
        </g>
      )}

      {/* Stage 3: Young Tree */}
      {stage === 3 && (
        <g>
          <path
            d={type === 'bonsai' ? 'M60 93 C52 80 68 70 57 52' : 'M60 101 L60 48'}
            stroke={colors.trunk}
            strokeWidth="6.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M60 72 L45 58 M60 66 L76 54"
            stroke={colors.trunk}
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          {type === 'pine' ? (
            <>
              <polygon points="60,22 39,54 81,54" fill={colors.highlight} />
              <polygon points="60,36 34,70 86,70" fill={colors.primary} />
              <polygon points="60,52 30,84 90,84" fill={colors.secondary} />
            </>
          ) : type === 'bonsai' ? (
            <>
              <ellipse cx="44" cy="57" rx="16" ry="9" fill={colors.secondary} />
              <ellipse cx="72" cy="52" rx="17" ry="9" fill={colors.primary} />
              <ellipse cx="58" cy="40" rx="19" ry="10" fill={colors.highlight} />
            </>
          ) : (
            <>
              <circle cx="43" cy="54" r="16" fill={colors.secondary} />
              <circle cx="76" cy="53" r="16" fill={colors.primary} />
              <circle cx="60" cy="39" r="20" fill={colors.primary} />
              <circle cx="54" cy="34" r="10" fill={colors.highlight} opacity="0.55" />
            </>
          )}
        </g>
      )}

      {/* Stage 4: Full Mature Tree */}
      {stage === 4 && (
        <g>
          {type === 'bonsai' ? (
            <>
              <path
                d="M60 93 C48 80 72 68 56 46"
                stroke={colors.trunk}
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M58 70 C47 68 41 64 36 59 M61 60 C72 58 78 54 83 50"
                stroke={colors.trunk}
                strokeWidth="4.2"
                strokeLinecap="round"
                fill="none"
              />
              <ellipse cx="36" cy="54" rx="18" ry="9.5" fill={colors.secondary} />
              <ellipse cx="81" cy="46" rx="19" ry="10" fill={colors.primary} />
              <ellipse cx="57" cy="34" rx="25" ry="12" fill={colors.primary} />
              <ellipse cx="52" cy="30" rx="15" ry="6" fill={colors.highlight} opacity="0.65" />
            </>
          ) : type === 'pine' ? (
            <>
              <rect x="55" y="76" width="10" height="26" rx="3" fill={colors.trunk} />
              <polygon points="60,12 37,44 83,44" fill={colors.highlight} />
              <polygon points="60,26 30,62 90,62" fill={colors.primary} />
              <polygon points="60,42 24,78 96,78" fill={colors.secondary} />
              <polygon points="60,58 22,90 98,90" fill={colors.secondary} opacity="0.92" />
            </>
          ) : (
            <>
              <path
                d="M55 102 C56 86 57 68 57 50 L63 50 C63 68 64 86 66 102 Z"
                fill={colors.trunk}
              />
              <path
                d="M58 70 L40 54 M62 66 L80 51"
                stroke={colors.trunk}
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <circle cx="38" cy="52" r="20" fill={colors.secondary} />
              <circle cx="82" cy="52" r="20" fill={colors.secondary} />
              <circle cx="60" cy="34" r="25" fill={colors.primary} />
              <circle cx="48" cy="46" r="18" fill={colors.primary} />
              <circle cx="72" cy="46" r="18" fill={colors.primary} />
              <circle cx="53" cy="27" r="12" fill={colors.highlight} opacity="0.6" />
              {/* Falling petals / leaves for Sakura & Maple */}
              {(type === 'sakura' || type === 'maple') && (
                <>
                  <circle cx="28" cy="76" r="2.5" fill={colors.highlight} opacity="0.85" />
                  <circle cx="89" cy="72" r="2.2" fill={colors.primary} opacity="0.8" />
                  <circle cx="44" cy="84" r="2" fill={colors.highlight} opacity="0.7" />
                </>
              )}
            </>
          )}
        </g>
      )}
    </svg>
  );
};
