import React, { useState } from 'react';
import { ArrowRight, Check, Heart, Users, X } from 'lucide-react';
import { EtherealBackdrop } from '../components/layout/EtherealBackdrop';
import { formatRuntime } from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import { GlassButton, GlassPanel, ParticipantAvatar } from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';

export const LandingPage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const { navigate } = useRouter();
  const [demoIdx, setDemoIdx] = useState(0);
  const [lastChoice, setLastChoice] = useState<'like' | 'pass' | null>(null);

  const previewMovies = movies.slice(0, 4);
  const demoMovie = previewMovies[demoIdx % previewMovies.length];

  const handleDemoVote = (choice: 'like' | 'pass') => {
    setLastChoice(choice);
    setDemoIdx((prev) => (prev + 1) % previewMovies.length);
  };

  return (
    <div className="relative min-h-dvh w-full overflow-x-clip">
      <EtherealBackdrop />

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-12">
        {/* Clean 3-zone Top Bar */}
        <header className="glass-frosted rounded-full px-6 py-3 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('/discover')}
            className="font-display italic text-3xl font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            ww.
          </button>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-white/85">
            <button
              type="button"
              onClick={() => navigate('/discover')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Discover
            </button>
            <button
              type="button"
              onClick={() => navigate('/rooms')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Rooms
            </button>
            <button
              type="button"
              onClick={() => navigate('/roulette')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Roulette
            </button>
            <button
              type="button"
              onClick={() => navigate('/taste')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Taste DNA
            </button>
          </nav>
          <GlassButton variant="pearl" size="sm" onClick={() => navigate('/rooms/create')}>
            Start a movie night
          </GlassButton>
        </header>

        {/* Opening Split Hero */}
        <section className="glass-shell rounded-[34px] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-medium text-white/80">
              WatchuWatchin · Less yapping. More watching.
            </p>
            <h1 className="font-display italic text-5xl sm:text-6xl lg:text-[74px] font-semibold leading-[1.02] text-white text-balance">
              Nobody knows what to watch.
            </h1>
            <p className="text-base text-white/85 leading-relaxed max-w-lg">
              Find movies. Swipe together. Match with your friends. Stop wasting movie night
              deciding what to watch.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <GlassButton variant="pearl" size="lg" onClick={() => navigate('/rooms/create')}>
                <Users className="w-4 h-4" />
                Start a movie night
              </GlassButton>
              <GlassButton variant="clear" size="lg" onClick={() => navigate('/discover')}>
                Explore movies
                <ArrowRight className="w-4 h-4" />
              </GlassButton>
            </div>
          </div>

          {/* Interactive Swipe Demo Preview */}
          {demoMovie && (
          <div className="lg:col-span-6 space-y-3">
            <div className="relative rounded-[26px] overflow-hidden border border-white/38 aspect-[16/10] shadow-[0_18px_48px_rgba(24,28,26,0.2)]">
              <CinemaArtwork movie={demoMovie} priority className="w-full h-full" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/22 to-transparent" />
              <div className="absolute top-4 right-4 flex items-center -space-x-2">
                <ParticipantAvatar initials="MC" name="Maya" tone="#636866" size="sm" />
                <ParticipantAvatar initials="LR" name="Leo" tone="#7a756c" size="sm" />
                <ParticipantAvatar initials="SK" name="Sara" tone="#6e767d" size="sm" />
              </div>
              <div className="absolute inset-x-0 bottom-0 p-5 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs text-white/80">
                    {demoMovie.genres.slice(0, 2).join(' · ')} ·{' '}
                    {formatRuntime(demoMovie.runtimeMinutes)}
                  </p>
                  <h2 className="text-xl font-medium text-white mt-0.5">{demoMovie.title}</h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <GlassButton
                    variant="pass"
                    size="sm"
                    onClick={() => handleDemoVote('pass')}
                    aria-label="Try passing in demo"
                  >
                    <X className="w-3.5 h-3.5" />
                    Hell nah.
                  </GlassButton>
                  <GlassButton
                    variant="match"
                    size="sm"
                    onClick={() => handleDemoVote('like')}
                    aria-label="Try liking in demo"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    I&apos;m down.
                  </GlassButton>
                </div>
              </div>
            </div>
            <p className="text-xs text-white/75 text-center">
              {lastChoice === 'like'
                ? 'Interactive preview · Liked! In a real room, mutual likes trigger THE GANG FINALLY AGREES?!'
                : lastChoice === 'pass'
                ? 'Interactive preview · Passed cleanly onto the next candidate.'
                : 'Try swiping on the live card preview above.'}
            </p>
          </div>
          )}
        </section>

        {/* How it works: Discover -> Swipe -> Match */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              step: '01. Discover',
              title: 'Curate the night’s vibe',
              body: 'Filter by genre, runtime ceiling, language, and the streaming services your group actually owns.',
            },
            {
              step: '02. Swipe',
              title: 'Vote independently, zero spoilers',
              body: 'Everyone swipes privately in a shared cinema room so nobody caves to peer pressure.',
            },
            {
              step: '03. Match',
              title: 'Print the movie night ticket',
              body: 'When consensus hits, the gang gets a cinematic reveal and authorized watch links.',
            },
          ].map((card) => (
            <GlassPanel key={card.step} level="frosted" className="space-y-2">
              <p className="text-xs font-medium text-white/70">{card.step}</p>
              <h2 className="text-lg font-medium text-white">{card.title}</h2>
              <p className="text-sm text-white/80 leading-relaxed">{card.body}</p>
            </GlassPanel>
          ))}
        </section>

        {/* Multiplayer Room & Intelligent Recommendation Preview */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GlassPanel level="frosted" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-white/70">Multiplayer room preview</p>
                <h2 className="text-xl font-medium text-white mt-0.5">The gang · RM7K9</h2>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#C8E4CD]">
                <Check className="w-3.5 h-3.5" />3 of 4 voted
              </span>
            </div>
            <p className="text-sm text-white/80 leading-relaxed">
              Guests join with a code or QR link in seconds. Host controls lock preferences the
              moment a voting round begins.
            </p>
            <GlassButton variant="clear" size="sm" onClick={() => navigate('/rooms')}>
              Open rooms
            </GlassButton>
          </GlassPanel>

          <GlassPanel level="frosted" className="space-y-4">
            <div>
              <p className="text-xs text-white/70">Grounded discovery</p>
              <h2 className="text-xl font-medium text-white mt-0.5">
                Search like a human, not a database
              </h2>
            </div>
            <p className="text-sm text-white/80 leading-relaxed">
              Ask for “Romantic films under two hours” or “Movies like Interstellar” and see the
              exact metadata behind every match.
            </p>
            <GlassButton variant="clear" size="sm" onClick={() => navigate('/search')}>
              Open intelligent search
            </GlassButton>
          </GlassPanel>
        </section>

        {/* Minimal Footer */}
        <footer className="pb-6 flex flex-wrap items-center justify-between gap-4 text-xs text-white/75">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-white">ww.</span>
            <span>WatchuWatchin · Less yapping. More watching.</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => navigate('/discover')}
              className="hover:text-white cursor-pointer"
            >
              Launch app
            </button>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="hover:text-white cursor-pointer"
            >
              Privacy & Accessibility
            </button>
            <button
              type="button"
              onClick={() => navigate('/auth/login')}
              className="hover:text-white cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
