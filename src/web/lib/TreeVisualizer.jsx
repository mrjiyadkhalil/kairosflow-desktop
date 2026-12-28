import React from "react";

export const TREE_TYPES = [
  { 
    id: "oak", 
    name: "Oak Tree", 
    emoji: "🌳", 
    recommendedDuration: 25, 
    description: "Classic sturdy focus", 
    color: "#4caf50", 
    colorRgb: "76, 175, 80" 
  },
  { 
    id: "sakura", 
    name: "Sakura Blossom", 
    emoji: "🌸", 
    recommendedDuration: 40, 
    description: "Aesthetic elegant focus", 
    color: "#ffb7c5", 
    colorRgb: "255, 183, 197" 
  },
  { 
    id: "pine", 
    name: "Pine Tree", 
    emoji: "🌲", 
    recommendedDuration: 50, 
    description: "Resilient deep focus", 
    color: "#00796b", 
    colorRgb: "0, 121, 107" 
  },
  { 
    id: "maple", 
    name: "Maple Tree", 
    emoji: "🍁", 
    recommendedDuration: 60, 
    description: "Vibrant intense focus", 
    color: "#e64a19", 
    colorRgb: "230, 74, 25" 
  },
  { 
    id: "bonsai", 
    name: "Bonsai Tree", 
    emoji: "🪴", 
    recommendedDuration: 15, 
    description: "Calm mindful focus", 
    color: "#8bc34a", 
    colorRgb: "139, 195, 74" 
  }
];

