import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { EventProvider } from './store/EventContext';
import { ToastProvider } from './components/ToastProvider';
import { Navbar } from './components/Navbar';
import { CheckInPage } from './pages/CheckInPage';
import { LivePassPage } from './pages/LivePassPage';
import { RoomsIndexPage } from './pages/RoomsIndexPage';
import { RoomDisplayPage } from './pages/RoomDisplayPage';
import { TeacherControlPage } from './pages/TeacherControlPage';
import { AdminPage } from './pages/AdminPage';
import { PresentationPage } from './pages/PresentationPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <EventProvider>
          <div className="min-h-screen bg-surface text-obsidian flex flex-col">
            <Navbar />
            <main className="flex-1">
              <Routes>
                <Route path="/" element={<CheckInPage />} />
                <Route path="/checkin" element={<CheckInPage mobileSelfCheckIn />} />
                <Route path="/a/:code" element={<LivePassPage />} />
                <Route path="/salas" element={<RoomsIndexPage />} />
                <Route path="/sala/:roomId" element={<RoomDisplayPage />} />
                <Route path="/sala/:roomId/controle" element={<TeacherControlPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="/apresentacao" element={<PresentationPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </main>
          </div>
        </EventProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
