import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { PublicLayout, AppLayout, passengerLinks, adminLinks, officerLinks } from './layouts/Layouts';
import { RequireAuth, HomePage, AboutPage, ContactPage, LoginPage, RegisterPage } from './pages/PublicPages';
import {
  SearchPage, SeatSelectionPage, PaymentPage, TicketPage,
  PassengerDashboard, MyBookingsPage, MyTicketsPage, ProfilePage,
} from './pages/PassengerPages';
import {
  AdminDashboard, AdminBusesPage, AdminRoutesPage, AdminSchedulesPage,
  AdminBookingsPage, AdminBookingPayPage, AdminPaymentsPage,
  AdminTicketsPage, AdminTicketDetailPage, AdminUsersPage, AdminReportsPage,
  OfficerDashboard, OfficerBookPage, OfficerBookingsPage, OfficerBookingPayPage,
  OfficerPaymentsPage, OfficerTicketPage,
} from './pages/AdminPages';
import './index.css';

function NotFound() {
  return (
    <div className="wrap section center">
      <h1>404 — Page not found</h1>
      <p className="muted">The page you are looking for does not exist.</p>
      <a className="btn btn-primary" href="/">Go home</a>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/book/:scheduleId/seats" element={<RequireAuth><SeatSelectionPage /></RequireAuth>} />
            <Route path="/book/:bookingId/pay" element={<RequireAuth><PaymentPage /></RequireAuth>} />
            <Route path="/bookings/:bookingId/ticket" element={<RequireAuth><TicketPage /></RequireAuth>} />
          </Route>

          {/* Passenger */}
          <Route path="/app" element={<RequireAuth roles={['passenger', 'admin', 'officer']}><AppLayout links={passengerLinks} title="Passenger Portal" /></RequireAuth>}>
            <Route index element={<PassengerDashboard />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="bookings" element={<MyBookingsPage />} />
            <Route path="tickets" element={<MyTicketsPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          {/* Administrator */}
          <Route path="/admin" element={<RequireAuth roles={['admin']}><AppLayout links={adminLinks} title="Administrator" /></RequireAuth>}>
            <Route index element={<AdminDashboard />} />
            <Route path="buses" element={<AdminBusesPage />} />
            <Route path="routes" element={<AdminRoutesPage />} />
            <Route path="schedules" element={<AdminSchedulesPage />} />
            <Route path="bookings" element={<AdminBookingsPage />} />
            <Route path="bookings/:bookingId/pay" element={<AdminBookingPayPage />} />
            <Route path="payments" element={<AdminPaymentsPage />} />
            <Route path="tickets" element={<AdminTicketsPage />} />
            <Route path="tickets/:id" element={<AdminTicketDetailPage />} />
            <Route path="passengers" element={<AdminUsersPage />} />
            <Route path="reports" element={<AdminReportsPage />} />
          </Route>

          {/* Ticket officer */}
          <Route path="/officer" element={<RequireAuth roles={['admin', 'officer']}><AppLayout links={officerLinks} title="Ticket Officer" /></RequireAuth>}>
            <Route index element={<OfficerDashboard />} />
            <Route path="book" element={<OfficerBookPage />} />
            <Route path="bookings" element={<OfficerBookingsPage />} />
            <Route path="bookings/:bookingId/pay" element={<OfficerBookingPayPage />} />
            <Route path="bookings/:bookingId/ticket" element={<OfficerTicketPage />} />
            <Route path="payments" element={<OfficerPaymentsPage />} />
          </Route>

          <Route path="*" element={<NotFound />} />
          <Route path="/403" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </React.StrictMode>
);