export default function TreeVisualizer({ type = "oak", stage = 4, className = "" }) {
  const treeConfig = TREE_TYPES.find(t => t.id === type) || TREE_TYPES[0];

  // Stage 0: Seed in Soil
  if (stage === 0) {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-0 ${className}`}>
        <defs>
          <radialGradient id="seedGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={treeConfig.color} stopOpacity="1" />
            <stop offset="100%" stopColor={treeConfig.color} stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Soil mound */}
        <path d="M20 82 C 40 76, 60 76, 80 82 L 80 88 L 20 88 Z" fill="#4d3326" />
        <ellipse cx="50" cy="80" rx="8" ry="4" fill="#321e14" />
        {/* Glowing Seed */}
        <circle cx="50" cy="78" r="4.5" fill={treeConfig.color} className="animate-seed-glow" />
        <circle cx="50" cy="78" r="8" fill="url(#seedGlow)" opacity="0.6" className="animate-seed-glow" />
      </svg>
    );
  }

  // Stage 1: Sprout
  if (stage === 1) {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-1 ${className}`}>
        {/* Soil mound */}
        <path d="M20 82 C 40 76, 60 76, 80 82 L 80 88 L 20 88 Z" fill="#4d3326" />
        <ellipse cx="50" cy="80" rx="9" ry="4" fill="#321e14" />
        {/* Sprout Stem */}
        <path d="M50 80 Q 47 68 51 60" stroke={treeConfig.color} strokeWidth="3.5" strokeLinecap="round" fill="none" />
        {/* Small leaves */}
        <path d="M51 60 Q 42 58 41 62 Q 46 65 51 60" fill={treeConfig.color} />
        <path d="M51 60 Q 60 56 61 60 Q 56 64 51 60" fill={treeConfig.color} />
      </svg>
    );
  }

  // Stage 2: Sapling
  if (stage === 2) {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-2 ${className}`}>
        {/* Soil mound */}
        <path d="M20 82 C 40 76, 60 76, 80 82 L 80 88 L 20 88 Z" fill="#4d3326" />
        <ellipse cx="50" cy="80" rx="10" ry="4" fill="#321e14" />
        {/* Trunk */}
        <path d="M50 80 L 50 50" stroke="#5d4037" strokeWidth="4.5" strokeLinecap="round" />
        {/* Branch 1 */}
        <path d="M50 66 Q 40 60 38 62" stroke="#5d4037" strokeWidth="3" strokeLinecap="round" fill="none" />
        {/* Branch 2 */}
        <path d="M50 58 Q 60 50 62 52" stroke="#5d4037" strokeWidth="3" strokeLinecap="round" fill="none" />
        {/* Leaf Clusters */}
        <circle cx="38" cy="62" r="6" fill={treeConfig.color} />
        <circle cx="62" cy="52" r="6" fill={treeConfig.color} />
        <circle cx="50" cy="46" r="8" fill={treeConfig.color} />
      </svg>
    );
  }

  // Stage 3: Small/Young Tree
  if (stage === 3) {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-3 ${className}`}>
        {/* Soil mound */}
        <path d="M20 82 C 40 76, 60 76, 80 82 L 80 88 L 20 88 Z" fill="#4d3326" />
        <ellipse cx="50" cy="80" rx="11" ry="4" fill="#321e14" />
        {/* Trunk */}
        <path d="M50 80 L 50 44" stroke="#5d4037" strokeWidth="6" strokeLinecap="round" />
        <path d="M50 60 Q 38 52 32 55" stroke="#5d4037" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        <path d="M50 52 Q 62 42 66 45" stroke="#5d4037" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        {/* Foliage */}
        <circle cx="50" cy="38" r="14" fill={treeConfig.color} />
        <circle cx="32" cy="55" r="9" fill={treeConfig.color} />
        <circle cx="66" cy="45" r="9" fill={treeConfig.color} />
      </svg>
    );
  }

  // Stage 4: Fully Grown trees (custom templates)
  if (type === "oak") {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-4 oak-sway ${className}`}>
        <defs>
          <linearGradient id="oakTrunkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5d4037" />
            <stop offset="100%" stopColor="#3e2723" />
          </linearGradient>
          <linearGradient id="oakCanopyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4caf50" />
            <stop offset="100%" stopColor="#1b5e20" />
          </linearGradient>
          <linearGradient id="oakHighlight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#81c784" />
            <stop offset="100%" stopColor="#2e7d32" />
          </linearGradient>
        </defs>
        <path d="M15 82 C 35 77, 65 77, 85 82 L 85 88 L 15 88 Z" fill="#4d3326" />
        <ellipse cx="50" cy="82" rx="14" ry="4" fill="#321e14" />
        <path d="M46 82 C 48 70, 43 63, 44 54 L 56 54 C 57 63, 52 70, 54 82 Z" fill="url(#oakTrunkGrad)" />
        <circle cx="50" cy="38" r="22" fill="url(#oakCanopyGrad)" />
        <circle cx="32" cy="48" r="16" fill="url(#oakCanopyGrad)" />
        <circle cx="68" cy="48" r="16" fill="url(#oakCanopyGrad)" />
        <circle cx="50" cy="48" r="17" fill="url(#oakHighlight)" />
        <circle cx="43" cy="32" r="12" fill="#81c784" opacity="0.35" />
      </svg>
    );
  }

  if (type === "sakura") {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-4 sakura-sway ${className}`}>
        <defs>
          <linearGradient id="sakuraTrunkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4e3b31" />
            <stop offset="100%" stopColor="#2c1e17" />
          </linearGradient>
          <linearGradient id="sakuraCanopyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffb7c5" />
            <stop offset="100%" stopColor="#f48fb1" />
          </linearGradient>
        </defs>
        <path d="M15 82 C 35 77, 65 77, 85 82 L 85 88 L 15 88 Z" fill="#423027" />
        <ellipse cx="50" cy="82" rx="14" ry="4" fill="#2d1c15" />
        <path d="M46 82 Q 49 66 43 54 Q 48 52 51 54 Q 54 66 54 82 Z" fill="url(#sakuraTrunkGrad)" />
        <path d="M43 54 Q 34 46 32 49 Q 34 52 44 55 Z" fill="url(#sakuraTrunkGrad)" />
        <path d="M51 54 Q 60 44 65 47 Q 62 51 50 56 Z" fill="url(#sakuraTrunkGrad)" />
        <circle cx="48" cy="36" r="20" fill="url(#sakuraCanopyGrad)" opacity="0.95" />
        <circle cx="30" cy="45" r="14" fill="url(#sakuraCanopyGrad)" opacity="0.95" />
        <circle cx="70" cy="43" r="15" fill="url(#sakuraCanopyGrad)" opacity="0.95" />
        <circle cx="58" cy="32" r="16" fill="#ffa4b6" opacity="0.9" />
        <circle cx="40" cy="46" r="13" fill="#ffa4b6" opacity="0.9" />
        <circle cx="32" cy="40" r="3" fill="#f06292" />
        <circle cx="64" cy="36" r="3" fill="#f06292" />
        <circle cx="48" cy="30" r="3.5" fill="#f06292" />
        
        {/* Falling Petals container (actual animation done via CSS) */}
        <g className="sakura-petals" opacity="0.8">
          <path d="M30 60 Q32 63 30 65 Q27 63 30 60" fill="#f48fb1" className="petal-1" />
          <path d="M68 62 Q71 65 69 67 Q66 65 68 62" fill="#ffb7c5" className="petal-2" />
          <path d="M52 70 Q54 73 52 75 Q49 73 52 70" fill="#ff8da1" className="petal-3" />
        </g>
      </svg>
    );
  }

  if (type === "pine") {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-4 pine-sway ${className}`}>
        <defs>
          <linearGradient id="pineTrunkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5d4037" />
            <stop offset="100%" stopColor="#3e2723" />
          </linearGradient>
          <linearGradient id="pineCanopyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00796b" />
            <stop offset="100%" stopColor="#004d40" />
          </linearGradient>
        </defs>
        <path d="M15 82 C 35 77, 65 77, 85 82 L 85 88 L 15 88 Z" fill="#3e2a20" />
        <ellipse cx="50" cy="82" rx="14" ry="4" fill="#2d1c15" />
        <rect x="47" y="52" width="6" height="30" fill="url(#pineTrunkGrad)" rx="2" />
        <polygon points="50 14, 24 48, 76 48" fill="url(#pineCanopyGrad)" />
        <polygon points="50 28, 20 62, 80 62" fill="url(#pineCanopyGrad)" />
        <polygon points="50 42, 16 74, 84 74" fill="url(#pineCanopyGrad)" />
        <polygon points="50 14, 38 45, 62 45" fill="#00897b" opacity="0.35" />
        <polygon points="50 28, 34 58, 66 58" fill="#00897b" opacity="0.35" />
        <polygon points="50 42, 30 70, 70 70" fill="#00897b" opacity="0.35" />
      </svg>
    );
  }

  if (type === "maple") {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-4 maple-sway ${className}`}>
        <defs>
          <linearGradient id="mapleTrunkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5d4037" />
            <stop offset="100%" stopColor="#2e1d18" />
          </linearGradient>
          <linearGradient id="mapleCanopyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e64a19" />
            <stop offset="100%" stopColor="#b71c1c" />
          </linearGradient>
        </defs>
        <path d="M15 82 C 35 77, 65 77, 85 82 L 85 88 L 15 88 Z" fill="#463127" />
        <ellipse cx="50" cy="82" rx="14" ry="4" fill="#321e16" />
        <path d="M46 82 C 48 70, 44 63, 45 54 L 55 54 C 56 63, 52 70, 54 82 Z" fill="url(#mapleTrunkGrad)" />
        <circle cx="50" cy="38" r="20" fill="url(#mapleCanopyGrad)" />
        <circle cx="32" cy="48" r="15" fill="url(#mapleCanopyGrad)" />
        <circle cx="68" cy="48" r="15" fill="url(#mapleCanopyGrad)" />
        <path d="M50 18 L 54 28 L 65 28 L 56 34 L 59 45 L 50 38 L 41 45 L 44 34 L 35 28 L 46 28 Z" fill="#ff7043" opacity="0.85" />
        <circle cx="48" cy="45" r="14" fill="#d84315" opacity="0.9" />
        <path d="M50 32 L 53 39 L 60 39 L 54 43 L 57 50 L 50 45 L 43 50 L 46 43 L 40 39 L 47 39 Z" fill="#ffab91" opacity="0.65" />
      </svg>
    );
  }

  if (type === "bonsai") {
    return (
      <svg viewBox="0 0 100 100" className={`tree-svg stage-4 bonsai-sway ${className}`}>
        <defs>
          <linearGradient id="bonsaiTrunkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4e342e" />
            <stop offset="100%" stopColor="#2d1d1a" />
          </linearGradient>
          <linearGradient id="bonsaiCanopyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#689f38" />
            <stop offset="100%" stopColor="#33691e" />
          </linearGradient>
        </defs>
        {/* Ceramic Pot */}
        <rect x="20" y="78" width="60" height="10" fill="#006064" rx="3.5" />
        <ellipse cx="50" cy="78" rx="28" ry="3.5" fill="#00838f" />
        {/* Dirt in tray */}
        <rect x="23" y="75" width="54" height="4" fill="#3e2723" />
        {/* Gnarled trunk */}
        <path d="M51 75 C 51 68, 60 63, 53 56 C 47 50, 40 48, 41 40 L 46 40 C 45 46, 52 48, 57 54 C 62 60, 56 68, 56 75 Z" fill="url(#bonsaiTrunkGrad)" />
        <path d="M41 40 Q 30 36 26 40 Q 26 43 41 42 Z" fill="url(#bonsaiTrunkGrad)" />
        {/* Foliage Clouds */}
        <ellipse cx="28" cy="38" rx="15" ry="9.5" fill="url(#bonsaiCanopyGrad)" />
        <ellipse cx="48" cy="32" rx="17" ry="10.5" fill="url(#bonsaiCanopyGrad)" />
        <ellipse cx="68" cy="48" rx="13" ry="8.5" fill="url(#bonsaiCanopyGrad)" />
        <ellipse cx="48" cy="32" rx="13" ry="7" fill="#8bc34a" opacity="0.35" />
      </svg>
    );
  }

  // Fallback tree
  return (
    <svg viewBox="0 0 100 100" className={`tree-svg stage-4 ${className}`}>
      <circle cx="50" cy="45" r="20" fill={treeConfig.color} />
      <rect x="47" y="65" width="6" height="20" fill="#5d4037" />
    </svg>
  );
}
