import React, { useState } from 'react';
import { ArrowLeft, Check, LogOut, UserCheck } from 'lucide-react';
import { EtherealBackdrop } from '../components/layout/EtherealBackdrop';
import { loginSchema, registerSchema } from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import {
  GlassButton,
  GlassInput,
  GlassPanel,
  ParticipantAvatar,
} from '../components/glass/GlassPrimitives';

export const ProfilePage: React.FC = () => {
  const user = useAppStore((s) => s.user);
  const watchlist = useAppStore((s) => s.watchlist);
  const diary = useAppStore((s) => s.diary);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const { navigate } = useRouter();

  const [name, setName] = useState(user.name);
  const [region, setRegion] = useState(user.region);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    updateProfile({ name: name.trim(), region });
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
          Profile
        </h1>
        <p className="text-sm text-white/75 mt-1">
          Manage your WatchuWatchin identity and cinema archive shortcuts.
        </p>
      </div>

      <GlassPanel level="frosted" className="flex flex-col sm:flex-row items-center gap-5">
        <ParticipantAvatar
          initials={user.initials}
          name={user.name}
          tone={user.avatarTone}
          isOnline
          size="lg"
        />
        <div className="flex-1 text-center sm:text-left">
          <h2 className="text-lg font-medium text-white">{user.name}</h2>
          <p className="text-xs text-white/75">
            {user.isGuest ? 'Guest session' : user.email} · Region {user.region}
          </p>
          <p className="text-xs text-white/70 mt-1 tabular-nums">
            {watchlist.length} saved · {diary.length} diary logs
          </p>
        </div>
        <div className="flex gap-2">
          <GlassButton variant="clear" size="sm" onClick={() => navigate('/taste')}>
            Taste DNA
          </GlassButton>
          <GlassButton variant="clear" size="sm" onClick={() => navigate('/diary')}>
            Diary
          </GlassButton>
        </div>
      </GlassPanel>

      <GlassPanel level="dense" className="p-6">
        <form onSubmit={handleSave} className="space-y-4">
          <GlassInput
            label="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="space-y-1.5">
            <label htmlFor="profile-region" className="block text-xs font-medium text-white/90">
              Default streaming region
            </label>
            <select
              id="profile-region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full rounded-[14px] bg-white/14 border border-white/30 px-4 py-2.5 text-sm text-white"
            >
              {['US', 'UK', 'CA', 'DE', 'FR', 'JP', 'IN'].map((code) => (
                <option key={code} value={code} className="text-[#343735]">
                  {code}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end pt-2">
            <GlassButton variant="pearl" type="submit">
              <Check className="w-4 h-4" />
              Save profile
            </GlassButton>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const pushToast = useAppStore((s) => s.pushToast);
  const logout = useAppStore((s) => s.logout);
  const { navigate } = useRouter();

  const toggleSetting = (
    key: 'reducedMotion' | 'reducedTransparency' | 'soundEffects'
  ) => {
    const nextVal = !settings[key];
    updateSettings({ [key]: nextVal });
    pushToast(
      key === 'reducedMotion'
        ? nextVal
          ? 'Reduced motion enabled'
          : 'Full motion restored'
        : key === 'reducedTransparency'
        ? nextVal
          ? 'Reduced transparency enabled'
          : 'Liquid glass restored'
        : nextVal
        ? 'Subtle UI audio enabled'
        : 'UI audio muted'
    );
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
          Settings
        </h1>
        <p className="text-sm text-white/75 mt-1">
          Regional providers, privacy, notifications, and spatial accessibility controls.
        </p>
      </div>

      {/* Accessibility & Spatial Surface */}
      <GlassPanel level="frosted" className="space-y-4">
        <h2 className="text-base font-medium text-white">Spatial interface & accessibility</h2>

        {[
          {
            key: 'reducedMotion' as const,
            title: 'Reduced motion',
            desc: 'Minimize spring animations, card parallax, and match transitions.',
          },
          {
            key: 'reducedTransparency' as const,
            title: 'Reduced transparency',
            desc: 'Switch translucent liquid glass to dense solid neutral surfaces for maximum contrast.',
          },
          {
            key: 'soundEffects' as const,
            title: 'Subtle interaction sounds',
            desc: 'Play quiet acoustic feedback on matches and selections.',
          },
        ].map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between gap-4 py-2 border-b border-white/14 last:border-0 cursor-pointer"
          >
            <div>
              <p className="text-sm font-medium text-white">{item.title}</p>
              <p className="text-xs text-white/70">{item.desc}</p>
            </div>
            <input
              type="checkbox"
              checked={settings[item.key]}
              onChange={() => toggleSetting(item.key)}
              className="w-4 h-4 accent-[#F7F7F5]"
            />
          </label>
        ))}
      </GlassPanel>

      {/* Privacy & Notifications */}
      <GlassPanel level="frosted" className="space-y-4">
        <h2 className="text-base font-medium text-white">Privacy & notifications</h2>

        <label className="flex items-center justify-between gap-4 py-2 border-b border-white/14 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-white">Keep individual votes private</p>
            <p className="text-xs text-white/70">
              Only reveal mutual matches to room members, never individual passes.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.privacy.hidePrivateVotes}
            onChange={(e) =>
              updateSettings({
                privacy: { ...settings.privacy, hidePrivateVotes: e.target.checked },
              })
            }
            className="w-4 h-4 accent-[#F7F7F5]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-white">Match celebration alerts</p>
            <p className="text-xs text-white/70">
              Trigger cinematic reveal when a room reaches consensus.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.notifications.matchAlerts}
            onChange={(e) =>
              updateSettings({
                notifications: {
                  ...settings.notifications,
                  matchAlerts: e.target.checked,
                },
              })
            }
            className="w-4 h-4 accent-[#F7F7F5]"
          />
        </label>
      </GlassPanel>

      {/* Account Management */}
      <GlassPanel level="frosted" className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium text-white">Session & backend status</h2>
          <p className="text-xs text-white/70 mt-0.5">
            Connected to live WatchuWatchin FastAPI v1 backend & WebSocket gateway.
          </p>
        </div>
        <GlassButton
          variant="clear"
          size="sm"
          onClick={() => {
            void logout().then(() => navigate('/auth/login'));
          }}
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </GlassButton>
      </GlassPanel>
    </div>
  );
};

