import React, { useRef } from 'react';
import {
  Volume2,
  Bell,
  Music,
  Upload,
  Play,
  Pause,
  Trash2,
  Repeat,
  Waves,
  CloudRain,
  Trees,
  Flame,
  Radio,
  Disc,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AMBIENT_SOUNDS, CHIME_SOUNDS } from '../constants';
import { AmbientSoundId } from '../types';

const AMBIENT_ICONS: Record<AmbientSoundId, React.ReactNode> = {
  rain: <CloudRain size={20} />,
  ocean: <Waves size={20} />,
  forest: <Trees size={20} />,
  fireplace: <Flame size={20} />,
  brownNoise: <Radio size={20} />,
  singingBowl: <Disc size={20} />,
};

function formatAudioTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const AudioStudioView: React.FC = () => {
  const {
    settings,
    updateSettings,
    selectAmbientSound,
    previewChime,
    customTracks,
    activeTrackId,
    trackPlaying,
    trackCurrentTime,
    trackDuration,
    importCustomTrack,
    removeCustomTrack,
    selectCustomTrack,
    toggleCustomTrackPlay,
    seekCustomTrack,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (let i = 0; i < files.length; i++) {
      await importCustomTrack(files[i]);
    }
    e.target.value = '';
  };

  const activeTrack = customTracks.find((t) => t.id === activeTrackId) || null;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Audio & Sound Studio</h1>
          <p className="page-subtitle">
            100% offline procedural ambient soundscapes, synthesized chimes, and your own local
            focus tracks.
          </p>
        </div>
      </div>

      {/* Procedural Ambient Sound Engine */}
      <section className="section-block">
        <div className="section-header-row">
          <h2 className="section-title">
            <Volume2 size={16} className="accent-icon" /> Ambient Soundscapes
          </h2>
          <div className="slider-inline">
            <span className="muted-xs">Volume {Math.round(settings.ambientVolume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={settings.ambientVolume}
              onChange={(e) => updateSettings({ ambientVolume: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="sound-grid">
          {AMBIENT_SOUNDS.map((sound) => {
            const isActive = settings.activeAmbientSound === sound.id;
            return (
              <button
                key={sound.id}
                className={`glass-card sound-card ${isActive ? 'active' : ''}`}
                onClick={() => selectAmbientSound(sound.id)}
              >
                <div className="sound-card-icon">{AMBIENT_ICONS[sound.id]}</div>
                <div className="sound-card-info">
                  <div className="sound-card-title">{sound.name}</div>
                  <div className="sound-card-desc">{sound.description}</div>
                </div>
                <span className={`sound-status-dot ${isActive ? 'on' : ''}`} />
              </button>
            );
          })}
        </div>
      </section>

      {/* Synthesized Notification Chimes */}
      <section className="section-block">
        <div className="section-header-row">
          <h2 className="section-title">
            <Bell size={16} className="accent-icon" /> Notification Chimes
          </h2>
          <div className="slider-inline">
            <span className="muted-xs">Volume {Math.round(settings.chimeVolume * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={settings.chimeVolume}
              onChange={(e) => updateSettings({ chimeVolume: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="chime-grid">
          {CHIME_SOUNDS.map((chime) => {
            const selected = settings.selectedChime === chime.id;
            return (
              <div key={chime.id} className={`glass-card chime-card ${selected ? 'active' : ''}`}>
                <button
                  className="chime-select-area"
                  onClick={() => {
                    updateSettings({ selectedChime: chime.id });
                    previewChime(chime.id);
                  }}
                >
                  <div className="chime-name">{chime.name}</div>
                  <div className="chime-desc">{chime.description}</div>
                </button>
                <button
                  className="btn-icon-sm"
                  onClick={() => previewChime(chime.id)}
                  title="Preview chime"
                >
                  <Play size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* My Tracks Custom Local MP3/WAV Audio */}
      <section className="section-block">
        <div className="section-header-row">
          <h2 className="section-title">
            <Music size={16} className="accent-icon" /> My Tracks (Local MP3 / WAV)
          </h2>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/mpeg,audio/wav,audio/mp3,audio/ogg,.mp3,.wav"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileImport}
            />
            <button
              className="btn-primary btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} /> Import Audio
            </button>
          </div>
        </div>

        <div className="glass-card tracks-panel">
          {/* Player Bar */}
          {activeTrack && (
            <div className="track-player-bar">
              <div className="track-player-top">
                <button className="btn-primary btn-icon-circle" onClick={toggleCustomTrackPlay}>
                  {trackPlaying ? <Pause size={16} /> : <Play size={16} />}
                </button>
                <div className="track-now-playing">
                  <div className="track-name">{activeTrack.name}</div>
                  <div className="track-seek-row">
                    <span className="muted-xs">{formatAudioTime(trackCurrentTime)}</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, trackDuration)}
                      step={0.5}
                      value={trackCurrentTime}
                      onChange={(e) => seekCustomTrack(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span className="muted-xs">{formatAudioTime(trackDuration)}</span>
                  </div>
                </div>
                <button
                  className={`btn-icon-sm ${settings.customTrackLoop ? 'accent-btn' : ''}`}
                  onClick={() => updateSettings({ customTrackLoop: !settings.customTrackLoop })}
                  title="Loop track"
                >
                  <Repeat size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Auto-play / Auto-pause / Volume Controls */}
          <div className="track-prefs-row">
            <label className="toggle-inline">
              <input
                type="checkbox"
                checked={settings.customTrackAutoPlay}
                onChange={(e) => updateSettings({ customTrackAutoPlay: e.target.checked })}
              />
              <span>Auto-play on Focus start</span>
            </label>
            <label className="toggle-inline">
              <input
                type="checkbox"
                checked={settings.customTrackAutoPause}
                onChange={(e) => updateSettings({ customTrackAutoPause: e.target.checked })}
              />
              <span>Auto-pause on Break / Pause</span>
            </label>
            <div className="slider-inline">
              <span className="muted-xs">
                Track Vol {Math.round(settings.customTrackVolume * 100)}%
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.customTrackVolume}
                onChange={(e) => updateSettings({ customTrackVolume: Number(e.target.value) })}
              />
            </div>
          </div>

          {/* Saved Tracks List */}
          {customTracks.length === 0 ? (
            <div className="empty-state compact">
              <p>
                No local tracks imported yet. Import MP3 or WAV files — they are stored locally in
                IndexedDB and work 100% offline.
              </p>
            </div>
          ) : (
            <div className="track-list">
              {customTracks.map((track) => {
                const isCurrent = activeTrackId === track.id;
                return (
                  <div key={track.id} className={`track-item ${isCurrent ? 'active' : ''}`}>
                    <button
                      className="track-item-btn"
                      onClick={() =>
                        isCurrent ? toggleCustomTrackPlay() : selectCustomTrack(track.id)
                      }
                    >
                      {isCurrent && trackPlaying ? <Pause size={15} /> : <Play size={15} />}
                      <span className="track-item-name">{track.name}</span>
                      <span className="muted-xs">
                        {(track.size / (1024 * 1024)).toFixed(1)} MB
                      </span>
                    </button>
                    <button
                      className="btn-icon-sm danger-hover"
                      onClick={() => removeCustomTrack(track.id)}
                      title="Remove track"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
