import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  Clapperboard,
  Dices,
  Home,
  LogIn,
  LogOut,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { useRouter } from '../../lib/router/RouterContext';
import { useAppStore } from '../../stores/useAppStore';
import { snappySpring } from '../../lib/motion/tokens';
import { GlassDivider, ParticipantAvatar, ToastRegion } from '../glass/GlassPrimitives';
import { TrailerDialog } from '../movies/TrailerDialog';
import { CommandPalette } from '../navigation/CommandPalette';

const TOP_NAV_ITEMS = [
  { id: 'discover', label: 'Discover', path: '/discover' },
  { id: 'rooms', label: 'Rooms', path: '/rooms' },
  { id: 'matches', label: 'Matches', path: '/matches' },
  { id: 'watchlist', label: 'Watchlist', path: '/watchlist' },
] as const;

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname, navigate } = useRouter();
  const user = useAppStore((s) => s.user);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const activeRoomId = useAppStore((s) => s.activeRoomId);
  const settings = useAppStore((s) => s.settings);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const logout = useAppStore((s) => s.logout);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion);
    document.documentElement.classList.toggle(
      'reduced-transparency',
      settings.reducedTransparency
    );
  }, [settings.reducedMotion, settings.reducedTransparency]);

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const isFullBleedHero = cleanPath === '/' || cleanPath === '/discover';

  const activeTopId = (() => {
    if (cleanPath === '/' || cleanPath === '/discover' || cleanPath.startsWith('/movies/')) {
      return 'discover';
    }
    if (cleanPath.includes('/matches') || cleanPath.includes('/selection') || cleanPath === '/matches') {
      return 'matches';
    }
    if (cleanPath.startsWith('/rooms') || cleanPath.startsWith('/invite')) {
      return 'rooms';
    }
    if (cleanPath === '/watchlist' || cleanPath === '/diary') {
      return 'watchlist';
    }
    return '';
  })();

  const activeDockId = (() => {
    if (cleanPath.includes('/swipe')) return 'swipe';
    if (cleanPath === '/' || cleanPath === '/discover' || cleanPath.startsWith('/movies/')) return 'home';
    if (cleanPath.startsWith('/rooms') || cleanPath === '/matches' || cleanPath.startsWith('/invite')) return 'rooms';
    if (cleanPath === '/watchlist' || cleanPath === '/diary') return 'library';
    if (
      cleanPath === '/taste' ||
      cleanPath === '/roulette' ||
      cleanPath === '/settings' ||
      cleanPath === '/profile'
    ) {
      return 'controls';
    }
    return 'home';
  })();

  const dockItems = [
    { id: 'home', label: 'Discover', icon: Home, path: '/discover' },
    { id: 'rooms', label: 'Rooms', icon: Users, path: '/rooms' },
    {
      id: 'swipe',
      label: 'Swipe Arena',
      icon: Clapperboard,
      path: activeRoomId ? `/rooms/${activeRoomId}/swipe` : '/rooms',
    },
    { id: 'library', label: 'Watchlist', icon: Bookmark, path: '/watchlist' },
    { id: 'controls', label: 'Taste & Settings', icon: SlidersHorizontal, path: '/taste' },
  ];

  return (
    <div className="relative min-h-dvh w-full bg-[#08080A] text-[#F5F2EB] flex flex-col overflow-x-clip">
      {/* Full-Width Sticky Cinema Navigation Bar */}
      <header className="fixed top-0 inset-x-0 z-40 glass-header h-16 px-5 sm:px-8 lg:px-12 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/discover')}
            className="flex items-baseline gap-2 whitespace-nowrap shrink-0 cursor-pointer [-webkit-tap-highlight-color:transparent]"
            aria-label="WatchuWatchin Home"
          >
            <span className="font-display italic text-[32px] leading-none font-semibold text-[#F5F2EB] hover:text-white transition-colors duration-150">
              ww.
            </span>
          </button>

          <GlassDivider vertical className="hidden md:block" />

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
            {TOP_NAV_ITEMS.map((item) => {
              const isActive = activeTopId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.path)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative px-4 py-1.5 rounded-full text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer [-webkit-tap-highlight-color:transparent] ${
                    isActive ? 'text-[#F5F2EB]' : 'text-zinc-400 hover:text-[#F5F2EB]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="ww-top-nav-pill"
                      transition={snappySpring}
                      className="absolute inset-0 rounded-full glass-pill-active -z-10"
                    />
                  )}
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Command Search + Profile Menu */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="hidden sm:inline-flex items-center gap-2.5 pl-3.5 pr-2.5 py-1.5 rounded-full glass-clear text-xs text-zinc-400 hover:text-[#F5F2EB] hover:border-white/25 transition-colors duration-150 cursor-pointer"
            aria-label="Open movie search"
          >
            <Search className="size-3.5 text-zinc-300" />
            <span>Search films, moods, runtimes…</span>
            <kbd className="px-1.5 py-0.5 rounded bg-white/[0.08] border border-white/15 font-mono-code text-[10px] text-zinc-300">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="sm:hidden size-9 rounded-full glass-clear flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer"
            aria-label="Open movie search"
          >
            <Search className="size-4" />
          </button>

          <GlassDivider vertical />

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-1.5 rounded-full pr-2 pl-0.5 py-0.5 hover:bg-white/[0.08] transition-colors duration-150 cursor-pointer"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Account and views menu"
            >
              <ParticipantAvatar
                initials={user.initials}
                name={user.name}
                tone={user.avatarTone}
                size="sm"
              />
              <ChevronDown
                className={`size-3.5 text-zinc-400 transition-transform duration-150 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2.5 w-56 glass-dense rounded-[18px] p-1.5 z-50 overscroll-contain"
              >
                <div className="px-3 py-2 border-b border-white/10 mb-1">
                  <p className="text-xs font-semibold text-[#F5F2EB] truncate">{user.name}</p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {isAuthenticated
                      ? user.isGuest
                        ? 'Guest session'
                        : user.email
                      : 'Not signed in'}
                  </p>
                </div>

                {[
                  { label: 'Movie Diary', icon: BookOpen, path: '/diary' },
                  { label: 'Taste DNA', icon: SlidersHorizontal, path: '/taste' },
                  { label: 'Movie Roulette', icon: Dices, path: '/roulette' },
                  { label: 'Overview', icon: Sparkles, path: '/landing' },
                  { label: 'Profile', icon: User, path: '/profile' },
                  { label: 'Settings', icon: Settings, path: '/settings' },
                ].map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate(entry.path);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/[0.08] transition-colors duration-150 cursor-pointer"
                  >
                    <entry.icon className="size-3.5 text-zinc-400" />
                    {entry.label}
                  </button>
                ))}

                <div className="mt-1 pt-1 border-t border-white/10">
                  {isAuthenticated ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        void logout().then(() => navigate('/auth/login'));
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-300 hover:bg-white/[0.08] transition-colors duration-150 cursor-pointer"
                    >
                      <LogOut className="size-3.5" />
                      Sign out
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate('/auth/login');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-emerald-300 hover:bg-white/[0.08] transition-colors duration-150 cursor-pointer"
                    >
                      <LogIn className="size-3.5" />
                      Sign in / Register
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Full-Viewport Edge-to-Edge Main Canvas */}
      <main
        className={
          isFullBleedHero
            ? 'flex-1 w-full pb-24 md:pb-16'
            : 'flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 pt-24 pb-28 md:pb-16'
        }
      >
        {children}
      </main>

      {/* Mobile-Only Floating Quick Dock (Desktop uses the crisp full-width header) */}
      <nav
        aria-label="Mobile quick navigation"
        style={{ bottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
        className="md:hidden fixed left-1/2 -translate-x-1/2 z-30 glass-dock rounded-full px-2.5 py-1.5 flex items-center gap-1.5"
      >
        {dockItems.map((item) => {
          const isActive = activeDockId === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              aria-label={item.label}
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`relative w-11 h-10 rounded-full flex items-center justify-center transition-colors duration-150 cursor-pointer [-webkit-tap-highlight-color:transparent] ${
                isActive ? 'text-[#F5F2EB]' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="ww-dock-active-pill"
                  transition={snappySpring}
                  className="absolute inset-0 rounded-full glass-pill-active -z-10"
                />
              )}
              <Icon className="size-[18px] stroke-[1.75]" />
            </button>
          );
        })}
      </nav>

      {/* Global Overlays */}
      <CommandPalette />
      <TrailerDialog />
      <ToastRegion />
    </div>
  );
};