export const AuthPage: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  const login = useAppStore((s) => s.login);
  const register = useAppStore((s) => s.register);
  const { navigate } = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (mode === 'login') {
      const parsed = loginSchema.safeParse({ email, password });
      if (!parsed.success) {
        const next: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          next[String(issue.path[0])] = issue.message;
        }
        setErrors(next);
        return;
      }
      setSubmitting(true);
      const res = await login(parsed.data.email, parsed.data.password);
      setSubmitting(false);
      if (!res.ok) {
        setErrors({ form: res.error || 'Sign in failed' });
        return;
      }
      navigate('/discover');
    } else {
      if (password.length < 8) {
        setErrors({ password: 'Password must be at least 8 characters.' });
        return;
      }
      const parsed = registerSchema.safeParse({ name, email, password });
      if (!parsed.success) {
        const next: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          next[String(issue.path[0])] = issue.message;
        }
        setErrors(next);
        return;
      }
      setSubmitting(true);
      const res = await register(parsed.data.name, parsed.data.email, parsed.data.password);
      setSubmitting(false);
      if (!res.ok) {
        setErrors({ form: res.error || 'Registration failed' });
        return;
      }
      navigate('/discover');
    }
  };

  return (
    <div className="relative min-h-dvh w-full flex items-center justify-center p-4 sm:p-6">
      <EtherealBackdrop />

      <div className="w-full max-w-md space-y-4">
        <button
          type="button"
          onClick={() => navigate('/discover')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white glass-clear px-3.5 py-1.5 rounded-full cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          Back to ww.
        </button>

        <GlassPanel level="dense" className="p-7 rounded-3xl space-y-5">
          <div>
            <p className="font-display italic text-4xl font-semibold text-white">
              ww.
            </p>
            <h1 className="font-display text-2xl font-semibold text-white text-balance mt-2">
              {mode === 'login' ? 'Sign in to WatchuWatchin' : 'Create your account'}
            </h1>
            <p className="text-xs text-zinc-400 text-pretty mt-1">
              Less yapping. More watching.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {mode === 'register' && (
              <GlassInput
                label="Display name"
                placeholder="Maya Chen"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors({});
                }}
                error={errors.name}
              />
            )}
            <GlassInput
              label="Email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrors({});
              }}
              error={errors.email}
            />
            <GlassInput
              label="Password"
              type="password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors({});
              }}
              error={errors.password}
            />

            {errors.form && (
              <p role="alert" className="text-xs text-[#F4D5D3] font-medium">
                {errors.form}
              </p>
            )}

            <GlassButton variant="pearl" type="submit" disabled={submitting} className="w-full mt-1">
              {submitting
                ? 'Please wait…'
                : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
            </GlassButton>
          </form>

          <div className="pt-4 border-t border-white/18 space-y-3">
            <p className="text-xs text-white/75">Have a room invite token? Join directly as a guest:</p>
            <GlassButton
              variant="clear"
              className="w-full"
              onClick={() => navigate('/rooms/join')}
            >
              <UserCheck className="w-4 h-4" />
              Join room as guest
            </GlassButton>
          </div>

          <p className="text-xs text-center text-white/75">
            {mode === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => navigate('/auth/register')}
                  className="text-white underline underline-offset-2 cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => navigate('/auth/login')}
                  className="text-white underline underline-offset-2 cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </GlassPanel>
      </div>
    </div>
  );
};
