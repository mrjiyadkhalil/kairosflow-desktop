import React, { useMemo, useState } from 'react';
import { Trees, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FOCUS_TREES, FOREST_LEVELS } from '../constants';
import { TreeSvg } from './TreeSvg';
import { getLocalDateKey, getPastDateKeys } from '../utils/dateUtils';
import { TreeTypeId } from '../types';

export const ForestView: React.FC = () => {
  const { settings, updateSettings, sessions, isStrictLocked, showToast } = useApp();
  const [gardenScope, setGardenScope] = useState<'today' | 'week'>('today');

  const completedWorkSessions = useMemo(
    () => sessions.filter((s) => s.mode === 'work' && s.completed),
    [sessions]
  );

  const todayKey = getLocalDateKey();
  const weekKeys = useMemo(() => new Set(getPastDateKeys(7)), []);

  const gardenTrees = useMemo(() => {
    return completedWorkSessions.filter((s) =>
      gardenScope === 'today' ? s.date === todayKey : weekKeys.has(s.date)
    );
  }, [completedWorkSessions, gardenScope, todayKey, weekKeys]);

  const totalTrees = completedWorkSessions.length;
  const currentLevel = useMemo(() => {
    let lv = FOREST_LEVELS[0];
    for (const item of FOREST_LEVELS) {
      if (totalTrees >= item.minTrees) lv = item;
    }
    return lv;
  }, [totalTrees]);

  const nextLevel = FOREST_LEVELS.find((l) => l.level === currentLevel.level + 1) || null;
  const levelProgress = nextLevel
    ? Math.min(
        100,
        Math.round(
          ((totalTrees - currentLevel.minTrees) /
            Math.max(1, nextLevel.minTrees - currentLevel.minTrees)) *
            100
        )
      )
    : 100;

  const handleSelectTree = (id: TreeTypeId, recommendedMinutes: number) => {
    if (isStrictLocked) {
      showToast('Tree selection is locked during Strict Mode.');
      return;
    }
    updateSettings({ selectedTree: id });
    showToast(`Selected ${FOCUS_TREES.find((t) => t.id === id)?.name} (${recommendedMinutes}m)`);
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Focus Forest</h1>
          <p className="page-subtitle">
            Every completed focus session plants a living tree in your zen garden.
          </p>
        </div>
        <div className="forest-level-badge glass-card">
          <Trees size={18} className="accent-icon" />
          <div>
            <div className="level-title">
              Level {currentLevel.level} · {currentLevel.name}
            </div>
            <div className="level-sub">
              {totalTrees} trees grown
              {nextLevel ? ` · ${nextLevel.minTrees - totalTrees} to ${nextLevel.name}` : ' · Max Level'}
            </div>
          </div>
        </div>
      </div>

      {/* Forest Level Progress Bar */}
      <div className="glass-card progress-banner">
        <div className="progress-banner-top">
          <span>Forest Progression</span>
          <span>{levelProgress}%</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${levelProgress}%` }} />
        </div>
      </div>

      {/* Selectable Tree Species */}
      <section className="section-block">
        <h2 className="section-title">Choose Your Tree</h2>
        <div className="tree-selector-grid">
          {FOCUS_TREES.map((tree) => {
            const selected = settings.selectedTree === tree.id;
            return (
              <button
                key={tree.id}
                className={`glass-card tree-option-card ${selected ? 'selected' : ''}`}
                onClick={() => handleSelectTree(tree.id, tree.recommendedMinutes)}
              >
                <TreeSvg type={tree.id} progress={1} size={86} />
                <div className="tree-option-name">{tree.name}</div>
                <div className="tree-option-mins">{tree.recommendedMinutes} min</div>
                <div className="tree-option-tagline">{tree.tagline}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Focus Garden (Today & This Week) */}
      <section className="section-block">
        <div className="section-header-row">
          <h2 className="section-title">Focus Garden</h2>
          <div className="segmented-control">
            <button
              className={gardenScope === 'today' ? 'active' : ''}
              onClick={() => setGardenScope('today')}
            >
              Today
            </button>
            <button
              className={gardenScope === 'week' ? 'active' : ''}
              onClick={() => setGardenScope('week')}
            >
              This Week
            </button>
          </div>
        </div>

        <div className="glass-card garden-grid-card">
          {gardenTrees.length === 0 ? (
            <div className="empty-state">
              <Sparkles size={28} className="accent-icon" />
              <p>
                No trees planted {gardenScope === 'today' ? 'today' : 'this week'} yet. Complete a
                focus session to grow your first tree!
              </p>
            </div>
          ) : (
            <div className="garden-trees-grid">
              {gardenTrees.map((s) => (
                <div key={s.id} className="garden-tree-tile" title={`${s.actualMinutes}m · ${s.date}`}>
                  <TreeSvg type={s.treeType || 'oak'} progress={1} size={68} />
                  <span className="garden-tree-label">{s.actualMinutes}m</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
