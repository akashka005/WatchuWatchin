import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  Share2,
  Users,
} from 'lucide-react';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import {
  ConfirmAlertDialog,
  EmptyState,
  GlassButton,
  GlassPanel,
  ParticipantAvatar,
} from '../components/glass/GlassPrimitives';
import { InviteQrGraphic } from './RoomsPage';

export const RoomLobbyPage: React.FC<{ roomId: string }> = ({ roomId }) => {
  const room = useAppStore((s) => s.rooms.find((r) => r.id === roomId));
  const user = useAppStore((s) => s.user);
  const connectionState = useAppStore((s) => s.connectionState);
  const fetchRoomSnapshot = useAppStore((s) => s.fetchRoomSnapshot);
  const connectRoomSocket = useAppStore((s) => s.connectRoomSocket);
  const regenerateInvite = useAppStore((s) => s.regenerateInvite);
  const startVotingRound = useAppStore((s) => s.startVotingRound);
  const leaveRoom = useAppStore((s) => s.leaveRoom);
  const pushToast = useAppStore((s) => s.pushToast);
  const { navigate } = useRouter();

  const [showInvite, setShowInvite] = useState(false);
  const [starting, setStarting] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  useEffect(() => {
    void fetchRoomSnapshot(roomId);
    connectRoomSocket(roomId);
  }, [roomId, fetchRoomSnapshot, connectRoomSocket]);

  if (!room) {
    return (
      <div className="py-12">
        <EmptyState
          headline="This ain't in the script."
          description="We couldn't find that movie room or you are not a member."
          actionLabel="View all rooms"
          onAction={() => navigate('/rooms')}
        />
      </div>
    );
  }

  const me = room.participants.find((p) => p.id === user.id);
  const isHost = Boolean(me?.isHost);
  const emptySlots = Math.max(0, 4 - room.participants.length);
  const inviteUrl = room.inviteToken
    ? `${window.location.origin}/invite/${room.inviteToken}`
    : '';

  const copyInvite = async () => {
    if (!inviteUrl) {
      await regenerateInvite(room.id);
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      pushToast('Invite link copied', 'match');
    } catch {
      pushToast(`Invite token: ${room.inviteToken}`);
    }
  };

  const handleStart = async () => {
    if (room.status === 'voting') {
      navigate(`/rooms/${room.id}/swipe`);
      return;
    }
    if (starting) return;
    setStarting(true);
    const ok = await startVotingRound(room.id);
    setStarting(false);
    if (ok) {
      navigate(`/rooms/${room.id}/swipe`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/rooms')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All rooms
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs text-white/75">
            {room.status === 'voting' ? 'Voting live' : 'Lobby open'} ·{' '}
            {connectionState === 'connected' || connectionState === 'recovered'
              ? 'Realtime connected'
              : connectionState === 'reconnecting'
              ? 'Reconnecting…'
              : 'Syncing'}
          </span>
          <span className="px-3 py-1 rounded-full bg-white/12 border border-white/32 text-xs font-mono-code text-white">
            {room.code}
          </span>
        </div>
      </div>

      {/* Header + Primary Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium text-white tracking-[-0.02em]">
            {room.name}
          </h1>
          <p className="text-sm text-white/78 mt-1">
            {room.description ||
              (room.participants.length < 2
                ? 'Waiting for at least one friend to join via invite link.'
                : 'Everybody here? Start the voting round.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isHost && (
            <GlassButton
              variant="clear"
              onClick={async () => {
                if (!room.inviteToken) {
                  await regenerateInvite(room.id);
                }
                setShowInvite((v) => !v);
              }}
            >
              <Share2 className="w-4 h-4" />
              Invite friends
            </GlassButton>
          )}
          {isHost ? (
            <GlassButton variant="pearl" onClick={() => void handleStart()} disabled={starting}>
              <Play className="w-4 h-4" />
              {starting
                ? 'Starting round…'
                : room.status === 'voting'
                ? 'Resume voting'
                : 'Start voting'}
            </GlassButton>
          ) : room.status === 'voting' ? (
            <GlassButton variant="pearl" onClick={() => navigate(`/rooms/${room.id}/swipe`)}>
              <Play className="w-4 h-4" />
              Join swipe arena
            </GlassButton>
          ) : (
            <span className="text-xs text-white/75 px-3 py-2 rounded-full bg-white/10 border border-white/20">
              Waiting for host to start
            </span>
          )}
        </div>
      </div>

      {/* Expandable Invite Drawer */}
      {showInvite && isHost && (
        <GlassPanel level="dense" className="flex flex-col sm:flex-row items-center gap-5">
          {room.inviteToken && <InviteQrGraphic value={room.inviteToken} />}
          <div className="flex-1 space-y-2 text-center sm:text-left">
            <h2 className="text-base font-medium text-white">Summon the homies</h2>
            <p className="text-xs text-white/75 break-all">
              {inviteUrl || 'Click Regenerate to issue a fresh 15-minute invite link.'}
            </p>
            {room.inviteToken && (
              <p className="text-[11px] font-mono-code text-white/80 break-all">
                Token: {room.inviteToken}
              </p>
            )}
            <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
              <GlassButton variant="pearl" size="sm" onClick={() => void copyInvite()}>
                <Copy className="w-3.5 h-3.5" />
                Copy link
              </GlassButton>
              <GlassButton
                variant="clear"
                size="sm"
                onClick={() => void regenerateInvite(room.id)}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate invite
              </GlassButton>
            </div>
          </div>
        </GlassPanel>
      )}

      {/* Main 2-column Lobby layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Participants */}
        <GlassPanel level="frosted" className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-white">
              Participants ({room.participants.length})
            </h2>
            <button
              type="button"
              onClick={() => void fetchRoomSnapshot(room.id)}
              className="inline-flex items-center gap-1.5 text-xs text-white/80 hover:text-white cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {room.participants.map((member) => (
              <div
                key={member.id}
                className="flex items-center justify-between gap-3 p-3 rounded-[18px] bg-white/10 border border-white/20"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ParticipantAvatar
                    initials={member.initials}
                    name={member.name}
                    tone={member.avatarTone}
                    isOnline={member.isOnline}
                    isHost={member.isHost}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {member.name} {member.isHost ? '· Host' : member.isGuest ? '· Guest' : ''}
                    </p>
                    <p className="text-xs text-white/70">
                      {member.isOnline ? 'Online' : 'Connected'}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium inline-flex items-center gap-1 shrink-0 text-[#C6E0CB]">
                  <Check className="w-3.5 h-3.5" />
                  Ready
                </span>
              </div>
            ))}

            {Array.from({ length: emptySlots }).map((_, idx) => (
              <button
                key={`slot-${idx}`}
                type="button"
                onClick={async () => {
                  if (isHost && !room.inviteToken) {
                    await regenerateInvite(room.id);
                  }
                  if (isHost) setShowInvite(true);
                }}
                className="flex items-center gap-3 p-3 rounded-[18px] border border-dashed border-white/28 hover:border-white/50 text-left transition-colors cursor-pointer"
              >
                <div className="w-10 h-10 rounded-full border border-dashed border-white/40 flex items-center justify-center text-white/60">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-medium text-white/80">Open seat</p>
                  <p className="text-[11px] text-white/60">Invite a friend</p>
                </div>
              </button>
            ))}
          </div>
        </GlassPanel>

        {/* Room preferences & consensus card */}
        <GlassPanel level="frosted" className="space-y-4 flex flex-col justify-between">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-white">Room rules</h2>
              {room.preferencesLocked && (
                <span className="inline-flex items-center gap-1 text-[11px] text-white/75">
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              )}
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-2 py-1.5 border-b border-white/14">
                <dt className="text-white/70">Consensus</dt>
                <dd className="text-white font-medium capitalize">{room.consensus.mode}</dd>
              </div>
              <div className="flex justify-between gap-2 py-1.5 border-b border-white/14">
                <dt className="text-white/70">Max runtime</dt>
                <dd className="text-white font-medium tabular-nums">
                  {room.preferences.maxRuntimeMinutes} min
                </dd>
              </div>
              <div className="flex justify-between gap-2 py-1.5 border-b border-white/14">
                <dt className="text-white/70">Region</dt>
                <dd className="text-white font-medium">{room.preferences.region}</dd>
              </div>
              <div className="flex justify-between gap-2 py-1.5">
                <dt className="text-white/70">Genres</dt>
                <dd className="text-white font-medium text-right truncate max-w-[160px]">
                  {room.preferences.genres.length > 0
                    ? room.preferences.genres.slice(0, 3).join(', ')
                    : 'All genres'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="pt-3 border-t border-white/16 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate(`/rooms/${room.id}/matches`)}
              className="text-xs font-medium text-white/85 hover:text-white cursor-pointer"
            >
              Matches ({room.matches.filter((m) => m.status !== 'revoked').length})
            </button>
            <button
              type="button"
              onClick={() => setConfirmLeaveOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs text-rose-300 hover:text-white cursor-pointer"
            >
              <LogOut className="size-3.5" />
              Leave room
            </button>
          </div>
        </GlassPanel>
      </div>

      <ConfirmAlertDialog
        open={confirmLeaveOpen}
        title={`Leave "${room.name}"?`}
        description="You will be removed from this room's active roster. If you are the host, ownership transfers to another member."
        confirmLabel="Leave room"
        onCancel={() => setConfirmLeaveOpen(false)}
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          void leaveRoom(room.id).then(() => navigate('/rooms'));
        }}
      />
    </div>
  );
};
