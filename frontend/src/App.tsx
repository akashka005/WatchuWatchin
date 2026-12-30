import React, { useEffect } from 'react';
import { AppShell } from './components/layout/AppShell';
import { EmptyState } from './components/glass/GlassPrimitives';
import { RouterProvider, useRouter } from './lib/router/RouterContext';
import { useAppStore } from './stores/useAppStore';
import { AuthPage, ProfilePage, SettingsPage } from './pages/AccountPages';
import { DiscoverPage } from './pages/DiscoverPage';
import { LandingPage } from './pages/LandingPage';
import { DiaryPage, WatchlistPage } from './pages/LibraryPages';
import { MatchesGalleryPage, MovieNightTicketPage } from './pages/MatchesAndSelectionPage';
import { MovieDetailsPage } from './pages/MovieDetailsPage';
import { RoomLobbyPage } from './pages/RoomLobbyPage';
import { CreateRoomPage, JoinRoomPage, RoomsListPage } from './pages/RoomsPage';
import { SearchPage } from './pages/SearchPage';
import { SwipeArenaPage } from './pages/SwipeArenaPage';
import { RoulettePage, TasteDnaPage } from './pages/TasteAndRoulettePages';

const RouteView: React.FC = () => {
  const { pathname, navigate } = useRouter();
  const cleanPath = pathname.replace(/\/+$/, '') || '/';

  // Standalone full-bleed views outside the floating AppShell
  if (cleanPath === '/landing' || cleanPath === '/welcome') {
    return <LandingPage />;
  }
  if (cleanPath === '/auth/login') {
    return <AuthPage mode="login" />;
  }
  if (cleanPath === '/auth/register') {
    return <AuthPage mode="register" />;
  }

  // Primary application shell views
  let content: React.ReactNode = null;

  if (cleanPath === '/' || cleanPath === '/discover') {
    content = <DiscoverPage />;
  } else if (cleanPath === '/search') {
    content = <SearchPage />;
  } else if (cleanPath.startsWith('/movies/')) {
    const movieId = decodeURIComponent(cleanPath.slice('/movies/'.length));
    content = <MovieDetailsPage movieId={movieId} />;
  } else if (cleanPath === '/rooms') {
    content = <RoomsListPage />;
  } else if (cleanPath === '/rooms/create') {
    content = <CreateRoomPage />;
  } else if (cleanPath === '/rooms/join') {
    content = <JoinRoomPage />;
  } else if (cleanPath.startsWith('/invite/')) {
    const token = decodeURIComponent(cleanPath.slice('/invite/'.length));
    content = <JoinRoomPage prefilledToken={token} />;
  } else if (/^\/rooms\/[^/]+\/swipe$/.test(cleanPath)) {
    const roomId = decodeURIComponent(cleanPath.split('/')[2]);
    content = <SwipeArenaPage roomId={roomId} />;
  } else if (/^\/rooms\/[^/]+\/matches$/.test(cleanPath)) {
    const roomId = decodeURIComponent(cleanPath.split('/')[2]);
    content = <MatchesGalleryPage roomId={roomId} />;
  } else if (/^\/rooms\/[^/]+\/selection$/.test(cleanPath)) {
    const roomId = decodeURIComponent(cleanPath.split('/')[2]);
    content = <MovieNightTicketPage roomId={roomId} />;
  } else if (/^\/rooms\/[^/]+$/.test(cleanPath)) {
    const roomId = decodeURIComponent(cleanPath.split('/')[2]);
    content = <RoomLobbyPage roomId={roomId} />;
  } else if (cleanPath === '/matches') {
    content = <MatchesGalleryPage />;
  } else if (cleanPath === '/watchlist') {
    content = <WatchlistPage />;
  } else if (cleanPath === '/diary') {
    content = <DiaryPage />;
  } else if (cleanPath === '/taste') {
    content = <TasteDnaPage />;
  } else if (cleanPath === '/roulette') {
    content = <RoulettePage />;
  } else if (cleanPath === '/profile') {
    content = <ProfilePage />;
  } else if (cleanPath === '/settings') {
    content = <SettingsPage />;
  } else {
    content = (
      <div className="py-16">
        <EmptyState
          headline="This ain't in the script."
          description="That page doesn't exist in WatchuWatchin."
          actionLabel="Back to Discover"
          onAction={() => navigate('/discover')}
        />
      </div>
    );
  }

  return <AppShell>{content}</AppShell>;
};

export default function App() {
  const bootstrap = useAppStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <RouterProvider>
      <RouteView />
    </RouterProvider>
  );
}
