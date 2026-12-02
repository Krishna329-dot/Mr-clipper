import { useEffect, useRef, useState } from 'react';
import {
  approveClip,
  autoDraftClipMetadata,
  clearUserKey,
  getApiBase,
  getBillingStatus,
  getClipById,
  getClips,
  getHealth,
  getKeysStatus,
  getStats,
  getStreams,
  resolveMediaUrl,
  saveUserKeys,
  scheduleClip,
  startClipJob,
  stopClipJob,
  subscribeJobEvents,
  updateClipMetadata,
  vetoClip,
} from '../api';
import {
  removeUserAvatar,
  updateUserProfile,
  uploadUserAvatar,
} from '../auth';
import AreaChart from './AreaChart';
import RightPanel from './RightPanel';
import Sidebar from './Sidebar';
import StatCards from './StatCards';

const GLOW_STRIP_URL =
  'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/e0e14572-12e1-4c08-b471-a21521844945.png';

const VIEW_LABELS = {
  overview: 'Overview',
  streams: 'Stream Discovery',
  highlights: 'Highlights',
  clips: 'Clips',
  scheduler: 'Scheduler',
  profile: 'Profile',
  settings: 'Settings',
};

export default function Dashboard({
  activeView,
  onSelectView,
  fullPage = false,
  onBackHome,
  user = null,
  onUserUpdated,
  onLogout,
  onOpenLogin,
  onOpenPlans,
}) {
  const [health, setHealth] = useState(null);
  const [backendOnline, setBackendOnline] = useState(false);

  // Overview stats
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState('');

  // Shared capture preset config
  const [config, setConfig] = useState({
    layout: 'fill',
    spoken_language: 'auto',
    moment_source: 'chat',
    mode: 'dry-run',
    clip_len: 30,
    lead_in: 6,
    top: 2,
  });

  // Stream Discovery & Clip Job state
  const [query, setQuery] = useState('GTA 6');
  const [limit, setLimit] = useState(25);
  const [streams, setStreams] = useState([]);
  const [streamsLoading, setStreamsLoading] = useState(false);
  const [streamsError, setStreamsError] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [gameplayConfirmed, setGameplayConfirmed] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [activeJobId, setActiveJobId] = useState(null);
  const [jobStatus, setJobStatus] = useState('idle');
  const [jobEvents, setJobEvents] = useState([]);
  const [jobError, setJobError] = useState('');
  const unsubEventsRef = useRef(null);

  // Clips state
  const [clips, setClips] = useState([]);
  const [clipsLoading, setClipsLoading] = useState(true);
  const [clipsError, setClipsError] = useState('');
  const [selectedClip, setSelectedClip] = useState(null);
  const [clipDetailLoading, setClipDetailLoading] = useState(false);
  const [clipActionMsg, setClipActionMsg] = useState('');
  const [metaTitle, setMetaTitle] = useState('');
  const [metaYtDesc, setMetaYtDesc] = useState('');
  const [metaIgCap, setMetaIgCap] = useState('');
  const [metaHashtags, setMetaHashtags] = useState('');
  const [metaBusy, setMetaBusy] = useState(false);

  // Scheduler state
  const [schedClipId, setSchedClipId] = useState('');
  const [scheduledFor, setScheduledFor] = useState('2026-11-29T18:30:00+05:30');
  const [schedMessage, setSchedMessage] = useState('');
  const [schedError, setSchedError] = useState('');
  const [schedBusy, setSchedBusy] = useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);

  // Pro modal
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);

  // User API keys (saved server-side per signed-in user)
  const [keysStatus, setKeysStatus] = useState(null);
  const [ytKeyInput, setYtKeyInput] = useState('');
  const [znKeyInput, setZnKeyInput] = useState('');
  const [ytAccInput, setYtAccInput] = useState('');
  const [igAccInput, setIgAccInput] = useState('');
  const [showYtKey, setShowYtKey] = useState(false);
  const [showZnKey, setShowZnKey] = useState(false);
  const [keysBusy, setKeysBusy] = useState(false);
  const [keysMsg, setKeysMsg] = useState('');
  const [keysError, setKeysError] = useState('');
  const [subscription, setSubscription] = useState(null);
  const [keyGuideTab, setKeyGuideTab] = useState(null); // null | 'youtube' | 'zernio'

  // Profile edit state
  const [profName, setProfName] = useState(user?.name || '');
  const [profHandle, setProfHandle] = useState(user?.handle || '');
  const [profBio, setProfBio] = useState(user?.bio || '');
  const [profBusy, setProfBusy] = useState(false);
  const [profMsg, setProfMsg] = useState('');
  const [profError, setProfError] = useState('');
  const avatarInputRef = useRef(null);

  useEffect(() => {
    setProfName(user?.name || '');
    setProfHandle(user?.handle || '');
    setProfBio(user?.bio || '');
  }, [user]);

  const loadKeysStatus = async () => {
    if (!user) {
      setKeysStatus(null);
      setSubscription(null);
      return;
    }
    try {
      const data = await getKeysStatus();
      setKeysStatus(data);
    } catch {
      setKeysStatus(null);
    }
    try {
      const billing = await getBillingStatus();
      setSubscription(billing?.subscription || null);
    } catch {
      setSubscription(null);
    }
  };

  const loadHealth = async () => {
    try {
      const data = await getHealth();
      setHealth(data);
      setBackendOnline(Boolean(data?.ok));
    } catch {
      setHealth(null);
      setBackendOnline(false);
    }
  };

  const loadStats = async () => {
    if (!user) {
      setStats({
        clips: 0,
        streams_scanned: 0,
        scheduled: 0,
        avg_score: 0,
        deltas: {
          clips: 'Sign in',
          streams_scanned: 'Sign in',
          scheduled: 'Sign in',
          avg_score: 'Sign in',
        },
        daily: [],
      });
      setStatsLoading(false);
      setStatsError('');
      return;
    }
    setStatsLoading(true);
    setStatsError('');
    try {
      const data = await getStats();
      setStats(data);
      setBackendOnline(true);
    } catch (err) {
      setStatsError(err.message || 'Failed to load stats');
    } finally {
      setStatsLoading(false);
    }
  };

  const loadStreams = async (searchQuery = query, maxLimit = limit) => {
    if (!user) {
      setStreams([]);
      setStreamsLoading(false);
      setStreamsError('Log in to search live GTA streams.');
      return;
    }
    setStreamsLoading(true);
    setStreamsError('');
    try {
      const data = await getStreams(searchQuery, maxLimit);
      setStreams(Array.isArray(data) ? data : []);
    } catch (err) {
      setStreams([]);
      setStreamsError(err.message || 'Stream search failed');
    } finally {
      setStreamsLoading(false);
    }
  };

  const syncMetadataForm = (clip) => {
    setMetaTitle(clip?.raw_title || '');
    setMetaYtDesc(clip?.youtube_description || '');
    setMetaIgCap(clip?.instagram_caption || '');
    setMetaHashtags((clip?.hashtags || []).join(', '));
  };

  const loadClips = async () => {
    if (!user) {
      setClips([]);
      setSelectedClip(null);
      syncMetadataForm(null);
      setClipsLoading(false);
      setClipsError('Log in to view rendered clips.');
      return;
    }
    setClipsLoading(true);
    setClipsError('');
    try {
      const list = await getClips();
      const safeList = Array.isArray(list) ? list : [];
      setClips(safeList);
      if (safeList.length) {
        setSchedClipId((prev) => {
          if (prev && safeList.some((c) => c.id === prev)) return prev;
          const publishable = safeList.find((c) => !c.test && c.approved) || safeList[0];
          return publishable ? publishable.id : '';
        });
        const targetId = selectedClip?.id && safeList.some((c) => c.id === selectedClip.id)
          ? selectedClip.id
          : safeList[0].id;
        const detail = await getClipById(targetId);
        setSelectedClip(detail);
        syncMetadataForm(detail);
      } else {
        setSelectedClip(null);
        syncMetadataForm(null);
      }
    } catch (err) {
      setClipsError(err.message || 'Could not load clips');
    } finally {
      setClipsLoading(false);
    }
  };

  const refreshAll = () => {
    loadHealth();
    loadStats();
    loadClips();
    loadKeysStatus();
  };

  useEffect(() => {
    refreshAll();
    loadStreams('GTA 6', 25);
    return () => {
      if (unsubEventsRef.current) unsubEventsRef.current();
    };
  }, [user?.id]);

  const updateConfig = (patch) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    loadStreams(query, limit);
  };

  const attachToJob = (jobId, initialMessage) => {
    setActiveJobId(jobId);
    setJobStatus('running');
    setJobEvents([{ status: 'started', message: initialMessage || `Job ${jobId} started.` }]);
    if (unsubEventsRef.current) unsubEventsRef.current();
    unsubEventsRef.current = subscribeJobEvents(
      jobId,
      (ev) => {
        setJobStatus(ev.status || 'running');
        setJobEvents((prev) => [...prev, ev]);
        if ((ev.clips && ev.clips.length) || ev.status === 'completed') {
          loadClips();
          loadStats();
        }
      },
      () => {
        setJobError('Event stream closed.');
      }
    );
  };

  const handleStartJob = async () => {
    if (!gameplayConfirmed || !rightsConfirmed || !targetUrl.trim()) return;
    setJobError('');
    setJobEvents([]);
    setJobStatus('starting');
    try {
      const res = await startClipJob({
        url: targetUrl.trim(),
        layout: config.layout,
        moment_source: config.moment_source,
        spoken_language: config.spoken_language,
        clip_len: Number(config.clip_len),
        lead_in: Number(config.lead_in),
        top: Number(config.top),
        gameplay_confirmed: gameplayConfirmed,
        rights_confirmed: rightsConfirmed,
      });
      attachToJob(res.job_id);
    } catch (err) {
      const msg = err.message || 'Could not start clip job';
      const busyMatch = msg.match(/job\s+(job-[a-zA-Z0-9_-]+)/i);
      if (busyMatch) {
        attachToJob(busyMatch[1], `Attached to running job ${busyMatch[1]}.`);
        setJobError(msg);
      } else {
        setJobStatus('error');
        setJobError(msg);
      }
    }
  };

  const handleStopJob = async () => {
    if (!activeJobId) return;
    try {
      await stopClipJob(activeJobId);
      setJobStatus('stopping');
    } catch (err) {
      setJobError(err.message || 'Failed to stop job');
    }
  };

  const handleSelectClip = async (clipId) => {
    setClipDetailLoading(true);
    setClipActionMsg('');
    try {
      const detail = await getClipById(clipId);
      setSelectedClip(detail);
      syncMetadataForm(detail);
    } catch (err) {
      setClipActionMsg(err.message || 'Failed to load clip details');
    } finally {
      setClipDetailLoading(false);
    }
  };

  const handleSaveMetadata = async (event) => {
    event.preventDefault();
    if (!selectedClip) return;
    setMetaBusy(true);
    setClipActionMsg('');
    try {
      const tags = metaHashtags
        .split(/[,\s]+/)
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
      const updated = await updateClipMetadata(selectedClip.id, {
        title: metaTitle,
        youtube_description: metaYtDesc,
        instagram_caption: metaIgCap,
        hashtags: tags,
      });
      setSelectedClip(updated);
      syncMetadataForm(updated);
      setClipActionMsg('Metadata saved.');
      loadClips();
    } catch (err) {
      setClipActionMsg(err.message || 'Could not save metadata');
    } finally {
      setMetaBusy(false);
    }
  };

  const handleAutoFillMetadata = async (clipId) => {
    setMetaBusy(true);
    setClipActionMsg('');
    setSchedError('');
    try {
      const updated = await autoDraftClipMetadata(clipId);
      if (selectedClip?.id === clipId) {
        setSelectedClip(updated);
        syncMetadataForm(updated);
      }
      setClipActionMsg('Metadata drafted from clip transcript & source.');
      setSchedMessage('Metadata drafted from clip! Ready for dry-run or scheduling.');
      loadClips();
    } catch (err) {
      setClipActionMsg(err.message || 'Could not draft metadata');
      setSchedError(err.message || 'Could not draft metadata');
    } finally {
      setMetaBusy(false);
    }
  };

  const handleApproveClip = async (clipId) => {
    try {
      const updated = await approveClip(clipId);
      setSelectedClip(updated);
      setClipActionMsg('Clip marked as approved.');
      loadClips();
      loadStats();
    } catch (err) {
      setClipActionMsg(err.message || 'Could not approve clip');
    }
  };

  const handleVetoClip = async (clipId) => {
    try {
      const updated = await vetoClip(clipId, 'Flagged during manual dashboard inspection');
      setSelectedClip(updated);
      setClipActionMsg('Clip vetoed (.bad written).');
      loadClips();
      loadStats();
    } catch (err) {
      setClipActionMsg(err.message || 'Could not veto clip');
    }
  };

  const runSchedule = async (publish) => {
    setSchedBusy(true);
    setSchedMessage('');
    setSchedError('');
    try {
      const data = await scheduleClip({
        clip_id: schedClipId,
        scheduled_for: scheduledFor,
        publish,
      });
      setSchedMessage(
        data.message ||
          (publish
            ? `Scheduled post ${data.zernio_post_id || ''} for ${scheduledFor}.`
            : `Dry-run passed for ${schedClipId}.`)
      );
      if (publish) {
        loadClips();
        loadStats();
      }
    } catch (err) {
      setSchedError(err.message || 'Scheduling failed');
    } finally {
      setSchedBusy(false);
      setConfirmPublishOpen(false);
    }
  };

  const handleSaveKeys = async (event) => {
    event.preventDefault();
    setKeysBusy(true);
    setKeysMsg('');
    setKeysError('');
    try {
      const payload = {};
      if (ytKeyInput.trim()) payload.youtube_api_key = ytKeyInput.trim();
      if (znKeyInput.trim()) payload.zernio_api_key = znKeyInput.trim();
      if (ytAccInput.trim()) payload.youtube_account_id = ytAccInput.trim();
      if (igAccInput.trim()) payload.instagram_account_id = igAccInput.trim();

      const updated = await saveUserKeys(payload);
      setKeysStatus(updated);
      setYtKeyInput('');
      setZnKeyInput('');
      setYtAccInput('');
      setIgAccInput('');
      setKeysMsg('Keys encrypted and saved securely on server.');
      loadHealth();
      if (payload.youtube_api_key) loadStreams(query, limit);
    } catch (err) {
      setKeysError(err.message || 'Could not save keys.');
    } finally {
      setKeysBusy(false);
    }
  };

  const handleClearKey = async (field) => {
    setKeysBusy(true);
    setKeysMsg('');
    setKeysError('');
    try {
      const updated = await clearUserKey(field);
      setKeysStatus(updated);
      if (field === 'youtube_account_id') setYtAccInput('');
      if (field === 'instagram_account_id') setIgAccInput('');
      setKeysMsg('Key cleared.');
      loadHealth();
    } catch (err) {
      setKeysError(err.message || 'Could not clear key.');
    } finally {
      setKeysBusy(false);
    }
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setProfBusy(true);
    setProfMsg('');
    setProfError('');
    try {
      const res = await updateUserProfile({
        name: profName,
        handle: profHandle,
        bio: profBio,
      });
      if (res?.user && onUserUpdated) {
        onUserUpdated(res.user);
      }
      setProfMsg('Profile updated.');
    } catch (err) {
      setProfError(err.message || 'Could not update profile.');
    } finally {
      setProfBusy(false);
    }
  };

  const handleAvatarFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setProfMsg('');
    setProfError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProfError('Please choose a PNG, JPG, or WEBP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setProfError('Profile picture must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setProfBusy(true);
      try {
        const res = await uploadUserAvatar(String(reader.result || ''));
        if (res?.user && onUserUpdated) {
          onUserUpdated(res.user);
        }
        setProfMsg('Profile photo updated.');
      } catch (err) {
        setProfError(err.message || 'Could not upload profile photo.');
      } finally {
        setProfBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = async () => {
    setProfBusy(true);
    setProfMsg('');
    setProfError('');
    try {
      const res = await removeUserAvatar();
      if (res?.user && onUserUpdated) {
        onUserUpdated(res.user);
      }
      setProfMsg('Profile photo removed.');
    } catch (err) {
      setProfError(err.message || 'Could not remove photo.');
    } finally {
      setProfBusy(false);
    }
  };

  const canStartClipping =
    Boolean(targetUrl.trim()) && gameplayConfirmed && rightsConfirmed && jobStatus !== 'running';

  const selectedSchedClip = clips.find((c) => c.id === schedClipId);

  return (
    <div className="dashboard-anchor" id="dashboard">
      <img
        src={GLOW_STRIP_URL}
        alt=""
        className="dashboard-glow-strip"
        aria-hidden="true"
      />

      <section className="dashboard-panel" aria-label="Mr Clipper control dashboard">
        <div className="dash-topbar">
          <div className="dash-topbar-left">
            <div className="dash-window-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span className="dash-view-crumb">
              Mr Clipper / <strong>{VIEW_LABELS[activeView] || 'Overview'}</strong>
            </span>
            <span
              className={`status-tag ${backendOnline ? 'is-green' : 'is-red'}`}
              title={`API: ${getApiBase()}`}
            >
              {backendOnline ? 'Live Backend' : 'Backend Offline'}
            </span>
          </div>

          <div className="dash-topbar-right">
            {fullPage ? (
              <button
                type="button"
                className="dash-page-link"
                onClick={onBackHome}
              >
                ← Back to Home
              </button>
            ) : (
              <a
                href={`/dashboard?view=${activeView}`}
                target="_blank"
                rel="noopener noreferrer"
                className="dash-page-link"
                title="Open this dashboard view in a separate page"
              >
                Open in New Page ↗
              </a>
            )}
            <button
              type="button"
              className="dash-icon-btn"
              title="Refresh workspace data"
              aria-label="Refresh workspace data"
              onClick={refreshAll}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
            </button>
            <button
              type="button"
              className="dash-icon-btn"
              title="Open settings"
              aria-label="Open settings"
              onClick={() => onSelectView('settings')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            <button
              type="button"
              className="user-chip user-chip-btn"
              title="Edit profile"
              onClick={() => onSelectView('profile')}
            >
              {user?.avatar_url ? (
                <img src={resolveMediaUrl(user.avatar_url)} alt="" className="user-avatar-img" />
              ) : (
                <span className="user-avatar">
                  {(user?.name || 'MC').slice(0, 2).toUpperCase()}
                </span>
              )}
              <span>{user?.name || 'Creator Runner'}</span>
              {subscription?.is_pro && <span className="status-tag is-violet">PRO</span>}
            </button>
            {user && onLogout ? (
              <button
                type="button"
                className="dash-page-link"
                onClick={onLogout}
              >
                Log out
              </button>
            ) : (
              onOpenLogin && (
                <button
                  type="button"
                  className="dash-page-link"
                  onClick={onOpenLogin}
                >
                  Log in
                </button>
              )
            )}
          </div>
        </div>

        <div className="dash-body">
          <Sidebar
            activeView={activeView}
            onSelectView={onSelectView}
            isPro={Boolean(subscription?.is_pro)}
            onUpgrade={() => (onOpenPlans ? onOpenPlans() : setUpgradeModalOpen(true))}
          />

          <div className="dash-main">
            {activeView === 'overview' && (
              <>
                <StatCards
                  stats={stats}
                  loading={statsLoading}
                  error={statsError}
                  onRetry={loadStats}
                />
                <div className="overview-bottom-grid">
                  <AreaChart
                    daily={stats?.daily || []}
                    loading={statsLoading}
                    error={statsError}
                  />
                  <RightPanel config={config} onUpdateConfig={updateConfig} />
                </div>
              </>
            )}

            {activeView === 'streams' && (
              <div className="two-col-view">
                <div className="dash-card">
                  <div className="card-head">
                    <h3>Live Stream Discovery</h3>
                    <span className="card-sub">Search order ≠ live viewer count</span>
                  </div>

                  <form className="search-form" onSubmit={handleSearchSubmit} style={{ marginBottom: 10 }}>
                    <input
                      type="text"
                      className="dark-input"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search live query (e.g. GTA 6)"
                      aria-label="Stream search query"
                    />
                    <select
                      className="dark-select"
                      value={limit}
                      onChange={(e) => setLimit(Number(e.target.value))}
                      aria-label="Maximum stream results"
                    >
                      <option value={10}>Max 10</option>
                      <option value={25}>Max 25</option>
                      <option value={50}>Max 50</option>
                    </select>
                    <button type="submit" className="btn-violet btn-small">
                      Search
                    </button>
                  </form>

                  {streamsLoading ? (
                    <div className="state-box">Searching live streams…</div>
                  ) : streamsError ? (
                    <div className="state-box is-error">
                      {streamsError}
                      <div className="action-row" style={{ justifyContent: 'center', marginTop: 10 }}>
                        <button
                          type="button"
                          className="btn-dark btn-small"
                          onClick={() => loadStreams(query, limit)}
                        >
                          Retry Search
                        </button>
                        <button
                          type="button"
                          className="dash-page-link"
                          onClick={() => setKeyGuideTab('youtube')}
                        >
                          How to get YouTube Key?
                        </button>
                      </div>
                    </div>
                  ) : streams.length === 0 ? (
                    <div className="state-box">No live streams matched &ldquo;{query}&rdquo;.</div>
                  ) : (
                    <div className="list-stack">
                      {streams.map((stream) => (
                        <button
                          key={stream.url}
                          type="button"
                          className={`list-item-card${targetUrl === stream.url ? ' is-selected' : ''}`}
                          onClick={() => {
                            setTargetUrl(stream.url);
                            setGameplayConfirmed(false);
                          }}
                        >
                          <div className="item-title">{stream.title}</div>
                          <div className="item-meta">
                            <span>{stream.channel}</span>
                            <span>·</span>
                            <span>{stream.rank_signal}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="card-head" style={{ marginBottom: 2 }}>
                    <h3>Start Clip Job</h3>
                    <span className={`status-tag ${jobStatus === 'running' ? 'is-violet' : 'is-muted'}`}>
                      {jobStatus}
                    </span>
                  </div>

                  <div className="field-group">
                    <label htmlFor="stream-url-input">Live YouTube URL or local .mp4 path (--test)</label>
                    <input
                      id="stream-url-input"
                      type="text"
                      className="dark-input"
                      value={targetUrl}
                      onChange={(e) => setTargetUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=... or C:\videos\gameplay.mp4"
                    />
                  </div>

                  <div className="form-grid">
                    <div className="field-group">
                      <label htmlFor="clip-len-input">Clip len (s)</label>
                      <input
                        id="clip-len-input"
                        type="number"
                        min={10}
                        max={60}
                        className="dark-input"
                        value={config.clip_len}
                        onChange={(e) => updateConfig({ clip_len: e.target.value })}
                      />
                    </div>
                    <div className="field-group">
                      <label htmlFor="lead-in-input">Lead-in (s)</label>
                      <input
                        id="lead-in-input"
                        type="number"
                        min={0}
                        max={15}
                        className="dark-input"
                        value={config.lead_in}
                        onChange={(e) => updateConfig({ lead_in: e.target.value })}
                      />
                    </div>
                    <div className="field-group">
                      <label htmlFor="top-input">Top / chunk</label>
                      <input
                        id="top-input"
                        type="number"
                        min={1}
                        max={5}
                        className="dark-input"
                        value={config.top}
                        onChange={(e) => updateConfig({ top: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="rights-box">
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={gameplayConfirmed}
                        onChange={(e) => setGameplayConfirmed(e.target.checked)}
                      />
                      <span>I inspected this stream and gameplay is visible.</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={rightsConfirmed}
                        onChange={(e) => setRightsConfirmed(e.target.checked)}
                      />
                      <span>I own this footage or have permission to record and share it.</span>
                    </label>
                  </div>

                  {jobError && <div className="state-box is-error" style={{ padding: 10 }}>{jobError}</div>}

                  <div className="action-row">
                    <button
                      type="button"
                      className="btn-violet btn-small"
                      disabled={!canStartClipping}
                      onClick={handleStartJob}
                    >
                      Start clipping
                    </button>
                    {(jobStatus === 'running' || jobStatus === 'stopping') && activeJobId && (
                      <button
                        type="button"
                        className="btn-danger btn-small"
                        disabled={jobStatus === 'stopping'}
                        onClick={handleStopJob}
                      >
                        {jobStatus === 'stopping' ? 'Stopping...' : 'Stop job'}
                      </button>
                    )}
                  </div>

                  {jobEvents.length > 0 && (
                    <div className="event-log" aria-live="polite">
                      {jobEvents.map((ev, idx) => (
                        <div key={idx}>
                          [{ev.status}] {ev.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeView === 'highlights' && (
              <div className="dash-card">
                <div className="card-head">
                  <h3>Detected Highlights &amp; Caption Preview</h3>
                  <span className="card-sub">Chat burst + audio/speech scoring</span>
                </div>

                {clipsLoading ? (
                  <div className="state-box">Loading highlight scores…</div>
                ) : clipsError ? (
                  <div className="state-box is-error">{clipsError}</div>
                ) : clips.length === 0 ? (
                  <div className="state-box">No highlight moments found in output/.</div>
                ) : (
                  <div className="list-stack">
                    {clips.map((clip) => (
                      <div key={clip.id} className="list-item-card">
                        <div className="stat-row">
                          <span className="item-title">{clip.title}</span>
                          <span className="status-tag is-violet">Score {clip.score?.toFixed(2)}</span>
                        </div>
                        <div className="item-meta">
                          <span>Streamer: {clip.streamer || 'local'}</span>
                          <span>·</span>
                          <span>Source: {clip.moment_source_used || 'chat'}</span>
                          <span>·</span>
                          <span>Captions: {clip.caption_language || 'English'}</span>
                          {clip.chat_message_count > 0 && (
                            <>
                              <span>·</span>
                              <span>{clip.reaction_chatters} reaction chatters ({clip.chat_message_count} msgs)</span>
                            </>
                          )}
                        </div>
                        {clip.transcript && (
                          <div className="caption-preview-pill">
                            {clip.transcript.split(' ').slice(0, 3).map((word, idx) => (
                              <span key={idx} className={idx === 2 ? 'caption-word-active' : ''}>
                                {word}{' '}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeView === 'clips' && (
              <div className="two-col-view">
                <div className="dash-card">
                  <div className="card-head">
                    <h3>Rendered 9:16 Clips</h3>
                    <button type="button" className="btn-dark btn-small" onClick={loadClips}>
                      Refresh
                    </button>
                  </div>

                  {clipsLoading ? (
                    <div className="state-box">Loading clips…</div>
                  ) : clipsError ? (
                    <div className="state-box is-error">{clipsError}</div>
                  ) : clips.length === 0 ? (
                    <div className="state-box">No rendered clips found in output/.</div>
                  ) : (
                    <div className="list-stack">
                      {clips.map((clip) => (
                        <button
                          key={clip.id}
                          type="button"
                          className={`list-item-card${selectedClip?.id === clip.id ? ' is-selected' : ''}`}
                          onClick={() => handleSelectClip(clip.id)}
                        >
                          <div className="item-title">{clip.title}</div>
                          <div className="item-meta">
                            <span>Score {clip.score?.toFixed(2)}</span>
                            <span>·</span>
                            {clip.test ? (
                              <span className="status-tag is-muted">Test only</span>
                            ) : clip.vetoed ? (
                              <span className="status-tag is-red">Vetoed</span>
                            ) : clip.approved ? (
                              <span className="status-tag is-green">Approved</span>
                            ) : (
                              <span className="status-tag is-violet">Needs review</span>
                            )}
                            {clip.zernio_post_id && (
                              <span className="status-tag is-green">Scheduled</span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="dash-card">
                  <div className="card-head">
                    <h3>Clip Metadata &amp; Video</h3>
                    {selectedClip && <span className="card-sub">{selectedClip.framing}</span>}
                  </div>

                  {clipDetailLoading ? (
                    <div className="state-box">Loading clip metadata…</div>
                  ) : !selectedClip ? (
                    <div className="state-box">Select a clip to watch and inspect metadata.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {selectedClip.video_url && (
                        <video
                          key={selectedClip.video_url}
                          src={resolveMediaUrl(selectedClip.video_url)}
                          controls
                          preload="metadata"
                          style={{
                            width: '100%',
                            maxHeight: 230,
                            borderRadius: 10,
                            background: '#000',
                            objectFit: 'contain',
                          }}
                        />
                      )}
                      <div className="item-title">{selectedClip.title}</div>
                      <div className="item-meta">
                        <span>Credit: {selectedClip.credit || 'None'}</span>
                        <span>·</span>
                        <span>Lang: {selectedClip.caption_language}</span>
                        {selectedClip.zernio_post_id && (
                          <>
                            <span>·</span>
                            <span>Zernio: {selectedClip.zernio_post_id}</span>
                          </>
                        )}
                      </div>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
                        {selectedClip.transcript}
                      </p>

                      <form onSubmit={handleSaveMetadata} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div className="field-group">
                          <label htmlFor="clip-meta-title">Title (YouTube / Clip title)</label>
                          <input
                            id="clip-meta-title"
                            type="text"
                            maxLength={100}
                            className="dark-input"
                            value={metaTitle}
                            onChange={(e) => setMetaTitle(e.target.value)}
                            placeholder="Required before scheduling"
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="clip-meta-yt">YouTube description</label>
                          <textarea
                            id="clip-meta-yt"
                            rows={2}
                            className="dark-input"
                            value={metaYtDesc}
                            onChange={(e) => setMetaYtDesc(e.target.value)}
                            placeholder="YouTube description + credit"
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="clip-meta-ig">Instagram caption</label>
                          <textarea
                            id="clip-meta-ig"
                            rows={2}
                            className="dark-input"
                            value={metaIgCap}
                            onChange={(e) => setMetaIgCap(e.target.value)}
                            placeholder="Instagram caption + credit"
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="clip-meta-tags">Hashtags (comma separated)</label>
                          <input
                            id="clip-meta-tags"
                            type="text"
                            className="dark-input"
                            value={metaHashtags}
                            onChange={(e) => setMetaHashtags(e.target.value)}
                            placeholder="GTA6, Gaming, Shorts"
                          />
                        </div>
                        <div className="action-row">
                          <button
                            type="submit"
                            className="btn-violet btn-small"
                            disabled={metaBusy}
                          >
                            {metaBusy ? 'Saving…' : 'Save Metadata'}
                          </button>
                          <button
                            type="button"
                            className="btn-dark btn-small"
                            disabled={metaBusy}
                            onClick={() => handleAutoFillMetadata(selectedClip.id)}
                          >
                            Auto-fill from clip
                          </button>
                        </div>
                      </form>

                      {clipActionMsg && (
                        <div className="status-tag is-violet" style={{ alignSelf: 'flex-start' }}>
                          {clipActionMsg}
                        </div>
                      )}
                      <div className="action-row">
                        <button
                          type="button"
                          className="btn-success btn-small"
                          disabled={selectedClip.test}
                          onClick={() => handleApproveClip(selectedClip.id)}
                        >
                          Approve clip
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-small"
                          onClick={() => handleVetoClip(selectedClip.id)}
                        >
                          Veto (.bad)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeView === 'scheduler' && (
              <div className="two-col-view">
                <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h3>Schedule to YouTube &amp; Instagram</h3>
                    <span className="card-sub">Dry-run default</span>
                  </div>

                  {clipsLoading ? (
                    <div className="state-box">Loading clips…</div>
                  ) : clipsError ? (
                    <div className="state-box is-error">{clipsError}</div>
                  ) : clips.length === 0 ? (
                    <div className="state-box">No clips available to schedule.</div>
                  ) : (
                    <>
                      <div className="field-group">
                        <label htmlFor="sched-clip-select">Select clip</label>
                        <select
                          id="sched-clip-select"
                          className="dark-select"
                          value={schedClipId}
                          onChange={(e) => setSchedClipId(e.target.value)}
                        >
                          {clips.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title} {c.test ? '(test — unpublishable)' : c.zernio_post_id ? '(already scheduled)' : c.approved ? '(approved)' : '(pending)'}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="field-group">
                        <label htmlFor="sched-time-input">Scheduled time (ISO with offset)</label>
                        <input
                          id="sched-time-input"
                          type="text"
                          className="dark-input"
                          value={scheduledFor}
                          onChange={(e) => setScheduledFor(e.target.value)}
                        />
                      </div>

                      {selectedSchedClip && !selectedSchedClip.metadata_ready && (
                        <div className="rights-box" style={{ gap: 6 }}>
                          <div style={{ fontSize: 12, color: '#e9d1ff' }}>
                            Metadata missing: a title, YouTube description, and Instagram caption
                            are required before scheduling.
                          </div>
                          <div className="action-row">
                            <button
                              type="button"
                              className="btn-violet btn-small"
                              disabled={metaBusy}
                              onClick={() => handleAutoFillMetadata(selectedSchedClip.id)}
                            >
                              {metaBusy ? 'Drafting…' : 'Auto-fill Metadata'}
                            </button>
                            <button
                              type="button"
                              className="btn-dark btn-small"
                              onClick={() => {
                                handleSelectClip(selectedSchedClip.id);
                                onSelectView('clips');
                              }}
                            >
                              Edit in Clips →
                            </button>
                          </div>
                        </div>
                      )}

                      {schedError && <div className="state-box is-error" style={{ padding: 10 }}>{schedError}</div>}
                      {schedMessage && (
                        <div className="status-tag is-green" style={{ padding: '8px 12px' }}>
                          {schedMessage}
                        </div>
                      )}

                      <div className="action-row">
                        <button
                          type="button"
                          className="btn-dark btn-small"
                          disabled={schedBusy || !schedClipId}
                          onClick={() => runSchedule(false)}
                        >
                          Preview Dry-Run
                        </button>
                        <button
                          type="button"
                          className="btn-violet btn-small"
                          disabled={
                            schedBusy ||
                            !schedClipId ||
                            selectedSchedClip?.test ||
                            Boolean(selectedSchedClip?.zernio_post_id)
                          }
                          onClick={() => setConfirmPublishOpen(true)}
                        >
                          Schedule &amp; Publish
                        </button>
                      </div>
                    </>
                  )}
                </div>

                <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h3>Publishing Safeguards</h3>
                    <button
                      type="button"
                      className="auth-text-link"
                      onClick={() => setKeyGuideTab('zernio')}
                    >
                      How to get Zernio keys?
                    </button>
                  </div>
                  <div className="config-rows">
                    <div className="config-row">
                      <span className="config-row-label">Test clips</span>
                      <span className="config-static-val">Blocked from publishing</span>
                    </div>
                    <div className="config-row">
                      <span className="config-row-label">Duplicate guard</span>
                      <span className="config-static-val">Idempotency key + post ID</span>
                    </div>
                    <div className="config-row">
                      <span className="config-row-label">Approval check</span>
                      <span className="config-static-val">
                        {selectedSchedClip?.approved ? 'Approved' : 'Approval required'}
                      </span>
                    </div>
                    <div className="config-row">
                      <span className="config-row-label">Zernio Post ID</span>
                      <span className="config-static-val">
                        {selectedSchedClip?.zernio_post_id || 'Not scheduled yet'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeView === 'profile' && (
              <div className="two-col-view">
                <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h3>Profile Photo</h3>
                    <span className="card-sub">PNG / JPG / WEBP · Max 2 MB</span>
                  </div>

                  {!user ? (
                    <div className="state-box">
                      Log in to customize your profile name, handle, bio, and photo.
                      {onOpenLogin && (
                        <div style={{ marginTop: 10 }}>
                          <button type="button" className="btn-violet btn-small" onClick={onOpenLogin}>
                            Log in
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="profile-pfp-row">
                        <div className="profile-avatar-ring">
                          {user.avatar_url ? (
                            <img
                              src={resolveMediaUrl(user.avatar_url)}
                              alt={`${user.name} profile`}
                              className="profile-avatar-img"
                            />
                          ) : (
                            <span className="profile-avatar-fallback">
                              {(user.name || 'MC').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div className="item-title">
                            {user.name}{' '}
                            {user.handle && (
                              <span style={{ color: 'var(--muted)', fontWeight: 400 }}>
                                {user.handle}
                              </span>
                            )}
                          </div>
                          <div className="action-row">
                            <input
                              ref={avatarInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              style={{ display: 'none' }}
                              onChange={handleAvatarFileChange}
                            />
                            <button
                              type="button"
                              className="btn-violet btn-small"
                              disabled={profBusy}
                              onClick={() => avatarInputRef.current?.click()}
                            >
                              Upload Photo
                            </button>
                            {user.avatar_url && (
                              <button
                                type="button"
                                className="btn-danger btn-small"
                                disabled={profBusy}
                                onClick={handleRemoveAvatar}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="config-rows">
                        <div className="config-row">
                          <span className="config-row-label">Email</span>
                          <span className="config-static-val">{user.email}</span>
                        </div>
                        <div className="config-row">
                          <span className="config-row-label">Plan</span>
                          <span className="config-static-val">
                            {subscription?.is_pro ? `Pro (${subscription.plan_id})` : 'Starter (Free)'}
                          </span>
                        </div>
                        {user.created_at && (
                          <div className="config-row">
                            <span className="config-row-label">Joined</span>
                            <span className="config-static-val">
                              {new Date(user.created_at * 1000).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                        )}
                        <div className="config-row">
                          <span className="config-row-label">Device-off auto logout</span>
                          <span className="config-static-val">Active (2m offline / restart)</span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h3>Edit Profile</h3>
                    <span className="card-sub">Account details</span>
                  </div>

                  {!user ? (
                    <div className="state-box">Sign in to edit your account details.</div>
                  ) : (
                    <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {profError && (
                        <div className="state-box is-error" style={{ padding: 8 }}>
                          {profError}
                        </div>
                      )}
                      {profMsg && (
                        <div className="status-tag is-green" style={{ padding: '7px 10px' }}>
                          {profMsg}
                        </div>
                      )}

                      <div className="field-group">
                        <label htmlFor="prof-name-input">Display name</label>
                        <input
                          id="prof-name-input"
                          type="text"
                          maxLength={60}
                          className="dark-input"
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                          placeholder="Your creator name"
                        />
                      </div>

                      <div className="field-group">
                        <label htmlFor="prof-handle-input">Creator handle</label>
                        <input
                          id="prof-handle-input"
                          type="text"
                          maxLength={32}
                          className="dark-input"
                          value={profHandle}
                          onChange={(e) => setProfHandle(e.target.value)}
                          placeholder="@yourchannel"
                        />
                      </div>

                      <div className="field-group">
                        <div className="stat-row">
                          <label htmlFor="prof-bio-input">Bio</label>
                          <span className="card-sub">{profBio.length}/240</span>
                        </div>
                        <textarea
                          id="prof-bio-input"
                          rows={3}
                          maxLength={240}
                          className="dark-input"
                          value={profBio}
                          onChange={(e) => setProfBio(e.target.value)}
                          placeholder="Tell creators what you clip (GTA 6, RP highlights, Shorts...)"
                        />
                      </div>

                      <div className="action-row">
                        <button type="submit" className="btn-violet btn-small" disabled={profBusy}>
                          {profBusy && <span className="btn-spinner" aria-hidden="true" />}
                          <span>Save Profile</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}

            {activeView === 'settings' && (
              <div className="two-col-view">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <RightPanel config={config} onUpdateConfig={updateConfig} />
                  <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="card-head" style={{ marginBottom: 0 }}>
                      <h3>Backend Environment Status</h3>
                      <span className={`status-tag ${backendOnline ? 'is-green' : 'is-red'}`}>
                        {backendOnline ? 'Connected' : 'Offline'}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                      Same-origin API ({getApiBase() || 'same origin'}). All stored keys are
                      encrypted at rest on the server and never returned in responses.
                    </p>
                    <div className="config-rows">
                      <div className="config-row">
                        <span className="config-row-label">YOUTUBE_API_KEY</span>
                        <span className="config-static-val">
                          {health?.youtube_api_key_set ? 'Configured' : 'Not set'}
                        </span>
                      </div>
                      <div className="config-row">
                        <span className="config-row-label">ZERNIO_API_KEY</span>
                        <span className="config-static-val">
                          {health?.zernio_api_key_set ? 'Configured' : 'Not set'}
                        </span>
                      </div>
                      <div className="config-row">
                        <span className="config-row-label">YouTube / IG IDs</span>
                        <span className="config-static-val">
                          {health?.youtube_account_set ? 'YT ✓' : 'YT —'} · {health?.instagram_account_set ? 'IG ✓' : 'IG —'}
                        </span>
                      </div>
                      <div className="config-row">
                        <span className="config-row-label">Email OTP / Encryption</span>
                        <span className="config-static-val">
                          {health?.email_configured ? 'Email ✓' : 'Log mode'} · {health?.encryption_configured ? 'Fernet ✓' : 'Key missing'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="dash-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="card-head" style={{ marginBottom: 0 }}>
                    <h3>Your API Keys</h3>
                    <button
                      type="button"
                      className="dash-page-link"
                      onClick={() => setKeyGuideTab('youtube')}
                    >
                      ? How to get keys
                    </button>
                  </div>

                  {!user ? (
                    <div className="state-box">
                      Log in to save your personal YouTube and Zernio API keys.
                      {onOpenLogin && (
                        <div style={{ marginTop: 10 }}>
                          <button type="button" className="btn-violet btn-small" onClick={onOpenLogin}>
                            Log in
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <form onSubmit={handleSaveKeys} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {keysError && (
                        <div className="state-box is-error" style={{ padding: 8 }}>
                          {keysError}
                        </div>
                      )}
                      {keysMsg && (
                        <div className="status-tag is-green" style={{ padding: '7px 10px' }}>
                          {keysMsg}
                        </div>
                      )}

                      <div className="field-group">
                        <div className="stat-row">
                          <label htmlFor="key-yt-input">YouTube Data API Key</label>
                          {keysStatus?.youtube_api_key_set && (
                            <button
                              type="button"
                              className="auth-text-link"
                              disabled={keysBusy}
                              onClick={() => handleClearKey('youtube_api_key')}
                            >
                              Clear (Saved)
                            </button>
                          )}
                        </div>
                        <div className="password-wrap">
                          <input
                            id="key-yt-input"
                            type={showYtKey ? 'text' : 'password'}
                            className="dark-input"
                            style={{ paddingRight: 56 }}
                            value={ytKeyInput}
                            onChange={(e) => setYtKeyInput(e.target.value)}
                            placeholder={
                              keysStatus?.youtube_api_key_set
                                ? 'Saved — enter new key to replace'
                                : 'AIza...'
                            }
                            autoComplete="off"
                          />
                          <button
                            type="button"
                            className="eye-toggle"
                            aria-label={showYtKey ? 'Hide YouTube key' : 'Show YouTube key'}
                            onClick={() => setShowYtKey((prev) => !prev)}
                          >
                            {showYtKey ? 'Hide' : 'Show'}
                          </button>
                        </div>
                      </div>

                      <div className="field-group">
                        <div className="stat-row">
                          <label htmlFor="key-zn-input">Zernio API Key</label>
                          {keysStatus?.zernio_api_key_set && (
                            <button
                              type="button"
                              className="auth-text-link"
                              disabled={keysBusy}
                              onClick={() => handleClearKey('zernio_api_key')}
                            >
                              Clear (Saved)
                            </button>
                          )}
                        </div>
                        <div className="password-wrap">
                          <input
                            id="key-zn-input"
                            type={showZnKey ? 'text' : 'password'}
                            className="dark-input"
                            style={{ paddingRight: 56 }}
                            value={znKeyInput}
                            onChange={(e) => setZnKeyInput(e.target.value)}
                            placeholder={
                              keysStatus?.zernio_api_key_set
                                ? 'Saved — enter new key to replace'
                                : 'zernio_...'
                            }
                            autoComplete="off"
                          />
                          <button
                            type="button"
                            className="eye-toggle"
                            aria-label={showZnKey ? 'Hide Zernio key' : 'Show Zernio key'}
                            onClick={() => setShowZnKey((prev) => !prev)}
                          >
                            {showZnKey ? 'Hide' : 'Show'}
                          </button>
                        </div>
                      </div>

                      <div className="field-group">
                        <div className="stat-row">
                          <label htmlFor="key-yt-acc">Zernio YouTube Account ID</label>
                          {keysStatus?.youtube_account_set && (
                            <button
                              type="button"
                              className="auth-text-link"
                              disabled={keysBusy}
                              onClick={() => handleClearKey('youtube_account_id')}
                            >
                              Clear (Saved)
                            </button>
                          )}
                        </div>
                        <input
                          id="key-yt-acc"
                          type="text"
                          className="dark-input"
                          value={ytAccInput}
                          onChange={(e) => setYtAccInput(e.target.value)}
                          placeholder={
                            keysStatus?.youtube_account_set
                              ? 'Saved — enter new ID to replace'
                              : 'Your Zernio YouTube account ID'
                          }
                        />
                      </div>

                      <div className="field-group">
                        <div className="stat-row">
                          <label htmlFor="key-ig-acc">Zernio Instagram Account ID</label>
                          {keysStatus?.instagram_account_set && (
                            <button
                              type="button"
                              className="auth-text-link"
                              disabled={keysBusy}
                              onClick={() => handleClearKey('instagram_account_id')}
                            >
                              Clear (Saved)
                            </button>
                          )}
                        </div>
                        <input
                          id="key-ig-acc"
                          type="text"
                          className="dark-input"
                          value={igAccInput}
                          onChange={(e) => setIgAccInput(e.target.value)}
                          placeholder={
                            keysStatus?.instagram_account_set
                              ? 'Saved — enter new ID to replace'
                              : 'Your Zernio Instagram account ID'
                          }
                        />
                      </div>

                      <div className="action-row">
                        <button type="submit" className="btn-violet btn-small" disabled={keysBusy}>
                          {keysBusy && <span className="btn-spinner" aria-hidden="true" />}
                          <span>Save Keys</span>
                        </button>
                        <button
                          type="button"
                          className="btn-dark btn-small"
                          onClick={() => setKeyGuideTab('youtube')}
                        >
                          YouTube Guide
                        </button>
                        <button
                          type="button"
                          className="btn-dark btn-small"
                          onClick={() => setKeyGuideTab('zernio')}
                        >
                          Zernio Guide
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {confirmPublishOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-pub-title">
          <div className="modal-card">
            <h3 id="confirm-pub-title">Confirm live schedule?</h3>
            <p>
              This sends <strong>{schedClipId}</strong> to your connected YouTube and Instagram
              accounts via Zernio for <strong>{scheduledFor}</strong>. Make sure you reviewed the
              clip and have rights to share the footage.
            </p>
            <div className="action-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-dark btn-small"
                onClick={() => setConfirmPublishOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-violet btn-small"
                disabled={schedBusy}
                onClick={() => runSchedule(true)}
              >
                {schedBusy ? 'Scheduling…' : 'Confirm Publish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {keyGuideTab && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="key-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setKeyGuideTab(null);
          }}
        >
          <div className="modal-card key-guide-modal">
            <div className="card-head" style={{ marginBottom: 12 }}>
              <h3 id="key-guide-title">How to Get Your API Keys</h3>
              <button
                type="button"
                className="btn-dark btn-small"
                onClick={() => setKeyGuideTab(null)}
              >
                Close
              </button>
            </div>

            <div className="auth-tabs" role="tablist" style={{ marginBottom: 14 }}>
              <button
                type="button"
                role="tab"
                aria-selected={keyGuideTab === 'youtube'}
                className={`auth-tab${keyGuideTab === 'youtube' ? ' is-active' : ''}`}
                onClick={() => setKeyGuideTab('youtube')}
              >
                YouTube Data API v3
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={keyGuideTab === 'zernio'}
                className={`auth-tab${keyGuideTab === 'zernio' ? ' is-active' : ''}`}
                onClick={() => setKeyGuideTab('zernio')}
              >
                Zernio API + IDs
              </button>
            </div>

            {keyGuideTab === 'youtube' ? (
              <div className="guide-body">
                <p className="guide-intro">
                  Used for live stream search and YouTube live-chat reaction scoring. Without it,
                  you can still paste any live stream URL or local video path directly.
                </p>
                <ol className="guide-steps">
                  <li>
                    Open{' '}
                    <a
                      href="https://console.cloud.google.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="auth-text-link"
                    >
                      Google Cloud Console ↗
                    </a>{' '}
                    and create or select a project (for example, <strong>Mr Clipper</strong>).
                  </li>
                  <li>
                    Open{' '}
                    <a
                      href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="auth-text-link"
                    >
                      YouTube Data API v3 ↗
                    </a>{' '}
                    and click <strong>Enable</strong>.
                  </li>
                  <li>
                    Go to{' '}
                    <a
                      href="https://console.cloud.google.com/apis/credentials"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="auth-text-link"
                    >
                      APIs &amp; Services → Credentials ↗
                    </a>
                    , click <strong>+ Create Credentials → API key</strong>.
                  </li>
                  <li>
                    Copy the generated key (starts with <code>AIza...</code>) and paste it into{' '}
                    <strong>Settings → YouTube Data API Key</strong>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="guide-body">
                <p className="guide-intro">
                  Used in <strong>Scheduler</strong> to schedule approved 9:16 clips to your
                  YouTube and Instagram accounts.
                </p>
                <ol className="guide-steps">
                  <li>
                    Create or sign in to your account at{' '}
                    <a
                      href="https://zernio.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="auth-text-link"
                    >
                      zernio.com ↗
                    </a>
                    .
                  </li>
                  <li>
                    Connect your <strong>YouTube channel</strong> and{' '}
                    <strong>Instagram Creator or Business account</strong> in Zernio.
                  </li>
                  <li>
                    Open Zernio <strong>API / Developer Settings</strong> and generate your{' '}
                    <strong>Zernio API Key</strong>.
                  </li>
                  <li>
                    Copy your connected <strong>YouTube Account ID</strong> and{' '}
                    <strong>Instagram Account ID</strong> from Zernio, paste all three into{' '}
                    <strong>Settings → Your API Keys</strong>, and click <strong>Save Keys</strong>.
                  </li>
                </ol>
              </div>
            )}

            <div className="action-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <button
                type="button"
                className="btn-violet btn-small"
                onClick={() => {
                  setKeyGuideTab(null);
                  onSelectView('settings');
                }}
              >
                Open Settings → API Keys
              </button>
            </div>
          </div>
        </div>
      )}

      {upgradeModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pro-modal-title">
          <div className="modal-card">
            <h3 id="pro-modal-title">Mr Clipper Pro Workflow</h3>
            <p>
              The core GTA Auto Clipper Python tool is free and MIT-licensed. Mr Clipper Pro adds
              guided multi-stream runner templates, unattended schedule presets, and team checker
              checklists.
            </p>
            <div className="action-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-violet btn-small"
                onClick={() => setUpgradeModalOpen(false)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
