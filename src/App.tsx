import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ConfirmProvider } from './components/ConfirmDialog';
import { AuthScreen } from './components/AuthScreen';
import { Shell } from './components/Shell';
import { RoomLobby } from './components/RoomLobby';
import { QuizBattleGame } from './components/games/QuizBattleGame';
import { RpsGame } from './components/games/RpsGame';
import { TruthOrDareGame } from './components/games/TruthOrDareGame';
import { HomeView } from './components/views/HomeView';
import { GamesView } from './components/views/GamesView';
import { FriendsView } from './components/views/FriendsView';
import { LeaderboardView } from './components/views/LeaderboardView';
import { ProfileView } from './components/views/ProfileView';

function MiniVerseApp() {
  const { authReady, user, authModalOpen, closeAuthModal, refreshUser, activeTab, activeRoom, matchState } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0a0b0f] flex flex-col items-center justify-center gap-3 text-zinc-400">
        <span className="font-display text-2xl font-bold text-white tracking-tight">MiniVerse</span>
        <Loader2 className="w-5 h-5 animate-spin text-[#f5b73b]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0a0b0f] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <span className="font-display text-2xl font-bold text-white tracking-tight">MiniVerse</span>
        <p className="text-sm text-zinc-400 max-w-xs">Could not connect to the game server. Please retry.</p>
        <button
          type="button"
          onClick={() => void refreshUser()}
          className="h-11 px-6 rounded-xl mv-btn-primary text-sm font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const renderActiveContent = () => {
    // Independent mini-game modules render whenever a match is active
    if (matchState) {
      if (matchState.gameId === 'quiz-battle') {
        return <QuizBattleGame state={matchState} />;
      }
      if (matchState.gameId === 'rps') {
        return <RpsGame state={matchState} />;
      }
      if (matchState.gameId === 'truth-or-dare') {
        return <TruthOrDareGame state={matchState} />;
      }
    }

    if (activeRoom && activeRoom.status === 'waiting') {
      return <RoomLobby />;
    }

    switch (activeTab) {
      case 'games':
        return <GamesView />;
      case 'friends':
        return <FriendsView />;
      case 'leaderboard':
        return <LeaderboardView />;
      case 'profile':
        return <ProfileView />;
      default:
        return <HomeView />;
    }
  };

  return (
    <>
      <Shell>{renderActiveContent()}</Shell>
      {authModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#08090d]">
          <AuthScreen onClose={closeAuthModal} />
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <ConfirmProvider>
        <MiniVerseApp />
      </ConfirmProvider>
    </AppProvider>
  );
}
